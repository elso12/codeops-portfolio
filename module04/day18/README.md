# Sheger E-commerce Backend API (NestJS Capstone)

Production-grade NestJS + TypeScript backend API for **Sheger E-commerce**, engineered with strict domain invariants, row-locked inventory reservations, idempotent checkout/payments, BullMQ background workers, and resilient AI product enrichment.

---

## 1. Quick Start (Fresh Machine)

**Prerequisites:** Node.js `v20+` (tested on `v20.19.3`), npm `v10+`, and Docker Desktop.

```bash
# 1. Start PostgreSQL 16, Redis 7, and MinIO
docker compose up -d --wait

# 2. Install dependencies
npm install --legacy-peer-deps

# 3. Configure environment
cp .env.example .env

# 4. Run Prisma migrations & seed data
npx prisma migrate dev
npx prisma db seed

# 5. Export OpenAPI spec (optional; writes openapi.json)
npm run docs:export

# 6. Start the API in watch mode
npm run start:dev
```

- **API Base URL:** `http://localhost:3000/api/v1`
- **Swagger / OpenAPI Docs:** `http://localhost:3000/api/docs` (JSON spec at `/api/docs-json`)
- **Postman Collection:** [postman_collection.json](./postman_collection.json)

### Seeded Accounts (Password: `Sheger@2026!`)
| Role | Email |
|---|---|
| `ADMIN` | `admin@sheger.et` |
| `INVENTORY_MANAGER` | `inventory@sheger.et` |
| `ORDER_MANAGER` | `orders@sheger.et` |
| `CUSTOMER` | `abebe@sheger.et` |
| `CUSTOMER` | `tigist@sheger.et` |

---

## 2. Environment Variables (`.env`)

All required variables are documented in `.env.example` with safe local defaults.

> **AI Integration Note:** The `AI_*` variables (`AI_API_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_TIMEOUT_MS`) are **optional**. When unconfigured, slow (`> AI_TIMEOUT_MS`), or failing, `AiService` aborts via `AbortController` and returns a deterministic fallback summary/description without errors.

| Variable | Description | Default / Example |
|---|---|---|
| `NODE_ENV` | Runtime mode (`development`, `production`, `test`) | `development` |
| `PORT` | HTTP port | `3000` |
| `APP_NAME` | Service display name | `Sheger E-commerce API` |
| `CORS_ORIGINS` | Comma-separated CORS allow-list | `http://localhost:3000,http://localhost:5173` |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` / `POSTGRES_PORT` | Docker PostgreSQL credentials & port | `sheger` / `sheger_dev_password` / `sheger_ecommerce` / `5432` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://sheger:sheger_dev_password@localhost:5432/sheger_ecommerce?schema=public` |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | Redis connection for BullMQ | `localhost` / `6379` / *(empty)* |
| `JWT_ACCESS_SECRET` / `JWT_ACCESS_EXPIRES_IN` | Min 32-char secret & TTL for access tokens | *(required)* / `15m` |
| `JWT_REFRESH_SECRET` / `JWT_REFRESH_EXPIRES_IN` | Min 32-char secret & TTL for refresh tokens | *(required)* / `7d` |
| `THROTTLE_TTL_MS` / `THROTTLE_LIMIT` | Global rate-limit window & max requests | `60000` / `100` |
| `STORAGE_PROVIDER` / `UPLOAD_LOCAL_DIR` | Media backend (`local` \| `minio`) & local dir | `local` / `uploads` |
| `MINIO_IMAGE` / `MINIO_ENDPOINT` / `MINIO_PORT` / `MINIO_CONSOLE_PORT` | MinIO container image & ports | `cgr.dev/chainguard/minio:latest` / `http://localhost:9000` / `9000` / `9001` |
| `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` / `MINIO_BUCKET` | MinIO S3 credentials & bucket | `minioadmin` / `minioadmin123` / `sheger-media` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | Nodemailer SMTP config | `localhost` / `1025` / `false` / *(empty)* / `noreply@sheger-ecommerce.local` |
| `AI_API_URL` / `AI_API_KEY` / `AI_MODEL` / `AI_TIMEOUT_MS` | Optional LLM endpoint, key, model & timeout | *(empty)* / *(empty)* / `gemini-2.5-flash` / `5000` |
| `UNPAID_ORDER_EXPIRY_MINUTES` | Prepaid unpaid order expiry TTL | `30` |
| `DEFAULT_SHIPPING_FEE_MINOR` | Flat shipping fee in santim (`15000` = 150 ETB) | `15000` |

