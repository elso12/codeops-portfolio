# Sheger E-commerce Backend — System Design (`DESIGN.md`)

## 1. Purpose and Scope

The **Sheger E-commerce Backend API** is a single-vendor, production-oriented NestJS + TypeScript REST API for an Ethiopian e-commerce storefront. It manages customer onboarding and delivery addresses, hierarchical product catalogs with image thumbnailing and optional AI copy enrichment, row-locked three-number inventory (`onHand`, `reserved`, `available`), idempotent cart-to-order checkout in integer **santim** (`1 ETB = 100 santim`), a joint order-payment state machine supporting Cash-on-Delivery (COD) and local transfer references (Telebirr, CBE Birr, Bank Transfer), asynchronous email notifications, and staff operational reporting.

Deliberately **out of scope** for this MVP are: multi-vendor marketplace partitioning (`vendor_id` / split payouts), live payment gateway webhook callbacks (payments use reference recording + staff verification), real-time shipping carrier tracking, customer reviews/promotions/coupons, frontend UI rendering, and instant server-side revocation of already-issued 15-minute JWT access tokens on logout.

---

## 2. Data Model

### Entity-Relationship Diagram

```mermaid
erDiagram
  User ||--o| Customer : "has profile"
  User ||--o{ RefreshToken : "owns"
  User ||--o{ AuditLog : "triggers"
  User ||--o{ Notification : "receives"
  User ||--o{ StockMovement : "records"
  User ||--o{ Payment : "verifies"

  Customer ||--o{ Address : "has"
  Customer ||--o| Cart : "owns"
  Customer ||--o{ Order : "places"

  Category ||--o{ Category : "parent/children"
  Category ||--o{ Product : "classifies"

  Product ||--o{ ProductImage : "has"
  Product ||--o| Inventory : "tracks"
  Product ||--o{ StockMovement : "logs"
  Product ||--o{ CartItem : "referenced by"
  Product ||--o{ OrderItem : "ordered as"

  Cart ||--o{ CartItem : "contains"
  Address ||--o{ Order : "ships to"
  Order ||--o{ OrderItem : "snapshots"
  Order ||--o{ Payment : "settled by"
  Payment ||--o{ Payment : "parent/refunds"

  OrderItem {
    uuid id PK
    uuid orderId FK
    uuid productId FK
    string productName "snapshot"
    string sku "snapshot"
    int quantity
    int unitPriceMinor "snapshot at checkout"
    int lineTotalMinor "unitPriceMinor * quantity"
  }

  IdempotencyKey {
    uuid id PK
    string key
    uuid userId
    string route
    string requestHash
    enum status "IN_PROGRESS | COMPLETED"
    int statusCode
    json responseBody
  }
```

- **Required vs. Optional FKs:** `Customer.userId`, `Address.customerId`, `Product.categoryId`, `ProductImage.productId`, `Inventory.productId`, `Cart.customerId`, `CartItem.(cartId, productId)`, `Order.(customerId, addressId)`, `OrderItem.(orderId, productId)`, `Payment.orderId`, and `RefreshToken.userId` are required. Optional FKs (`?`) are `Category.parentId`, `StockMovement.actorUserId`, `Payment.(parentPaymentId, verifiedByUserId)`, `Notification.userId`, and `AuditLog.actorUserId`.
- **Snapshot Integrity:** `CartItem.unitPriceMinor` captures price at add-time; `OrderItem` snapshots `productName`, `sku`, `unitPriceMinor`, and `lineTotalMinor` at checkout so future product edits never mutate historical orders.

### Domain & Data Invariants

