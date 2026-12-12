# Phase 2 Audit Report — Sheger E-commerce Backend

## 1. Six Phase 2 Corrections Audit

| # | Check | Status | Exact File & Line Evidence |
|---|---|---|---|
| 1 | **Inventory semantics** (`onHand` / `reserved` / computed `available`, `SELECT ... FOR UPDATE`, append-only `stock_movements`) | **PASS** | Computed `available: inv.onHand - inv.reserved` in `src/inventory/inventory.service.ts` (lines 44–51). Row lock `SELECT id, on_hand, reserved FROM inventory WHERE product_id = ... FOR UPDATE` in `src/inventory/inventory.service.ts` (lines 68–84). Deterministic `productId`-sorted `reserveStockTx`, `releaseStockTx`, and `fulfillStockTx` writing append-only `StockMovement` rows in `src/inventory/inventory.service.ts` (lines 206–320). |
| 2 | **Payment lifecycles** (idempotent payment recording, staff verification, immutable refund records) | **PASS** | Idempotent `recordPayment` via `IdempotencyService.execute` in `src/payments/payments.service.ts` (lines 27–106). Staff `verifyPayment` setting `COMPLETED`/`FAILED`, `verifiedByUserId`, and `verifiedAt` in `src/payments/payments.service.ts` (lines 108–163). `refundPayment` creating an immutable child record (`isRefund: true`, `parentPaymentId: parent.id`, `status: REFUNDED`) in `src/payments/payments.service.ts` (lines 165–230). |
| 3 | **Idempotency** (replay returns same result; key reuse with different body rejected) | **PASS** | Unique constraint `(key, userId, route)` (`P2002`): SHA-256 payload mismatch throws `UnprocessableEntityException` (`422`) in `src/common/services/idempotency.service.ts` (lines 72–76); in-flight throws `ConflictException` (`409`) (lines 77–81); completed replay returns cached `statusCode` and `responseBody` (lines 82–86). |
| 4 | **No `vendor_id` anywhere** (single-vendor MVP) | **PASS** | Case-insensitive regex search for `vendor_id\|vendorId` across all `.ts`, `.prisma`, and `.sql` files (excluding `node_modules` and `dist`) returned **0 matches**. |
| 5 | **Joint order-payment state machine** (no illegal transitions) | **PASS** | `ALLOWED_ORDER_TRANSITIONS` + joint `(orderStatus, paymentMethod, paymentStatus)` checks (prepaid requires `COMPLETED` before `CONFIRMED`/`DELIVERED`, COD completes at `DELIVERED`, `REFUNDED` requires `PaymentStatus.REFUNDED`) in `src/orders/order-state-machine.ts` (lines 19–92), enforced atomically inside `OrdersService.transitionOrder` in `src/orders/orders.service.ts` (lines 250–322). |
| 6 | **Database constraints** (`CHECK` constraints and partial unique indexes in migration) | **PASS** | `CHECK` constraints on `products`, `cart_items`, `orders`, `order_items`, `payments`, and `inventory` (`reserved <= on_hand`) in `prisma/migrations/0001_init/migration.sql` (lines 420–453); partial unique indexes `uq_addresses_one_default_per_customer` and `uq_product_images_one_primary_per_product` in `prisma/migrations/0001_init/migration.sql` (lines 455–462). |

---

## 2. Flagged Blueprint Deviations

### Deviation 1: Extra `AiModule` (14 modules vs 13 planned)
- **Evidence:** `src/ai/ai.module.ts` and `src/ai/ai.service.ts`, imported by `src/products/products.module.ts` and `src/app.module.ts`.
- **What changes if we keep it:**
  - Satisfies the Capstone brief's mandatory AI requirement (`POST /api/v1/products/:id/generate-description` and `GET /api/v1/products/:id/ai-summary` with `AbortController` timeout + deterministic fallback).
  - Adds 4 optional environment variables (`AI_API_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_TIMEOUT_MS`) and keeps `ProductsModule` depending on `AiModule` (still strictly acyclic). Architecture docs/diagrams referencing "13 modules" should be updated to **14 modules** (13 core + `AiModule`).

### Deviation 2: Unpaid-order expiry sweep (5-minute cron vs 30-minute TTL)
- **Evidence:** Order `expiresAt` is set to `UNPAID_ORDER_EXPIRY_MINUTES=30` at checkout (`.env.example` line 55; `src/orders/orders.service.ts` lines 68–127), while the BullMQ repeatable job runs every 5 minutes (`pattern: '*/5 * * * *'` in `src/orders/orders-expiry.processor.ts` lines 24–28).
- **What changes if we keep it:**
  - Prepaid unpaid orders still expire **30 minutes** after checkout (up to ~35 minutes worst-case before the next 5-minute sweep cancels them and releases reserved stock).
  - Keeping the 5-minute sweep interval reclaims expired stock reservations promptly without waiting 30 minutes between sweeps, at the cost of one indexed `orders` query (`orders_status_expires_at_idx`) every 5 minutes. To change the actual expiry window from 30 minutes to 5 minutes, only `UNPAID_ORDER_EXPIRY_MINUTES=5` in `.env` needs to change (no code change required).