---

## 3. Concern-to-File Ownership & Request Lifecycle

### Concern-to-File Ownership
| Concern | Primary File(s) |
|---|---|
| Env validation & config | `src/config/env.validation.ts`, `src/config/app-config.module.ts` |
| Global pipeline & DI root | `src/app.module.ts`, `src/main.ts` |
| Request ID, envelopes & errors | `src/common/middleware/request-id.middleware.ts`, `src/common/interceptors/`, `src/common/filters/all-exceptions.filter.ts` |
| Auth, Argon2id & refresh rotation | `src/auth/auth.service.ts`, `src/auth/strategies/jwt.strategy.ts` |
| RBAC & IDOR isolation (`404`-not-`403`) | `src/common/guards/roles.guard.ts`, `src/customers/customers.service.ts`, `src/orders/orders.service.ts` |
| Idempotency keys (`409` / `422` / replay) | `src/common/services/idempotency.service.ts` |
| Uploads & Sharp thumbnails | `src/uploads/uploads.service.ts`, `src/uploads/magic-bytes.util.ts`, `src/uploads/image-thumbnails.processor.ts` |
| AI enrichment (`AbortController` + fallback) | `src/ai/ai.service.ts` |
| Row-locked inventory & ledger | `src/inventory/inventory.service.ts` |
| Checkout & joint state machine | `src/orders/orders.service.ts`, `src/orders/order-state-machine.ts`, `src/orders/orders-expiry.processor.ts` |
| Payments & immutable refunds | `src/payments/payments.service.ts` |
| Email notifications worker | `src/notifications/notifications.service.ts`, `src/notifications/notifications.processor.ts` |
| Reporting & revenue aggregations | `src/reports/reports.service.ts` |
| DB schema, `CHECK` constraints & seed | `prisma/schema.prisma`, `prisma/migrations/0001_init/migration.sql`, `prisma/seed.ts` |

### Request Lifecycle

