import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import * as fs from 'fs';
import * as path from 'path';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { MailService } from '../src/mail/mail.service';

process.env.JWT_ACCESS_SECRET ??= 'e2e-test-access-secret';
process.env.JWT_REFRESH_SECRET ??= 'e2e-test-refresh-secret';

describe('Campus Fair API Authorization (e2e)', () => {
  let app: INestApplication;
  let mailService: MailService;
  let adminToken: string;
  let org10Token: string;
  let studentToken: string;
  const uploadedFiles: string[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    (app as NestExpressApplication).set('trust proxy', 1);
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
      }),
    );

    await app.init();

    const jwtService = app.get(JwtService);
    const configService = app.get(ConfigService);
    const accessSecret = configService.getOrThrow<string>('JWT_ACCESS_SECRET');
    mailService = app.get(MailService);

    adminToken = await jwtService.signAsync(
      { sub: 'user-1', email: 'admin@campusfair.edu', role: 'ADMIN' },
      { secret: accessSecret, expiresIn: '15m', algorithm: 'HS256' },
    );
    org10Token = await jwtService.signAsync(
      { sub: 'user-10', email: 'org10@campusfair.edu', role: 'ORGANIZER' },
      { secret: accessSecret, expiresIn: '15m', algorithm: 'HS256' },
    );
    studentToken = await jwtService.signAsync(
      { sub: 'user-30', email: 'student30@campusfair.edu', role: 'STUDENT' },
      { secret: accessSecret, expiresIn: '15m', algorithm: 'HS256' },
    );
  });

  afterAll(async () => {
    for (const filename of uploadedFiles) {
      const fullPath = path.join('./uploads', filename);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    }
    await app.close();
  });

  it('Test 1: ADMIN (user-1) updates evt-102 -> 200', async () => {
    const res = await request(app.getHttpServer())
      .patch('/api/events/evt-102')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Student Art Exhibition (Admin Edited)' })
      .expect(200);

    expect(res.body.id).toBe('evt-102');
    expect(res.body.title).toBe('Student Art Exhibition (Admin Edited)');
  });

  it('Test 2: Organizer user-10 updates own evt-101 -> 200', async () => {
    const res = await request(app.getHttpServer())
      .patch('/api/events/evt-101')
      .set('Authorization', `Bearer ${org10Token}`)
      .send({ title: 'Robotics Showcase 2026' })
      .expect(200);

    expect(res.body.id).toBe('evt-101');
    expect(res.body.title).toBe('Robotics Showcase 2026');
  });

  it('Test 3: Organizer user-10 updates evt-102 (owned by user-20) -> 404', async () => {
    await request(app.getHttpServer())
      .patch('/api/events/evt-102')
      .set('Authorization', `Bearer ${org10Token}`)
      .send({ title: 'Unauthorized Update' })
      .expect(404);
  });

  it('Test 4: STUDENT (user-30) updates evt-101 -> 403', async () => {
    await request(app.getHttpServer())
      .patch('/api/events/evt-101')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ title: 'Student Update Attempt' })
      .expect(403);
  });

  it('Test 5: Organizer user-10 updates session ses-201 under own evt-101 -> 200', async () => {
    const res = await request(app.getHttpServer())
      .patch('/api/events/evt-101/sessions/ses-201')
      .set('Authorization', `Bearer ${org10Token}`)
      .send({ title: 'Updated Autonomous Rover Demo' })
      .expect(200);

    expect(res.body.id).toBe('ses-201');
    expect(res.body.title).toBe('Updated Autonomous Rover Demo');
  });

  it('Test 6: Organizer user-10 updates session ses-202 under evt-102 -> 404', async () => {
    await request(app.getHttpServer())
      .patch('/api/events/evt-102/sessions/ses-202')
      .set('Authorization', `Bearer ${org10Token}`)
      .send({ title: 'Unauthorized Session Update' })
      .expect(404);
  });

  it('Test 7: STUDENT (user-30) updates a session -> 403', async () => {
    await request(app.getHttpServer())
      .patch('/api/events/evt-101/sessions/ses-201')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ title: 'Student Session Update' })
      .expect(403);
  });

  it('Test 8: Allowed role updates non-existent event ID -> 404', async () => {
    await request(app.getHttpServer())
      .patch('/api/events/evt-9999')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Missing Event' })
      .expect(404);
  });

  it('Test 9: Allowed role updates session ses-202 under wrong URL event evt-101 -> 404', async () => {
    await request(app.getHttpServer())
      .patch('/api/events/evt-101/sessions/ses-202')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Cross-Event Mismatch' })
      .expect(404);
  });

  it('Test 10: Organizer user-10 uploads valid PNG poster to own evt-101 -> 201; uploads to evt-102 -> 404', async () => {
    const pngBuffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);

    const res = await request(app.getHttpServer())
      .post('/api/events/evt-101/poster')
      .set('Authorization', `Bearer ${org10Token}`)
      .attach('file', pngBuffer, {
        filename: 'poster.png',
        contentType: 'image/png',
      })
      .expect(201);

    expect(res.body.eventId).toBe('evt-101');
    expect(res.body.posterFile).toMatch(/\.png$/);
    uploadedFiles.push(res.body.posterFile);

    await request(app.getHttpServer())
      .post('/api/events/evt-102/poster')
      .set('Authorization', `Bearer ${org10Token}`)
      .attach('file', pngBuffer, {
        filename: 'poster.png',
        contentType: 'image/png',
      })
      .expect(404);
  });

  it('Test 11: Upload a >5 MB file -> 413; upload a .exe file -> 400', async () => {
    const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 10, 0x89);
    await request(app.getHttpServer())
      .post('/api/events/evt-101/poster')
      .set('Authorization', `Bearer ${org10Token}`)
      .attach('file', oversizedBuffer, {
        filename: 'huge.png',
        contentType: 'image/png',
      })
      .expect(413);

    const exeBuffer = Buffer.from('MZfake-executable');
    await request(app.getHttpServer())
      .post('/api/events/evt-101/poster')
      .set('Authorization', `Bearer ${org10Token}`)
      .attach('file', exeBuffer, {
        filename: 'malware.exe',
        contentType: 'application/x-msdownload',
      })
      .expect(400);
  });

  it('Test 12: Send 6 login attempts within one minute -> 429 on the 6th request', async () => {
    for (let i = 0; i < 5; i++) {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'org10@campusfair.edu', password: 'WrongPassword!' })
        .expect(401);
    }

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'org10@campusfair.edu', password: 'WrongPassword!' })
      .expect(429);
  });

  it("Test 13: ADMIN (user-1) updates organizer user-10's evt-101 -> 200 and MailService.sendEventUpdated is called once", async () => {
    const sendSpy = jest
      .spyOn(mailService, 'sendEventUpdated')
      .mockResolvedValue(undefined);

    await request(app.getHttpServer())
      .patch('/api/events/evt-101')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Admin Updated Robotics' })
      .expect(200);

    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(sendSpy).toHaveBeenCalledWith(
      'org10@campusfair.edu',
      'Admin Updated Robotics',
    );
  });
});