| Invariant | Enforcement Layer & Exact File |
|---|---|
| Unique case-insensitive email (`citext`) | DB `citext` unique index (`prisma/migrations/0001_init/migration.sql`) + check in `src/auth/auth.service.ts` |
| Non-empty cart required at checkout | `OrdersService.checkout` (`src/orders/orders.service.ts`) throws `400 BadRequestException` |
| Positive quantities & non-negative integer santim (`*Minor`) | DTO `@IsInt() @Min(0|1)` (`src/*/dto/*.ts`) + DB `CHECK` constraints (`prisma/migrations/0001_init/migration.sql`) |
| Server-computed order totals (`total = subtotal + shipping`) | `OrdersService.checkout` (`src/orders/orders.service.ts`) + DB `CHECK ("total_minor" = "subtotal_minor" + "shipping_fee_minor")` |
| Cart price-drift guard (`unitPriceMinor === product.priceMinor`) | `OrdersService.checkout` (`src/orders/orders.service.ts`) throws `409 ConflictException` |
| Three-number stock & no overselling (`reserved <= on_hand`) | `InventoryService.reserveStockTx` (`SELECT ... FOR UPDATE` in `src/inventory/inventory.service.ts`) + DB `CHECK ("reserved" <= "on_hand")` |
| Single default address per customer & primary image per product | Transaction reset + partial unique indexes (`uq_addresses_one_default_per_customer`, `uq_product_images_one_primary_per_product`) in `migration.sql` |
| Forward-only joint order-payment transitions | `validateOrderTransition` (`src/orders/order-state-machine.ts`) called inside `OrdersService.transitionOrder` (`src/orders/orders.service.ts`) |
| Idempotent checkout & payment recording | `IdempotencyService.execute` (`src/common/services/idempotency.service.ts`) + `@@unique([key, userId, route])` in `prisma/schema.prisma` |
| Cross-customer isolation (`404`-not-`403`) | Scoped `customerId` queries in `src/customers/customers.service.ts`, `src/orders/orders.service.ts`, `src/payments/payments.service.ts` |

### Order Status Machine (`src/orders/order-state-machine.ts`)

| From | To | Permitted Role(s) | Payment & Stock Preconditions / Side Effects |
|---|---|---|---|
| `PENDING` | `CONFIRMED` | `ADMIN`, `ORDER_MANAGER` | Prepaid (`TELEBIRR`, `CBE_BIRR`, `BANK_TRANSFER`) requires `paymentStatus = COMPLETED`; `COD` allowed with `PENDING`. |
| `PENDING` | `CANCELLED` | `CUSTOMER` (own order only), `ADMIN`, `ORDER_MANAGER`, Expiry Worker | Releases reserved stock (`RELEASE` movement). |
| `CONFIRMED` | `PROCESSING` | `ADMIN`, `ORDER_MANAGER` | None (`stockAction: NONE`). |
| `CONFIRMED` | `CANCELLED` | `ADMIN`, `ORDER_MANAGER` | Releases reserved stock (`RELEASE` movement). |
| `PROCESSING` | `SHIPPED` | `ADMIN`, `ORDER_MANAGER` | Fulfills stock (`FULFILL`: decrements `onHand` & `reserved`). |
| `PROCESSING` | `CANCELLED` | `ADMIN`, `ORDER_MANAGER` | Releases reserved stock (`RELEASE` movement). |
| `SHIPPED` | `DELIVERED` | `ADMIN`, `ORDER_MANAGER` | `COD` auto-marks `paymentStatus = COMPLETED`; prepaid requires `paymentStatus = COMPLETED`. |
| `DELIVERED` | `REFUNDED` | `ADMIN`, `ORDER_MANAGER` | Requires `paymentStatus = REFUNDED` (via `PaymentsService.refundPayment`). |
| `CANCELLED` | `REFUNDED` | `ADMIN`, `ORDER_MANAGER` | Requires `paymentStatus = REFUNDED`. |
| `REFUNDED` | *(none)* | — | Terminal state; any transition throws `409 ConflictException`. |

Any transition not listed above (including same-status transitions) throws `409 ConflictException`.

### Entity vs. Table vs. Response DTO Mapping

