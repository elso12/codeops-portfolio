# Day 70 Integration-Debt & Architecture Audit (`AUDIT.md`)

**Branch:** `day-70`  
**Scope:** All TypeScript source files under `src/` (excluding `*.spec.ts`).

---

## 1. Twelve Integration-Debt Greps (Before vs. After)

| # | Pattern / Check | Before | After | Note on Non-Zero Counts |
|---|---|---|---|---|
| 1 | `process.env` (outside config) | **2** | **0** | Fixed: moved `SKIP_DB_CONNECT` (`prisma.service.ts`) and `SKIP_QUEUE_SCHEDULES` (`orders-expiry.processor.ts`) into `env.validation.ts` and injected `ConfigService`. |
| 2 | `localhost` | **6** | **6** | 4 Joi schema dev defaults (`env.validation.ts`), 1 fallback host (`notifications.processor.ts`), 1 Swagger startup log URL (`main.ts`). Zero hardcoded production endpoints. |
| 3 | `TODO\|FIXME\|XXX` | **0** | **0** | Clean. |
| 4 | `console.log` | **0** | **0** | Clean; NestJS `Logger` used throughout. |
| 5 | `ApiKeyGuard` | **0** | **0** | Clean; global `JwtAuthGuard` + `RolesGuard` used. |
| 6 | `ForbiddenException\|NotFoundException` | **38** | **38** | 2 `ForbiddenException` references (import + throw in `roles.guard.ts` for RBAC); 36 `NotFoundException` imports/throws across services enforcing `404`-not-`403` cross-customer isolation and missing-entity checks. |
| 7 | `HttpException` | **3** | **3** | All 3 occurrences are inside `src/common/filters/all-exceptions.filter.ts` (import + 2 `instanceof HttpException` checks). Zero occurrences outside filters. |
| 8 | `santim\|/ 100\|toFixed(2)` | **7** | **7** | Removed `(totalMinor / 100).toFixed(2)` float division in `orders.service.ts` (replaced with integer `Math.floor(totalMinor / 100)` + `% 100`). Remaining 7 hits are integer `Math.floor(x / 100)` / `% 100` formatting in `ai.service.ts` and Swagger/DTO descriptions (`santim`). |
| 9 | `forwardRef` | **0** | **0** | Clean; strictly acyclic module graph. |
| 10 | `any` type (`: any` / `as any`) | **0** | **0** | Enforced by `@typescript-eslint/no-explicit-any: "error"`. |
| 11 | `parseFloat` | **0** | **0** | Clean; all monetary values are integer `_minor` santim. |
| 12 | `$queryRaw\|$executeRaw` | **2** | **2** | Both are parameterized Tagged Template SQL queries: `SELECT ... FOR UPDATE` row lock in `inventory.service.ts` and `DATE_TRUNC` daily revenue aggregation in `reports.service.ts`. |

---

## 2. Module Dependency Graph (`madge`)

- **Command:** `npx madge --circular --extensions ts --ts-config ./tsconfig.json src/`
- **Result:** `Processed 58 files (1.7s) — ✔ No circular dependency found!`
- **Dependency Direction:** Strictly one-way DAG:
  `AppConfigModule` → `CommonModule` → `UsersModule` → `AuthModule` → `CustomersModule` → (`UploadsModule`, `AiModule`, `ProductsModule`, `InventoryModule`, `NotificationsModule`) → (`CartModule`, `PaymentsModule`) → `OrdersModule` → `ReportsModule`.

---

## 3. Consistency Checks

- **Error Codes (`404` vs `403`):** Customer-owned resources (`customers/me/addresses/:id`, `orders/:id`, `orders/:id/cancel`, `orders/:id/payments`) scope queries by `customerId` and throw `404 Not Found` on cross-customer IDs; RBAC role mismatches throw `403 Forbidden` via `RolesGuard`.
- **Money Units:** All DB columns, DTOs, and responses use integer **santim** (`_minor`), backed by PostgreSQL `CHECK` constraints (`>= 0`, `total_minor = subtotal_minor + shipping_fee_minor`).
- **Response Shapes:** Every success response is wrapped in `{ data, meta: { requestId, timestamp, ... } }` by `TransformInterceptor`; every error is formatted as `{ statusCode, message, error, requestId, timestamp }` by `AllExceptionsFilter`.
- **Global Pipeline (`src/app.module.ts`):** `RequestIdMiddleware` → `APP_GUARD` (`ThrottlerGuard`, `JwtAuthGuard`, `RolesGuard`) → `APP_INTERCEPTOR` (`LoggingInterceptor`, `TransformInterceptor`) → `APP_PIPE` (`ValidationPipe`) → `APP_FILTER` (`AllExceptionsFilter`). No feature logic lives in `app.module.ts`.
