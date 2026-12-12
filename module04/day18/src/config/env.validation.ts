import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  PORT: Joi.number().integer().min(1).max(65535).default(3000),
  APP_NAME: Joi.string().default('Sheger E-commerce API'),
  CORS_ORIGINS: Joi.string().default('http://localhost:3000'),

  DATABASE_URL: Joi.string()
    .uri({ scheme: ['postgresql', 'postgres'] })
    .required(),

  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().integer().min(1).max(65535).default(6379),
  REDIS_PASSWORD: Joi.string().allow('').optional().default(''),

  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),

  THROTTLE_TTL_MS: Joi.number().integer().min(1000).default(60000),
  THROTTLE_LIMIT: Joi.number().integer().min(1).default(100),

  STORAGE_PROVIDER: Joi.string().valid('local', 'minio').default('local'),
  UPLOAD_LOCAL_DIR: Joi.string().default('uploads'),
  MINIO_ENDPOINT: Joi.string().uri().default('http://localhost:9000'),
  MINIO_ACCESS_KEY: Joi.string().default('minioadmin'),
  MINIO_SECRET_KEY: Joi.string().default('minioadmin123'),
  MINIO_BUCKET: Joi.string().default('sheger-media'),

  SMTP_HOST: Joi.string().default('localhost'),
  SMTP_PORT: Joi.number().integer().min(1).max(65535).default(1025),
  SMTP_SECURE: Joi.boolean().default(false),
  SMTP_USER: Joi.string().allow('').optional().default(''),
  SMTP_PASS: Joi.string().allow('').optional().default(''),
  SMTP_FROM: Joi.string().default('noreply@sheger-ecommerce.local'),

  AI_API_URL: Joi.string().uri().allow('').optional().default(''),
  AI_API_KEY: Joi.string().allow('').optional().default(''),
  AI_MODEL: Joi.string().default('gemini-2.5-flash'),
  AI_TIMEOUT_MS: Joi.number().integer().min(500).max(30000).default(5000),

  UNPAID_ORDER_EXPIRY_MINUTES: Joi.number().integer().min(1).default(30),
  DEFAULT_SHIPPING_FEE_MINOR: Joi.number().integer().min(0).default(15000),
  SKIP_DB_CONNECT: Joi.boolean().default(false),
  SKIP_QUEUE_SCHEDULES: Joi.boolean().default(false),
});
