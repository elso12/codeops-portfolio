# MASTER BUILD SPECIFICATION: Sheger E-commerce Backend (NestJS Capstone)

## 1. Role & Engineering Mandate
- **Repository:** `https://github.com/elso12/Shagar-E-commerce` (IATEK CodeOps NestJS Capstone Project)
- **Goal:** Production-grade, hireable-quality backend-only NestJS + TypeScript application.
- **Rule #1 (Git Hygiene):** Commit incrementally after each completed milestone with conventional commit messages (`feat(auth): ...`, `feat(inventory): ...`).
- **Rule #2 (Code Quality):** Zero `any` types, zero `console.log` clutter, zero dead code, no business logic inside controllers.
- **Rule #3 (Secrets):** Never commit `.env` or secrets. Maintain a complete `.env.example` with safe local defaults.

## 2. Technology Stack
- **Runtime & Framework:** Node.js, NestJS, TypeScript (strict mode).
- **Database & ORM:** PostgreSQL 16 + Prisma (raw SQL in migrations for `CHECK` constraints, partial unique indexes, and `citext`).
- **Auth & Security:** JWT (15m access token + 7d rotating refresh token stored hashed), `Argon2id` password hashing, Passport JWT strategy, global `JwtAuthGuard` + `@Public()`, `@Roles()`, `helmet`, explicit CORS allow-list, `@nestjs/throttler`, `class-validator` + `class-transformer` (`whitelist: true`, `forbidNonWhitelisted: true`).
- **Request Lifecycle:**
  1. `RequestIdMiddleware` (attaches/propagates `x-request-id` before guards run)
  2. `JwtAuthGuard` & `RolesGuard`
  3. `LoggingInterceptor` & `TransformInterceptor` (`{ data, meta }`)
  4. `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`)
  5. `AllExceptionsFilter` (`{ statusCode, message, error, requestId, timestamp }`)
- **File Uploads & Images:** `Multer` (5MB limit, MIME + magic-byte file signature check) + `Sharp` (async background thumbnail generation 400px/800px + EXIF stripping).
- **Queues & Background Jobs:** `BullMQ` + `Redis` (email notifications via `Nodemailer`, image thumbnails via `Sharp`, unpaid-order expiry every 5 mins).
- **AI Integration:** `AiModule` providing `POST /api/v1/products/:id/generate-description` (Admin/Inventory Manager) and `GET /api/v1/products/:id/ai-summary` (Public) using `AbortController` with strict timeout (5000ms) and graceful fallback.
- **Logging & Docs:** NestJS built-in `Logger` (with sensitive field redaction), Swagger/OpenAPI at `/api/docs`, exportable Postman collection.
- **Local Infrastructure:** `docker-compose.yml` running `postgres`, `redis`, and `minio`.

## 3. Core Domain Invariants
1. **Integer Money (`_minor`):** All currency values stored as integer **santim** (1 ETB = 100 santim) with `CHECK (col >= 0)`. Zero floats.
2. **Three-Number Stock Model:** `on_hand` and `reserved` in `inventory` with `CHECK (reserved <= on_hand)`. `available = on_hand - reserved` computed dynamically. Checkout uses `SELECT ... FOR UPDATE` inside a Prisma transaction.
3. **Joint Order & Payment State Machine:** Single enforcement point (`OrdersService.transitionOrder`) inside one DB transaction enforcing valid `(order_status, payment_status)` pairs.
4. **Idempotency:** `Idempotency-Key` header required on `POST /api/v1/orders` and `POST /api/v1/orders/:id/payments` backed by `idempotency_keys` (replay returns original response; in-flight returns `409`; payload mismatch returns `422`).
5. **Security & Isolation (404-not-403):** Cross-customer resource reads/writes return `404 Not Found` instead of `403`.

## 4. Acyclic Module Architecture (14 Modules)
1. `ConfigModule`
2. `CommonModule`
3. `UsersModule`
4. `AuthModule`
5. `CustomersModule`
6. `UploadsModule`
7. `AiModule`
8. `ProductsModule`
9. `InventoryModule`
10. `CartModule`
11. `NotificationsModule`
12. `PaymentsModule`
13. `OrdersModule`
14. `ReportsModule`
