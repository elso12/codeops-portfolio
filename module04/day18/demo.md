# Sheger E-commerce API — 8-Step Live Demo Script (< 10 Minutes)

**Goal:** Walk through the Request Lifecycle, Swagger docs, RBAC & 404 isolation, atomic row-locked checkout + idempotency, BullMQ correlation logging, and AI timeout fallback.

---

### Step 1: Health & Request-ID Correlation
```bash
curl -i -H "x-request-id: demo-trace-001" http://localhost:3000/api/v1/health
```
- **Proves:** `RequestIdMiddleware` propagates `x-request-id` and `TransformInterceptor` wraps responses in `{ data, meta }`.
- **Say aloud:** *"Every request enters through RequestIdMiddleware, which tags the request and response with a correlation ID before any guard or controller runs."*

### Step 2: Swagger / OpenAPI Documentation
```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/api/docs
```
- **Proves:** Interactive OpenAPI 3 docs are live at `/api/docs` (and exported to `openapi.json`).
- **Say aloud:** *"Any client or reviewer can explore and test every endpoint, DTO example, and error code directly from Swagger at `/api/docs`."*

### Step 3: Authentication & Rotating Refresh Tokens
```bash
LOGIN=$(curl -s -X POST http://localhost:3000/api/v1/auth/login -H "Content-Type: application/json" -d '{"email":"abebe@sheger.et","password":"Sheger@2026!"}')
echo "$LOGIN"
```
- **Proves:** Argon2id password verification + 15m JWT access token + 7d rotating refresh token.
- **Say aloud:** *"Login verifies Argon2id hashes and issues a 15-minute access token paired with a SHA-256 hashed rotating refresh token with reuse detection."*

### Step 4: Public Catalog & AI Fallback Resilience
```bash
PROD_ID=$(curl -s http://localhost:3000/api/v1/products | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data[0].id));")
curl -s "http://localhost:3000/api/v1/products/$PROD_ID/ai-summary"
```
- **Proves:** `AiService` uses `AbortController` (`5000ms` timeout) and falls back deterministically when unconfigured or slow.
- **Say aloud:** *"If the external LLM is slow, down, or unconfigured, `AiService` aborts via `AbortController` and returns a clean fallback summary so catalog endpoints never hang."*

### Step 5: RBAC Enforcement (`403`) & Mass-Assignment Rejection (`400`)
```bash
TOK=$(printf '%s' "$LOGIN" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data.accessToken));")
curl -i -X PATCH http://localhost:3000/api/v1/products/$PROD_ID -H "Authorization: Bearer $TOK" -H "Content-Type: application/json" -d '{"priceMinor":1}'
```
- **Proves:** `RolesGuard` blocks a `CUSTOMER` from staff routes with `403`, and `ValidationPipe` (`forbidNonWhitelisted`) blocks unknown fields with `400`.
- **Say aloud:** *"Global `JwtAuthGuard`, `RolesGuard`, and strict `ValidationPipe` reject unauthorized roles and extra payload fields before controller logic executes."*

### Step 6: Cross-Customer IDOR Isolation (`404`-not-`403`)
```bash
TIGIST_TOK=$(curl -s -X POST http://localhost:3000/api/v1/auth/login -H "Content-Type: application/json" -d '{"email":"tigist@sheger.et","password":"Sheger@2026!"}' | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data.accessToken));")
TIGIST_ORDER=$(curl -s -H "Authorization: Bearer $TIGIST_TOK" http://localhost:3000/api/v1/orders | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data[0].id));")
curl -i -H "Authorization: Bearer $TOK" "http://localhost:3000/api/v1/orders/$TIGIST_ORDER"
```
- **Proves:** Customer A requesting Customer B's order UUID receives `404 Not Found` instead of `403`, preventing IDOR enumeration.
- **Say aloud:** *"Cross-customer reads are scoped by `customerId` and return `404` rather than `403` so attackers cannot probe whether an order UUID exists."*

### Step 7: Idempotent Checkout & Event Correlation Trace
```bash
ADDR_ID=$(curl -s -H "Authorization: Bearer $TOK" http://localhost:3000/api/v1/customers/me/addresses | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data[0].id));")
curl -s -X POST http://localhost:3000/api/v1/cart/items -H "Authorization: Bearer $TOK" -H "Content-Type: application/json" -d "{\"productId\":\"$PROD_ID\",\"quantity\":1}"
curl -s -X POST http://localhost:3000/api/v1/orders -H "Authorization: Bearer $TOK" -H "x-request-id: demo-order-trace-1" -H "Idempotency-Key: demo-idem-1" -H "Content-Type: application/json" -d "{\"addressId\":\"$ADDR_ID\",\"paymentMethod\":\"COD\"}"
```
- **Proves:** Row-locked checkout (`SELECT ... FOR UPDATE`), `Idempotency-Key` protection, and `demo-order-trace-1` tracing from HTTP → `order.status.changed` event → BullMQ `email-notifications` worker.
- **Say aloud:** *"Checkout locks inventory rows with `SELECT FOR UPDATE`, stores an idempotency record, and emits `order.status.changed` with `demo-order-trace-1` carried straight into the BullMQ worker logs."*

### Step 8: Automated Verification Suite
```bash
bash ./scripts/authz-matrix.sh
bash ./scripts/attack.sh
```
- **Proves:** All 45 authorization matrix checks and all 13 security attack probes pass with `0 FAIL`.
- **Say aloud:** *"Our automated authorization matrix and 13-attack security suite verify every role, ownership boundary, and invariant end-to-end."*

---

### Fallback Plan (If a Live Service Fails During Demo)
- **If Postgres/Redis is down:** Run unit tests (`npm test`) and offline E2E HTTP lifecycle tests (`npm run test:e2e`), which pass without external containers.
- **If SMTP (`localhost:1025`) is not running:** Show the `[demo-order-trace-1] Queued email-notifications job` and `NotificationsProcessor` logs, explaining `GAPS.md` #4.
- **If live LLM is unreachable:** Step 4 automatically demonstrates the `AbortController` fallback response (`source: "fallback"`).
