import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

jest.setTimeout(30000);

describe('Sheger E-commerce API (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    if (process.env.RUN_DB_E2E !== 'true') {
      process.env.SKIP_DB_CONNECT = 'true';
      process.env.SKIP_QUEUE_SCHEDULES = 'true';
    }

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  }, 30000);

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health propagates x-request-id and wraps response in { data, meta }', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('x-request-id', 'req-e2e-health-1')
      .expect(200);

    expect(res.headers['x-request-id']).toBe('req-e2e-health-1');
    const body = res.body as {
      data: { status: string; service: string };
      meta: { requestId: string; timestamp: string };
    };
    expect(body.data.status).toBe('ok');
    expect(body.data.service).toBe('sheger-ecommerce-api');
    expect(body.meta.requestId).toBe('req-e2e-health-1');
  });

  it('returns consistent error envelope { statusCode, message, error, requestId, timestamp }', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/orders')
      .set('x-request-id', 'req-e2e-unauth')
      .expect(401);

    const body = res.body as {
      statusCode: number;
      requestId: string;
      timestamp: string;
    };
    expect(body.statusCode).toBe(401);
    expect(body.requestId).toBe('req-e2e-unauth');
    expect(typeof body.timestamp).toBe('string');
  });

  const dbDescribe =
    process.env.RUN_DB_E2E === 'true' ? describe : describe.skip;

  dbDescribe('PostgreSQL Transactional & Security Invariants', () => {
    const prisma = new PrismaClient();
    let tokenA = '';
    let tokenB = '';
    let addressA = '';
    let productId = '';

    beforeAll(async () => {
      const loginA = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'abebe@sheger.et', password: 'Sheger@2026!' })
        .expect(200);
      tokenA = (loginA.body as { data: { accessToken: string } }).data
        .accessToken;

      const loginB = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'tigist@sheger.et', password: 'Sheger@2026!' })
        .expect(200);
      tokenB = (loginB.body as { data: { accessToken: string } }).data
        .accessToken;

      const addrs = await request(app.getHttpServer())
        .get('/api/v1/customers/me/addresses')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);
      addressA = (addrs.body as { data: Array<{ id: string }> }).data[0].id;

      const products = await request(app.getHttpServer())
        .get('/api/v1/products')
        .expect(200);
      productId = (products.body as { data: Array<{ id: string }> }).data[0].id;
    });

    afterAll(async () => {
      await prisma.$disconnect();
    });

    it('enforces idempotency replay and 422 payload mismatch, and 404 cross-customer isolation', async () => {
      await prisma.inventory.update({
        where: { productId },
        data: { onHand: 10, reserved: 0 },
      });
      await request(app.getHttpServer())
        .delete('/api/v1/cart')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      await request(app.getHttpServer())
        .post('/api/v1/cart/items')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ productId, quantity: 1 })
        .expect(201);

      const idemKey = `e2e-idem-${Date.now()}`;
      const order1 = await request(app.getHttpServer())
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('Idempotency-Key', idemKey)
        .send({ addressId: addressA, paymentMethod: 'COD' })
        .expect(201);

      const orderId = (order1.body as { data: { id: string } }).data.id;

      // Replay with same key & payload returns same order
      const replay = await request(app.getHttpServer())
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('Idempotency-Key', idemKey)
        .send({ addressId: addressA, paymentMethod: 'COD' })
        .expect(201);
      expect((replay.body as { data: { id: string } }).data.id).toBe(orderId);

      // Mismatched payload with same key returns 422
      await request(app.getHttpServer())
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${tokenA}`)
        .set('Idempotency-Key', idemKey)
        .send({ addressId: addressA, paymentMethod: 'TELEBIRR' })
        .expect(422);

      // Cross-customer read returns 404 (not 403)
      await request(app.getHttpServer())
        .get(`/api/v1/orders/${orderId}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404);
    });

    it('prevents overselling under concurrent last-unit checkout (only 1 succeeds)', async () => {
      await prisma.inventory.update({
        where: { productId },
        data: { onHand: 1, reserved: 0 },
      });

      const addrBRes = await request(app.getHttpServer())
        .get('/api/v1/customers/me/addresses')
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);
      const addressB = (addrBRes.body as { data: Array<{ id: string }> })
        .data[0].id;

      await Promise.all([
        request(app.getHttpServer())
          .post('/api/v1/cart/items')
          .set('Authorization', `Bearer ${tokenA}`)
          .send({ productId, quantity: 1 }),
        request(app.getHttpServer())
          .post('/api/v1/cart/items')
          .set('Authorization', `Bearer ${tokenB}`)
          .send({ productId, quantity: 1 }),
      ]);

      const [resA, resB] = await Promise.all([
        request(app.getHttpServer())
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${tokenA}`)
          .set('Idempotency-Key', `conc-a-${Date.now()}`)
          .send({ addressId: addressA, paymentMethod: 'COD' }),
        request(app.getHttpServer())
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${tokenB}`)
          .set('Idempotency-Key', `conc-b-${Date.now()}`)
          .send({ addressId: addressB, paymentMethod: 'COD' }),
      ]);

      const statuses = [resA.status, resB.status].sort();
      expect(statuses).toEqual([201, 409]);
    });

    it('returns AI summary fallback gracefully when LLM is unconfigured', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/products/${productId}/ai-summary`)
        .expect(200);
      const body = res.body as { data: { source: string; text: string } };
      expect(body.data.source).toBe('fallback');
      expect(body.data.text.length).toBeGreaterThan(10);
    });
  });
});