| Domain Entity | PostgreSQL Table | Excluded / Transformed Fields in API Responses |
|---|---|---|
| `User` | `users` | `passwordHash` is stripped by `UsersService.toSafeUser()` (`SafeUser` exposes only `id`, `email`, `role`, `isActive`, `createdAt`). |
| `RefreshToken` | `refresh_tokens` | Never returned directly; raw token is issued once at login/register/refresh and only its SHA-256 `tokenHash` is persisted. |
| `Product` + `Inventory` | `products`, `inventory` | `Inventory` rows are flattened into `stock: { onHand, reserved, available }` where `available = onHand - reserved` is computed dynamically. |
| `ProductImage` | `product_images` | Returns `originalKey`, `thumb400Key`, `thumb800Key`, `mimeType`, `sizeBytes`, `isPrimary` (absolute disk/S3 paths are never exposed). |
| `Cart` + `CartItem` | `carts`, `cart_items` | Mapped to `CartView` with computed `priceChanged`, `lineTotalMinor`, `subtotalMinor`, and `hasPriceChanges`. |

---

## 3. API Contract

Global prefix: `/api/v1`. All success responses are wrapped by `TransformInterceptor` in `{ data, meta: { requestId, timestamp, ... } }`. All errors are wrapped by `AllExceptionsFilter` in `{ statusCode, message, error, requestId, timestamp }`.