Every HTTP request traverses the NestJS pipeline in strict order:
1. **`RequestIdMiddleware`** — Propagates or generates `x-request-id` before guards execute.
2. **`ThrottlerGuard` -> `JwtAuthGuard` -> `RolesGuard`** — Rate-limiting, JWT authentication (`@Public()` opt-out), and RBAC (`@Roles()`).
3. **`LoggingInterceptor` -> `TransformInterceptor`** — Logs method, URL, status, and duration via NestJS `Logger` with `requestId` and wraps responses in `{ data, meta }`.
4. **`ValidationPipe`** — Enforces DTO validation (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`).
5. **Controller -> Service -> Prisma/BullMQ** — Controllers handle HTTP only; services own domain logic and transactions.
6. **`AllExceptionsFilter`** — Formats all errors into `{ statusCode, message, error, requestId, timestamp }` without leaking stack traces.

---

## 4. Complete Endpoint Directory (`/api/v1`)

| Group | Method & Path | Access | Description |
|---|---|---|---|
| **Health** | `GET /health` | Public | Service liveness check |
| **Auth** | `POST /auth/register` | Public | Register customer account |
| | `POST /auth/login` | Public | Login & issue access + refresh tokens |
| | `POST /auth/refresh` | Public | Rotate refresh token (with reuse detection) |
| | `POST /auth/logout` | Authenticated | Revoke current refresh token |
| **Users** | `GET /users/me` | Authenticated | Get current user profile |
| | `GET /users` | `ADMIN` | List all users |
| | `PATCH /users/:id/role` | `ADMIN` | Update user role or active status |
| **Customers** | `GET /customers/me` | Authenticated | Get customer profile & addresses |
| | `PATCH /customers/me` | Authenticated | Update customer profile |
| | `GET /customers/me/addresses` | Authenticated | List own delivery addresses |
| | `POST /customers/me/addresses` | Authenticated | Create delivery address |
| | `PATCH /customers/me/addresses/:id` | Authenticated | Update own address (`404` if not owned) |
| | `DELETE /customers/me/addresses/:id` | Authenticated | Delete own address (`404` if not owned) |
| **Categories** | `GET /categories` | Public | List category tree |
| | `POST /categories` | `ADMIN`, `INVENTORY_MANAGER` | Create category |
| **Products & AI** | `GET /products` | Public | List active products with search & pagination |
| | `GET /products/:id` | Public | Get product details & computed available stock |
| | `POST /products` | `ADMIN`, `INVENTORY_MANAGER` | Create product |
| | `PATCH /products/:id` | `ADMIN`, `INVENTORY_MANAGER` | Update product |
| | `DELETE /products/:id` | `ADMIN`, `INVENTORY_MANAGER` | Deactivate product |
| | `POST /products/:id/images` | `ADMIN`, `INVENTORY_MANAGER` | Upload image (5MB, magic-byte + Sharp thumbnails) |
| | `POST /products/:id/generate-description` | `ADMIN`, `INVENTORY_MANAGER` | Generate AI description (timeout + fallback) |
| | `GET /products/:id/ai-summary` | Public | Get AI product summary (timeout + fallback) |
| **Inventory** | `GET /inventory/:productId` | `ADMIN`, `INVENTORY_MANAGER` | Get `onHand`, `reserved`, `available` |
| | `POST /inventory/:productId/restock` | `ADMIN`, `INVENTORY_MANAGER` | Restock & append `RESTOCK` ledger row |
| | `POST /inventory/:productId/adjust` | `ADMIN`, `INVENTORY_MANAGER` | Adjust stock & append `ADJUSTMENT` ledger row |
| | `GET /inventory/:productId/movements` | `ADMIN`, `INVENTORY_MANAGER` | View append-only stock movement ledger |
| **Cart** | `GET /cart` | Authenticated | Get cart with add-time price snapshot & drift flag |
| | `POST /cart/items` | Authenticated | Add item to cart |
| | `PATCH /cart/items/:productId` | Authenticated | Update item quantity (`0` removes) |
| | `DELETE /cart/items/:productId` | Authenticated | Remove item from cart |
| | `DELETE /cart` | Authenticated | Clear cart |
| **Orders** | `POST /orders` | Authenticated | Atomic checkout (`Idempotency-Key` required) |
| | `GET /orders` | Authenticated | List own orders |
| | `GET /orders/:id` | Authenticated | Get own order (`404` if not owned) |
| | `POST /orders/:id/cancel` | Authenticated | Cancel own `PENDING` order (`404` if not owned) |
| | `PATCH /orders/:id/status` | `ADMIN`, `ORDER_MANAGER` | Joint order-payment state transition |
| **Payments** | `POST /orders/:id/payments` | Authenticated | Record payment (`Idempotency-Key` required) |
| | `POST /payments/:id/verify` | `ADMIN`, `ORDER_MANAGER` | Verify or reject pending payment |
| | `POST /payments/:id/refund` | `ADMIN`, `ORDER_MANAGER` | Create immutable refund record |
| **Reports** | `GET /reports/low-stock` | `ADMIN`, `INVENTORY_MANAGER` | Active products at/below `reorderAt` |
| | `GET /reports/orders-by-status` | `ADMIN`, `ORDER_MANAGER` | Order count & total minor by status |
| | `GET /reports/daily-revenue` | `ADMIN`, `ORDER_MANAGER` | Daily revenue from `COMPLETED` payments only |

---

## 5. Security & Threat Model

| Threat | Mitigation |
|---|---|
| **JWT Theft** | Access tokens are short-lived (`15m`), signed with a min 32-char secret, validated on every request by `JwtAuthGuard` + `JwtStrategy` (which also verifies `user.isActive` in the DB). |
| **Refresh Token Replay** | Refresh tokens are stored as SHA-256 hashes in `refresh_tokens` with a `familyId`. Presenting an already-revoked token triggers reuse detection and revokes the entire token family immediately. |
| **IDOR (Insecure Direct Object Reference)** | Customer-scoped queries (`addresses`, `orders`, `payments`) filter by `customerId` and return `404 Not Found` instead of `403 Forbidden` to prevent resource existence enumeration. |
| **Mass Assignment** | Global `ValidationPipe` enforces `whitelist: true` and `forbidNonWhitelisted: true`, stripping/rejecting any unexpected properties before controllers receive DTOs. |
| **Brute Force & Credential Stuffing** | Global `ThrottlerGuard` rate-limits requests (`THROTTLE_LIMIT` per `THROTTLE_TTL_MS`), and passwords are hashed with `Argon2id` (`@node-rs/argon2`). |
| **Malicious File Uploads & EXIF Leaks** | `Multer` enforces a 5MB file cap; `magic-bytes.util.ts` verifies JPEG/PNG/WebP signatures against the declared MIME type; `Sharp` strips EXIF metadata during async thumbnail generation. |
| **Overselling & Race Conditions** | `OrdersService.checkout` locks `inventory` rows in deterministic `productId` order via `SELECT ... FOR UPDATE` inside a Prisma transaction, backed by DB `CHECK (reserved <= on_hand)`. |
| **Secret Leakage** | `.env` is gitignored, `LoggingInterceptor` redacts sensitive keys, `AllExceptionsFilter` never leaks stack traces to clients, and Joi validates required secrets at boot. |
| **Duplicate Orders / Double Payments** | `POST /orders` and `POST /orders/:id/payments` require `Idempotency-Key` backed by `idempotency_keys` (replays return cached response; concurrent in-flight returns `409`; payload mismatch returns `422`). |

---

## 6. Known Limitations & Future Improvements

- **Manual Payment Verification:** Local payment methods (`TELEBIRR`, `CBE_BIRR`, `BANK_TRANSFER`) record an external transaction reference and await staff verification (`POST /payments/:id/verify`); future iterations can integrate signed payment gateway webhooks.
- **Single-Vendor Scope:** Designed as a single-vendor store (no `vendor_id` multi-tenancy). Expanding to a marketplace would require vendor partitioning and split payouts.
- **Short-Lived Access Token on Logout:** `POST /auth/logout` revokes the refresh token immediately, while existing `15m` JWT access tokens remain valid until expiry unless a Redis token blocklist is added.

---

## 7. Testing & Verification Scripts

```bash
# Unit tests (state machine, AI timeout fallback, magic-bytes, RBAC)
npm test

# E2E tests (HTTP lifecycle + error envelope)
npm run test:e2e

# Full PostgreSQL-backed API E2E tests (concurrency, idempotency, 404 isolation)
RUN_DB_E2E=true npm run test:api

# Export OpenAPI specification to openapi.json
npm run docs:export

# Route-by-route authorization matrix (45 checks) & security attacks (13 checks) against running server
bash ./scripts/authz-matrix.sh
bash ./scripts/attack.sh

# Full capstone verification suite (lint, build, docs:export, unit, DB E2E, authz, attacks, /api/docs)
bash ./scripts/final-check.sh
```
