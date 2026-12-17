import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as fs from 'fs';
import helmet from 'helmet';
import * as path from 'path';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const exportOnly =
    process.argv.includes('--export-only') ||
    process.env.EXPORT_OPENAPI === 'true';

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    ...(exportOnly ? { logger: false } : {}),
  });
  app.set('trust proxy', 1);
  app.enableShutdownHooks();
  const config = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  app.use(helmet());

  const corsOriginsRaw = config.get<string>('CORS_ORIGINS') ?? '';
  const allowedOrigins = corsOriginsRaw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  app.enableCors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : false,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-request-id',
      'Idempotency-Key',
    ],
  });

  app.setGlobalPrefix('api/v1');

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Sheger E-commerce API')
    .setDescription(
      'Production-grade NestJS backend for Sheger E-commerce (ETB santim minor units, row-locked inventory, joint order-payment state machine, BullMQ workers, AI product enrichment).',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);

  if (exportOnly) {
    const outPath = path.resolve(process.cwd(), 'openapi.json');
    fs.writeFileSync(outPath, JSON.stringify(document, null, 2), 'utf8');
    await app.close();
    process.exit(0);
  }

  SwaggerModule.setup('api/docs', app, document);

  const port = config.getOrThrow<number>('PORT');
  await app.listen(port);
  logger.log(`Sheger E-commerce API listening on port ${port}`);
  logger.log(`Swagger docs available at http://localhost:${port}/api/docs`);
}

void bootstrap();