| Route | Method | Auth / Role | Success (Code + Shape) | Refuses With (Error Codes) |
|---|---|---|---|---|
| `/api/v1/health` | `GET` | `@Public()` | `200` `{ data: { status, service, uptimeSeconds }, meta }` | `429` |
| `/api/v1/auth/register` | `POST` | `@Public()` | `201` `{ data: { accessToken, refreshToken, user }, meta }` | `400`, `409`, `429` |
| `/api/v1/auth/login` | `POST` | `@Public()` | `200` `{ data: { accessToken, refreshToken, user }, meta }` | `400`, `401`, `429` |
| `/api/v1/auth/refresh` | `POST` | `@Public()` | `200` `{ data: { accessToken, refreshToken, user }, meta }` | `400`, `401`, `429` |
| `/api/v1/auth/logout` | `POST` | Authenticated | `200` `{ data: { loggedOut: true }, meta }` | `400`, `401`, `429` |
| `/api/v1/users/me` | `GET` | Authenticated | `200` `{ data: SafeUser, meta }` | `401`, `404` |
| `/api/v1/users` | `GET` | `ADMIN` | `200` `{ data: SafeUser[], meta }` | `401`, `403` |
| `/api/v1/users/:id/role` | `PATCH` | `ADMIN` | `200` `{ data: SafeUser, meta }` | `400`, `401`, `403`, `404` |
| `/api/v1/customers/me` | `GET` | Authenticated | `200` `{ data: Customer & { addresses }, meta }` | `401`, `404` |
| `/api/v1/customers/me` | `PATCH` | Authenticated | `200` `{ data: Customer, meta }` | `400`, `401`, `404` |
| `/api/v1/customers/me/addresses` | `GET` | Authenticated | `200` `{ data: Address[], meta }` | `401`, `404` |
| `/api/v1/customers/me/addresses` | `POST` | Authenticated | `201` `{ data: Address, meta }` | `400`, `401`, `404` |
| `/api/v1/customers/me/addresses/:id` | `PATCH` | Authenticated | `200` `{ data: Address, meta }` | `400`, `401`, `404` |
| `/api/v1/customers/me/addresses/:id` | `DELETE` | Authenticated | `200` `{ data: { deleted: true }, meta }` | `400`, `401`, `404` |
| `/api/v1/categories` | `GET` | `@Public()` | `200` `{ data: CategoryTree[], meta }` | `429` |
| `/api/v1/categories` | `POST` | `ADMIN`, `INVENTORY_MANAGER` | `201` `{ data: Category, meta }` | `400`, `401`, `403`, `404`, `409` |
| `/api/v1/products` | `GET` | `@Public()` | `200` `{ data: ProductWithStock[], meta: { page, limit, total } }` | `400`, `429` |
| `/api/v1/products/:id` | `GET` | `@Public()` | `200` `{ data: ProductWithStock, meta }` | `400`, `404` |
| `/api/v1/products` | `POST` | `ADMIN`, `INVENTORY_MANAGER` | `201` `{ data: ProductWithStock, meta }` | `400`, `401`, `403`, `404`, `409` |
| `/api/v1/products/:id` | `PATCH` | `ADMIN`, `INVENTORY_MANAGER` | `200` `{ data: ProductWithStock, meta }` | `400`, `401`, `403`, `404` |
| `/api/v1/products/:id` | `DELETE` | `ADMIN`, `INVENTORY_MANAGER` | `200` `{ data: { deactivated: true }, meta }` | `400`, `401`, `403`, `404` |
| `/api/v1/products/:id/images` | `POST` | `ADMIN`, `INVENTORY_MANAGER` | `201` `{ data: ProductImage, meta }` | `400`, `401`, `403`, `404`, `413` |
| `/api/v1/products/:id/generate-description` | `POST` | `ADMIN`, `INVENTORY_MANAGER` | `201` `{ data: { productId, text, source, fallbackReason? }, meta }` | `400`, `401`, `403`, `404` |
| `/api/v1/products/:id/ai-summary` | `GET` | `@Public()` | `200` `{ data: { productId, text, source, fallbackReason? }, meta }` | `400`, `404` |
| `/api/v1/inventory/:productId` | `GET` | `ADMIN`, `INVENTORY_MANAGER` | `200` `{ data: StockLevelView, meta }` | `400`, `401`, `403`, `404` |
| `/api/v1/inventory/:productId/restock` | `POST` | `ADMIN`, `INVENTORY_MANAGER` | `201` `{ data: StockLevelView, meta }` | `400`, `401`, `403`, `404` |
| `/api/v1/inventory/:productId/adjust` | `POST` | `ADMIN`, `INVENTORY_MANAGER` | `201` `{ data: StockLevelView, meta }` | `400`, `401`, `403`, `404`, `409` |
| `/api/v1/inventory/:productId/movements` | `GET` | `ADMIN`, `INVENTORY_MANAGER` | `200` `{ data: StockMovement[], meta }` | `400`, `401`, `403`, `404` |
| `/api/v1/cart` | `GET` | Authenticated | `200` `{ data: CartView, meta }` | `401`, `404` |
| `/api/v1/cart/items` | `POST` | Authenticated | `201` `{ data: CartView, meta }` | `400`, `401`, `404`, `409` |
| `/api/v1/cart/items/:productId` | `PATCH` | Authenticated | `200` `{ data: CartView, meta }` | `400`, `401`, `404`, `409` |
| `/api/v1/cart/items/:productId` | `DELETE` | Authenticated | `200` `{ data: CartView, meta }` | `400`, `401`, `404` |
| `/api/v1/cart` | `DELETE` | Authenticated | `200` `{ data: { cleared: true }, meta }` | `401`, `404` |
| `/api/v1/orders` | `POST` | Authenticated (`Idempotency-Key`) | `201` `{ data: OrderWithItems, meta }` | `400`, `401`, `404`, `409`, `422` |
| `/api/v1/orders` | `GET` | Authenticated | `200` `{ data: OrderWithItems[], meta }` | `401`, `404` |
| `/api/v1/orders/:id` | `GET` | Authenticated | `200` `{ data: OrderWithItems, meta }` | `400`, `401`, `404` |
| `/api/v1/orders/:id/cancel` | `POST` | Authenticated | `201` `{ data: OrderWithItems, meta }` | `400`, `401`, `404`, `409` |
| `/api/v1/orders/:id/status` | `PATCH` | `ADMIN`, `ORDER_MANAGER` | `200` `{ data: OrderWithItems, meta }` | `400`, `401`, `403`, `404`, `409` |
| `/api/v1/orders/:id/payments` | `POST` | Authenticated (`Idempotency-Key`) | `201` `{ data: Payment, meta }` | `400`, `401`, `404`, `409`, `422` |
| `/api/v1/payments/:id/verify` | `POST` | `ADMIN`, `ORDER_MANAGER` | `201` `{ data: Payment, meta }` | `400`, `401`, `403`, `404`, `409` |
| `/api/v1/payments/:id/refund` | `POST` | `ADMIN`, `ORDER_MANAGER` | `201` `{ data: Payment, meta }` | `400`, `401`, `403`, `404`, `409` |
| `/api/v1/reports/low-stock` | `GET` | `ADMIN`, `INVENTORY_MANAGER` | `200` `{ data: LowStockItem[], meta }` | `401`, `403` |
| `/api/v1/reports/orders-by-status` | `GET` | `ADMIN`, `ORDER_MANAGER` | `200` `{ data: OrderStatusSummary[], meta }` | `401`, `403` |
| `/api/v1/reports/daily-revenue` | `GET` | `ADMIN`, `ORDER_MANAGER` | `200` `{ data: DailyRevenueRow[], meta }` | `400`, `401`, `403` |

