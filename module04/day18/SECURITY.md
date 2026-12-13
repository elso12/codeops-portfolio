# Security Audit & Attack Log (`SECURITY.md`)

## 2026-12-13 (Day 73 — Backend Capstone Build II)

### Scope & Controls Verified
- **Route-by-Route Authorisation (`scripts/authz-matrix.sh`):** 9 routes × 5 caller roles (`none`, `customer`, `inventory`, `order_mgr`, `admin`) = 45 checks.
- **Security Attack Suite (`scripts/attack.sh`):** 13 adversarial probes covering unauthenticated access, RBAC escalation, cross-customer IDOR (`404`-not-`403`), refresh token replay revocation, spoofed image magic-bytes, missing/mismatched `Idempotency-Key`, invalid state transitions, mass assignment (`forbidNonWhitelisted`), and 50-ID enumeration.

### Results & Findings
| Check / Attack | Expected | Result | Root Cause / Notes |
|---|---|---|---|
| `scripts/authz-matrix.sh` (45 checks) | 45/45 PASS | **PASS** | Verified global `JwtAuthGuard`, `RolesGuard`, and `customerId`-scoped `404` ownership checks. |
| Attack 01–03 (AuthN / RBAC) | `401` / `403` | **PASS** | Global guards block unauthenticated and non-privileged callers before controller handlers. |
| Attack 04–05, 11 (Cross-customer IDOR) | `404` | **PASS** | `OrdersService` and `CustomersService` scope queries by `customerId`, preventing IDOR existence leaks. |
| Attack 06 (Refresh token replay) | `401` | **PASS** | `AuthService.refresh` detects revoked token reuse and revokes the entire `familyId`. |
| Attack 07 (Spoofed JPEG upload) | `400` | **PASS** | `assertValidImageBuffer` rejects non-JPEG/PNG/WebP magic bytes even when MIME header is spoofed. |
| Attack 08–09 (Idempotency) | `400` / `422` | **PASS** | `IdempotencyService` rejects missing key (`400`) and mismatched payload hash (`422`). |
| Attack 10 (Cancel `DELIVERED` order) | `409` | **PASS** | `OrdersService.cancelMyOrder` enforces `PENDING`-only customer cancellation. |
| Attack 12 (Mass assignment on `PATCH /products/:id`) | `400` | **PASS** | `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`) rejects extra fields (`id`). |
| Attack 13 (50-ID product enumeration) | `404` (0 `500`s) | **PASS** | `ParseUUIDPipe` + `NotFoundException` return clean `404` envelopes with zero `500` errors. |
