#!/usr/bin/env bash
set -euo pipefail

echo "=== 1. ESLint ==="
npm run lint

echo "=== 2. Build ==="
npm run build

echo "=== 3. Export OpenAPI (openapi.json) ==="
npm run docs:export
node -e "const fs=require('fs'); const spec=JSON.parse(fs.readFileSync('openapi.json','utf8')); console.log('OpenAPI paths:', Object.keys(spec.paths).length);"

echo "=== 4. Unit Tests ==="
npm test

echo "=== 5. DB-Backed E2E Tests ==="
RUN_DB_E2E=true npm run test:api

echo "=== 6. Live Server Checks (/api/docs, authz-matrix, attack, log correlation & redaction) ==="
LOG_FILE=$(mktemp)
SERVER_PID=""
cleanup() {
  if [ -n "$SERVER_PID" ]; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
  rm -f "$LOG_FILE"
}
trap cleanup EXIT

THROTTLE_LIMIT=500 node dist/main.js > "$LOG_FILE" 2>&1 &
SERVER_PID=$!

READY=0
for _ in $(seq 1 30); do
  if curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/api/v1/health | grep -q "^200$"; then
    READY=1
    break
  fi
  sleep 0.5
done
[ "$READY" -eq 1 ] || { echo "Server failed to start"; cat "$LOG_FILE"; exit 1; }

DOCS_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/api/docs)
echo "GET /api/docs -> $DOCS_CODE"
[ "$DOCS_CODE" = "200" ]

./scripts/authz-matrix.sh
./scripts/attack.sh

# Correlation trace test with explicit x-request-id
TRACE_ID="final-trace-$(date +%s)"
TOK=$(curl -s -X POST http://localhost:3000/api/v1/auth/login -H "Content-Type: application/json" -d '{"email":"abebe@sheger.et","password":"Sheger@2026!"}' | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data.accessToken));")
ADDR_ID=$(curl -s -H "Authorization: Bearer $TOK" http://localhost:3000/api/v1/customers/me/addresses | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data[0].id));")
PROD_ID=$(curl -s http://localhost:3000/api/v1/products | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data[0].id));")
curl -s -o /dev/null -X POST http://localhost:3000/api/v1/cart/items -H "Authorization: Bearer $TOK" -H "Content-Type: application/json" -d "{\"productId\":\"$PROD_ID\",\"quantity\":1}"
curl -s -o /dev/null -X POST http://localhost:3000/api/v1/orders -H "Authorization: Bearer $TOK" -H "x-request-id: $TRACE_ID" -H "Idempotency-Key: $TRACE_ID" -H "Content-Type: application/json" -d "{\"addressId\":\"$ADDR_ID\",\"paymentMethod\":\"COD\"}"
sleep 1

echo "=== Correlation Trace for $TRACE_ID ==="
grep "$TRACE_ID" "$LOG_FILE"

echo "=== Log Redaction Check (0 leaks of eyJ / @ / +251) ==="
if grep -E 'eyJ|@|\+251' "$LOG_FILE" > /dev/null; then
  echo "FAIL: Sensitive PII/token string found in logs!"
  grep -E 'eyJ|@|\+251' "$LOG_FILE"
  exit 1
fi
echo "PASS: Zero leaked JWTs (eyJ), emails (@), or phones (+251) in logs."

echo "=== ALL FINAL CHECKS PASSED ==="