- **Contract Audit Notes:** All 44 routes under `/api/v1` use integer `*Minor` santim fields, `404` on cross-customer IDs vs. `403` on RBAC mismatches, and are documented in Swagger (`/api/docs`) and `postman_collection.json`. Only `GET /api/v1/products` paginates (`page`, `limit`, `total`); list endpoints for orders, users, addresses, and stock movements return unpaginated arrays. Action `POST` routes (`cancel`, `verify`, `refund`, `restock`, `adjust`, `generate-description`) return `201` (Nest default) rather than `200`.

---

## 4. Architecture

### Four-Layer Dependency Rule

```mermaid
flowchart TB
  C["1. Controllers & HTTP Pipeline\n(*.controller.ts, Guards, Interceptors, ValidationPipe, AllExceptionsFilter)"]
  S["2. Application Services & Workers\n(*.service.ts, *.processor.ts, IdempotencyService, AuditService)"]
  D["3. Domain Policies & Invariants\n(order-state-machine.ts, magic-bytes.util.ts, StockMovement / CHECK rules)"]
  I["4. Infrastructure Adapters\n(PrismaService / PostgreSQL, BullMQ / Redis, Local/MinIO Storage, Nodemailer, AI fetch)"]

  C --> S
  S --> D
  S --> I
```

Dependencies point strictly downward: controllers contain zero domain logic and never inject `PrismaService`; services orchestrate transactions, domain rules, and infrastructure adapters.

### Module Dependency Graph (`imports` in `src/`)

```mermaid
flowchart LR
  AppModule --> AppConfigModule
  AppModule --> CommonModule
  AppModule --> UsersModule
  AppModule --> AuthModule
  AppModule --> CustomersModule
  AppModule --> UploadsModule
  AppModule --> AiModule
  AppModule --> ProductsModule
  AppModule --> InventoryModule
  AppModule --> CartModule
  AppModule --> NotificationsModule
  AppModule --> PaymentsModule
  AppModule --> OrdersModule
  AppModule --> ReportsModule

  AuthModule --> UsersModule
  ProductsModule --> UploadsModule
  ProductsModule --> AiModule
  CartModule --> CustomersModule
  PaymentsModule --> CustomersModule
  OrdersModule --> CustomersModule
  OrdersModule --> InventoryModule
  OrdersModule -. "order.status.changed (EventEmitter2)" .-> NotificationsModule
  ProductsModule -. "product.updated (EventEmitter2)" .-> ProductsGateway
```

`AppConfigModule` and `CommonModule` are `@Global()`. `OrdersService` and `ProductsService` emit domain events via `EventEmitter2` without directly importing WebSocket gateways, queues, or mailers. Verified with `madge`: **0 circular dependencies**.

