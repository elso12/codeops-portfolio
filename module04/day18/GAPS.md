# Known Gaps & Trade-offs (`GAPS.md`)

1. **Manual Payment Verification (No Live Gateway Webhooks)** — `[scoped-out]`
   - **What is missing:** Automated webhook signature verification for Telebirr, CBE Birr, or bank transfer providers.
   - **Why:** External Ethiopian payment sandbox/merchant credentials are not available in local dev.
   - **What it affects:** Prepaid orders record a reference (`POST /orders/:id/payments`) and require staff approval (`POST /payments/:id/verify`) before moving to `CONFIRMED`.
   - **Plan:** Integrate signed provider webhook controllers in `PaymentsModule` when merchant keys are provisioned.

2. **Single-Vendor Scope (No Multi-Vendor Partitioning)** — `[scoped-out]`
   - **What is missing:** `vendor_id` ownership, per-vendor payouts, and vendor-scoped RBAC.
   - **Why:** Intentionally scoped as a single-vendor store for the Capstone MVP.
   - **What it affects:** All catalog, inventory, and reporting endpoints operate on one unified store catalog.
   - **Plan:** Deferred to a post-capstone multi-vendor phase.

3. **Access Token Revocation Window on Logout** — `[known-limitation]`
   - **What is missing:** Immediate server-side invalidation of already-issued 15-minute JWT access tokens on `POST /auth/logout`.
   - **Why:** Stateless JWT verification avoids a Redis lookup on every authenticated request.
   - **What it affects:** `logout` revokes the refresh token immediately, but an existing access token remains valid until its 15-minute `exp`.
   - **Plan:** Add a short-TTL Redis `jti` blocklist in `JwtStrategy.validate` if instant access-token revocation is required.

4. **Local SMTP Dev Transport (No Mailpit in Compose)** — `[known-limitation]`
   - **What is missing:** A bundled Mailhog/Mailpit container in `docker-compose.yml`.
   - **Why:** Keeps local Docker startup lightweight (`postgres`, `redis`, `minio`).
   - **What it affects:** `NotificationsProcessor` queues and attempts SMTP delivery (`localhost:1025`) and marks `notifications.status = FAILED` if no local SMTP sink is running.
   - **Plan:** Add Mailpit to `docker-compose.yml` or configure `SMTP_*` credentials in production.

5. **Image Delivery Endpoint (Storage Key Only)** — `[unfixed-audit-finding]`
   - **What is missing:** Signed pre-signed URL generation or public static asset serving route for uploaded `ProductImage` keys.
   - **Why:** Storage is abstracted behind `StorageProvider` (`local` / `minio`) with background thumbnail generation prioritized first.
   - **What it affects:** `POST /products/:id/images` returns `originalKey`, `thumb400Key`, and `thumb800Key` paths rather than a CDN URL.
   - **Plan:** Add `getSignedUrl(key)` to `StorageProvider` when connecting a frontend client.

6. **No Global Customer Broadcast for Product/Inventory Updates** — `[considered-and-refused]`
   - **What is missing:** Broadcasting `product.updated` WebSocket events to public/customer rooms.
   - **Why:** Refused to prevent leaking internal inventory/SKU edits globally to unauthenticated or arbitrary customer sockets.
   - **What it affects:** `ProductsGateway` emits `product.updated` strictly to the `staff:inventory` room; customers query `GET /products/:id` for live stock.
   - **Plan:** Permanent design decision; will not be changed.

7. **Collection Pagination & Action `POST` Status Codes** — `[known-limitation]`
   - **What is missing:** Cursor/page pagination on `orders`, `users`, `addresses`, and `movements`, and `@HttpCode(200)` on action `POST` routes (`cancel`, `verify`, `refund`, `restock`, `adjust`).
   - **Why:** Prioritized core transactional invariants and pagination on the public product catalog (`GET /api/v1/products`) for the MVP.
   - **What it affects:** Non-product list routes return flat arrays inside `{ data, meta }`, and action `POST` endpoints return `201 Created`.
   - **Plan:** Add a shared `PaginationQueryDto` and `@HttpCode(HttpStatus.OK)` post-MVP.

---

## What Would You Change?

If starting over, I would standardize every list endpoint on a shared cursor-pagination DTO and add `@HttpCode(200)` to action `POST` endpoints from day one so client ergonomics are completely uniform. I would also add a lightweight Mailpit container to `docker-compose.yml` and a Redis `jti` blocklist for `POST /auth/logout` so local email delivery and instant access-token revocation work out of the box. Finally, I would introduce per-device metadata on `RefreshToken` sessions so users can view and revoke individual devices rather than only rotating a single token family.
