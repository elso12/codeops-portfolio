# Sheger E-commerce Backend API (NestJS Capstone)

Production-grade NestJS + TypeScript backend API for **Sheger E-commerce**, engineered with strict domain invariants, row-locked inventory reservations, idempotent checkout/payments, BullMQ background workers, and resilient AI product enrichment.

---

## 1. Quick Start

```bash
# 1. Start PostgreSQL 16, Redis 7, and MinIO
docker compose up -d

# 2. Install dependencies
npm install --legacy-peer-deps

# 3. Configure environment
cp .env.example .env

# 4. Run Prisma migrations & seed data
npx prisma migrate dev
npx prisma db seed

# 5. Start the API in watch mode
npm run start:dev
```

- **API Base URL:** `http://localhost:3000/api/v1`
- **Swagger / OpenAPI Docs:** `http://localhost:3000/api/docs`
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

| Variable | Description | Default / Example |
|---|---|---|
| `NODE_ENV` | Runtime mode (`development`, `production`, `test`) | `development` |
| `PORT` | HTTP port | `3000` |
| `CORS_ORIGINS` | Comma-separated CORS allow-list | `http://localhost:3000,http://localhost:5173` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://sheger:sheger_dev_password@localhost:5432/sheger_ecommerce?schema=public` |
| `REDIS_HOST` / `REDIS_PORT` | Redis connection for BullMQ | `localhost` / `6379` |
| `JWT_ACCESS_SECRET` | Min 32-char secret for 15m access tokens | *(required)* |
| `JWT_REFRESH_SECRET` | Min 32-char secret for 7d refresh tokens | *(required)* |
| `THROTTLE_TTL_MS` / `THROTTLE_LIMIT` | Global rate limit window & max requests | `60000` / `100` |
| `STORAGE_PROVIDER` | Media storage backend (`local` \| `minio`) | `local` |
| `MINIO_ENDPOINT` / `MINIO_BUCKET` | MinIO S3 endpoint and bucket | `http://localhost:9000` / `sheger-media` |
| `SMTP_HOST` / `SMTP_PORT` | Nodemailer SMTP host & port | `localhost` / `1025` |
| `AI_API_URL` / `AI_API_KEY` | Optional OpenAI-compatible LLM endpoint | *(empty = fallback)* |
| `AI_TIMEOUT_MS` | Strict `AbortController` timeout in ms | `5000` |
| `UNPAID_ORDER_EXPIRY_MINUTES` | Prepaid unpaid order TTL | `30` |
| `DEFAULT_SHIPPING_FEE_MINOR` | Flat shipping fee in santim (`15000` = 150 ETB) | `15000` |

---

## 3. Request Lifecycle

Every HTTP request traverses the NestJS pipeline in strict order:
1. **`RequestIdMiddleware`** — Propagates or generates `x-request-id` before guards execute.
2. **`ThrottlerGuard` -> `JwtAuthGuard` -> `RolesGuard`** — Rate-limiting, JWT authentication (`@Public()` opt-out), and RBAC (`@Roles()`).
3. **`LoggingInterceptor` -> `TransformInterceptor`** — Logs method/path/status/latency with `requestId` and wraps responses in `{ data, meta }`.
4. **`ValidationPipe`** — Enforces DTO validation (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`).
5. **Controller -> Service -> Prisma/BullMQ** — Controllers handle HTTP only; services own domain logic and transactions.
6. **`AllExceptionsFilter`** — Formats all errors into `{ statusCode, message, error, requestId, timestamp }` without leaking stack traces.

---

## 4. Endpoint Directory (`/api/v1`)

- **Health:** `GET /health`
- **Auth:** `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`
- **Users:** `GET /users/me`, `GET /users` (Admin), `PATCH /users/:id/role` (Admin)
- **Customers:** `GET /customers/me`, `PATCH /customers/me`, `GET|POST /customers/me/addresses`, `PATCH|DELETE /customers/me/addresses/:id`
- **Categories & Products:** `GET|POST /categories`, `GET|POST /products`, `GET|PATCH|DELETE /products/:id`, `POST /products/:id/images`
- **AI Enrichment:** `POST /products/:id/generate-description` (Admin/Inventory), `GET /products/:id/ai-summary` (Public)
- **Inventory:** `GET /inventory/:productId`, `POST /inventory/:productId/restock`, `POST /inventory/:productId/adjust`, `GET /inventory/:productId/movements`
- **Cart:** `GET|DELETE /cart`, `POST /cart/items`, `PATCH|DELETE /cart/items/:productId`
- **Orders:** `POST /orders` (`Idempotency-Key`), `GET /orders`, `GET /orders/:id`, `POST /orders/:id/cancel`, `PATCH /orders/:id/status`
- **Payments:** `POST /orders/:id/payments` (`Idempotency-Key`), `POST /payments/:id/verify`, `POST /payments/:id/refund`
- **Reports:** `GET /reports/low-stock`, `GET /reports/orders-by-status`, `GET /reports/daily-revenue`

---

## 5. Security & Threat Model

| Threat | Mitigation |
|---|---|
| **Credential Stuffing & Brute Force** | Global `@nestjs/throttler` rate limiting + `Argon2id` password hashing (`@node-rs/argon2`) + short-lived 15m JWT access tokens. |
| **Refresh Token Theft / Replay** | Refresh tokens are stored as SHA-256 hashes in `refresh_tokens` with `familyId` tracking. Presenting an already-revoked token revokes the entire token family immediately. |
| **IDOR / Cross-Customer Enumeration** | All customer-owned resources (`orders`, `addresses`, `payments`) are queried with `customerId` scope and return `404 Not Found` (never `403`) on unauthorized IDs. |
| **Inventory Overselling (Race Conditions)** | `OrdersService.checkout` locks `inventory` rows in deterministic `productId` order using `SELECT ... FOR UPDATE`, backed by DB `CHECK (reserved <= on_hand)`. |
| **Duplicate Charges / Double Orders** | `POST /orders` and `POST /orders/:id/payments` require `Idempotency-Key` backed by `idempotency_keys` (replays return cached response, concurrent in-flight returns `409`, payload mismatch returns `422`). |
| **Floating-Point Money Drift** | All monetary values are stored as integer **santim** (`_minor`) with PostgreSQL `CHECK` constraints (`>= 0`, `total_minor = subtotal_minor + shipping_fee_minor`). |
| **Malicious File Uploads & EXIF Leaks** | `Multer` enforces a 5MB cap; `magic-bytes.util.ts` verifies JPEG/PNG/WebP signatures against declared MIME; `Sharp` worker strips EXIF metadata when generating thumbnails. |
| **External AI Latency / Outage** | `AiService` enforces a strict `AbortController` timeout (`AI_TIMEOUT_MS=5000`) and falls back deterministically so product endpoints never hang or 500. |
| **HTTP Header / Injection Attacks** | `helmet()` security headers, explicit `CORS_ORIGINS` allow-list, and strict `ValidationPipe` (`whitelist` + `forbidNonWhitelisted`). |

---

## 6. Testing

```bash
# Unit tests (state machine, AI timeout fallback, magic-bytes, RBAC)
npm test

# E2E tests (HTTP lifecycle + error envelope; set RUN_DB_E2E=true with Postgres running for full concurrency/isolation tests)
npm run test:e2e
```