---

## 5. Cross-Cutting Concerns

- **Authentication:** `JwtAuthGuard` (`APP_GUARD`) validates 15m Bearer JWTs via `JwtStrategy` (`@Public()` opts out); `AuthService` hashes passwords with Argon2id and rotates SHA-256 hashed 7d refresh tokens with family reuse revocation.
- **Authorisation:** `RolesGuard` (`APP_GUARD`) enforces `@Roles(...)` (`403` on role mismatch), while customer services scope queries by `customerId` and throw `404` on cross-customer IDs.
- **Validation:** `ValidationPipe` (`APP_PIPE` in `AppModule`) enforces `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`, and `enableImplicitConversion: true`.
- **Errors:** `AllExceptionsFilter` (`APP_FILTER`) catches all errors and returns `{ statusCode, message, error, requestId, timestamp }` without leaking stack traces.
- **Logging:** `RequestIdMiddleware` attaches `x-request-id`; `LoggingInterceptor` (`APP_INTERCEPTOR`) logs method, URL, status, and duration via NestJS `Logger` (with `redactSensitive` helper for secret keys).
- **Configuration:** `AppConfigModule` validates all env vars at startup via Joi (`src/config/env.validation.ts`); zero `process.env` reads exist outside `src/config/`.
- **Rate Limiting:** `ThrottlerGuard` (`APP_GUARD`) enforces global `THROTTLE_LIMIT` per `THROTTLE_TTL_MS` across all routes.
- **Async Work & Degradation:** BullMQ workers handle 400px/800px Sharp thumbnails (`image-thumbnails`), Nodemailer emails (`email-notifications` via `NotificationsListener` with idempotent `jobId: order-status-${orderId}-${to}`), and 5-minute unpaid-order expiry (`order-expiry`). WebSocket gateways (`OrdersGateway` for `order:${orderId}` and `ProductsGateway` for `staff:inventory` only) subscribe to `EventEmitter2` domain events. If Redis is down, HTTP endpoints catch enqueue errors and log warnings without failing requests; if the LLM API is unconfigured, slow (`> AI_TIMEOUT_MS`), or down, `AiService` aborts via `AbortController` and returns a deterministic fallback.

---

## 6. Architecture Decision Records (ADRs)

### D1: Integer Money in Santim (`*Minor`)
- **Context:** Floating-point arithmetic (`Number` / `FLOAT`) causes rounding drift in totals, refunds, and daily revenue sums.
- **Decision:** Store and compute all monetary amounts as integer santim (`1 ETB = 100 santim`) in `*Minor` columns with PostgreSQL `CHECK` constraints (`>= 0`, `total_minor = subtotal_minor + shipping_fee_minor`).
- **Consequence:** Exact arithmetic across checkout, payments, and SQL `SUM()` reports; clients format minor units to ETB for display.
- **Status:** Accepted & enforced in DB + DTOs.

### D2: `404 Not Found` Instead of `403 Forbidden` on Cross-Customer Resources
- **Context:** Returning `403` when Customer B requests Customer A's order or address UUID confirms the resource exists (IDOR oracle).
- **Decision:** Scope all customer-owned queries with `where: { id, customerId }` and throw `NotFoundException` (`404`) when no row matches, reserving `403` strictly for RBAC `@Roles()` failures.
- **Consequence:** Eliminates cross-customer existence enumeration; verified in `test/app.e2e-spec.ts`.
- **Status:** Accepted & enforced.

### D3: Pessimistic Row-Locked Inventory (`SELECT ... FOR UPDATE`) + Idempotency Keys
- **Context:** Concurrent checkouts for the last unit can oversell stock, and client retries on timeouts can create duplicate orders or payments.
- **Decision:** Lock `inventory` rows in deterministic `productId` order with `SELECT ... FOR UPDATE` inside Prisma transactions, and require `Idempotency-Key` on `POST /orders` and `POST /orders/:id/payments` backed by `idempotency_keys`.
- **Consequence:** Zero overselling and deadlock avoidance, with safe replay (`201`), in-flight lock (`409`), and payload-mismatch rejection (`422`); slightly higher lock contention on hot SKUs.
- **Status:** Accepted & verified under concurrency E2E test.

### D4: Deterministic AI Fallback with `AbortController` Timeout
- **Context:** External LLM APIs may be unconfigured in local evaluation, rate-limited, or slow, which must never break product endpoints.
- **Decision:** Wrap upstream `fetch` calls in `AiService` with `AbortController` (`AI_TIMEOUT_MS=5000`) and return a structured `{ text, source: 'fallback', fallbackReason }` response on timeout, non-2xx, or missing keys.
- **Consequence:** Product description/summary endpoints remain 100% available and testable offline.
- **Status:** Accepted & verified in unit and E2E tests.

### D5: Local Payment Reference Verification & `StorageProvider` Abstraction
- **Context:** Local Ethiopian payment gateways and production S3 credentials are unavailable during local Capstone evaluation.
- **Decision:** Record payment references (`TELEBIRR`, `CBE_BIRR`, `BANK_TRANSFER`) with staff verification (`POST /payments/:id/verify`), and abstract media behind `StorageProvider` (`local` disk vs. `minio` S3).
- **Consequence:** Full payment lifecycle (including immutable refunds) and image thumbnailing work locally without external keys, while keeping webhook/S3 swap points clean.
- **Status:** Accepted (see `GAPS.md` #1, #5).

### D6: What Would Change If Starting Over
- **Context:** Building under Capstone timelines left a few minor inconsistencies in HTTP status codes, pagination, and `StorageProvider` URL serving.
- **Decision:** If starting over, standardize action `POST` endpoints to `@HttpCode(200)`, add cursor/page pagination to all list endpoints, return signed download URLs from `StorageProvider`, and embed Mailpit in `docker-compose.yml`.
- **Consequence:** Uniform client ergonomics across all 44 endpoints and zero manual SMTP setup in local dev.
- **Status:** Proposed for post-capstone iteration.

---

## 7. Known Divergences

| # | Design Expectation | Current Code Behavior | Target Fix / Status |
|---|---|---|---|
| 1 | Action `POST` endpoints (`cancel`, `verify`, `refund`, `restock`, `adjust`, `generate-description`) return `200 OK` | No `@HttpCode(HttpStatus.OK)` decorator on those routes, so NestJS returns `201 Created` | Add `@HttpCode(HttpStatus.OK)` if strict `200` semantics are desired (tracked) |
| 2 | Consistent pagination envelope across all collection `GET` endpoints | Only `GET /api/v1/products` accepts `page`/`limit` and returns `meta: { page, limit, total }`; `orders`, `users`, `addresses`, and `movements` return flat arrays | Add shared `PaginationQueryDto` to remaining list endpoints (post-MVP) |
| 3 | Automated payment gateway webhook verification | Payments are recorded by reference and verified manually by staff (`GAPS.md` #1) | Add signed provider webhook handlers when merchant keys exist |
| 4 | Immediate token invalidation on `POST /auth/logout` | Only the refresh token is revoked; 15m access tokens remain valid until expiry (`GAPS.md` #3) | Add Redis `jti` blocklist in `JwtStrategy.validate` if needed |
| 5 | Pre-signed / public image URLs in `ProductImage` responses | `UploadsService` returns storage keys (`originalKey`, `thumb400Key`, `thumb800Key`) only (`GAPS.md` #5) | Add `getSignedUrl(key)` to `StorageProvider` |
| 6 | Bundled local SMTP sink in `docker-compose.yml` | No Mailpit/Mailhog container; `NotificationsProcessor` logs `ECONNREFUSED 127.0.0.1:1025` unless an external SMTP sink runs (`GAPS.md` #4) | Add `mailpit` service to `docker-compose.yml` |
