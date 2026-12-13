#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000/api/v1}"
PASS="Sheger@2026!"

login_json() {
  local email="$1"
  curl -s -X POST "$BASE_URL/auth/login" \
    -H "Content-Type: application/json" \
    -d "{\"email\":\"$email\",\"password\":\"$PASS\"}"
}

TOK_ABEBE=$(login_json "abebe@sheger.et" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data.accessToken));")
TIGIST_LOGIN=$(login_json "tigist@sheger.et")
TOK_TIGIST=$(printf '%s' "$TIGIST_LOGIN" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data.accessToken));")
REF_TIGIST=$(printf '%s' "$TIGIST_LOGIN" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data.refreshToken));")
TOK_ADMIN=$(login_json "admin@sheger.et" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data.accessToken));")

PROD_ID=$(curl -s "$BASE_URL/products" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data[0].id));")
ABEBE_ADDR_ID=$(curl -s -H "Authorization: Bearer $TOK_ABEBE" "$BASE_URL/customers/me/addresses" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data[0].id));")
TIGIST_ADDR_ID=$(curl -s -H "Authorization: Bearer $TOK_TIGIST" "$BASE_URL/customers/me/addresses" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data[0].id));")
TIGIST_ORDER_ID=$(curl -s -H "Authorization: Bearer $TOK_TIGIST" "$BASE_URL/orders" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data[0].id));")
TIGIST_DELIVERED_ID=$(curl -s -H "Authorization: Bearer $TOK_TIGIST" "$BASE_URL/orders" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{const o=JSON.parse(d).data.find(x=>x.status==='DELIVERED'); console.log(o ? o.id : '');});")

PASS_COUNT=0
FAIL_COUNT=0

assert_code() {
  local name="$1" got="$2" expected="$3"
  if [ "$got" = "$expected" ]; then
    printf "PASS  %-56s (%s)\n" "$name" "$got"
    PASS_COUNT=$((PASS_COUNT + 1))
  else
    printf "FAIL  %-56s (got %s, expected %s)\n" "$name" "$got" "$expected"
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
}

# Attack 1: Unauthenticated access
c1=$(curl -s -o /dev/null -w "%{http_code}" "$BASE_URL/orders")
assert_code "Attack 01: Unauthenticated GET /orders" "$c1" "401"

# Attack 2: Privilege escalation GET /users
c2=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $TOK_ABEBE" "$BASE_URL/users")
assert_code "Attack 02: Customer GET /users" "$c2" "403"

# Attack 3: Privilege escalation restock
c3=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Authorization: Bearer $TOK_ABEBE" -H "Content-Type: application/json" -d '{"quantity":10,"reason":"hack"}' "$BASE_URL/inventory/$PROD_ID/restock")
assert_code "Attack 03: Customer POST /inventory/:id/restock" "$c3" "403"

# Attack 4: Cross-customer IDOR order read (404-not-403)
c4=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $TOK_ABEBE" "$BASE_URL/orders/$TIGIST_ORDER_ID")
assert_code "Attack 04: Cross-customer IDOR GET /orders/:id" "$c4" "404"

# Attack 5: Cross-customer IDOR address update (404-not-403)
c5=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH -H "Authorization: Bearer $TOK_ABEBE" -H "Content-Type: application/json" -d '{"label":"Hacked"}' "$BASE_URL/customers/me/addresses/$TIGIST_ADDR_ID")
assert_code "Attack 05: Cross-customer IDOR PATCH address" "$c5" "404"

# Attack 6: Refresh token reuse detection
curl -s -o /dev/null -X POST "$BASE_URL/auth/refresh" -H "Content-Type: application/json" -d "{\"refreshToken\":\"$REF_TIGIST\"}"
c6=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_URL/auth/refresh" -H "Content-Type: application/json" -d "{\"refreshToken\":\"$REF_TIGIST\"}")
assert_code "Attack 06: Refresh token replay revokes family" "$c6" "401"

# Attack 7: Malicious upload disguised as JPEG
TMP_BAD="./tmp_bad_upload_test.txt"
printf '#!/bin/sh\necho pwned\n' > "$TMP_BAD"
c7=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Authorization: Bearer $TOK_ADMIN" -F "file=@$TMP_BAD;type=image/jpeg" "$BASE_URL/products/$PROD_ID/images")
rm -f "$TMP_BAD"
assert_code "Attack 07: Spoofed JPEG magic-byte upload rejected" "$c7" "400"

# Attack 8: Missing Idempotency-Key on POST /orders
c8=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Authorization: Bearer $TOK_ABEBE" -H "Content-Type: application/json" -d "{\"addressId\":\"$ABEBE_ADDR_ID\",\"paymentMethod\":\"COD\"}" "$BASE_URL/orders")
assert_code "Attack 08: Checkout without Idempotency-Key" "$c8" "400"

# Attack 9: Idempotency-Key reuse with mismatched payload
curl -s -o /dev/null -X POST -H "Authorization: Bearer $TOK_ADMIN" -H "Content-Type: application/json" -d '{"quantity":5,"reason":"attack9"}' "$BASE_URL/inventory/$PROD_ID/restock"
curl -s -o /dev/null -X POST -H "Authorization: Bearer $TOK_ABEBE" -H "Content-Type: application/json" -d "{\"productId\":\"$PROD_ID\",\"quantity\":1}" "$BASE_URL/cart/items"
IDEM_KEY="atk9-$(date +%s)"
curl -s -o /dev/null -X POST -H "Authorization: Bearer $TOK_ABEBE" -H "Idempotency-Key: $IDEM_KEY" -H "Content-Type: application/json" -d "{\"addressId\":\"$ABEBE_ADDR_ID\",\"paymentMethod\":\"COD\"}" "$BASE_URL/orders"
c9=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Authorization: Bearer $TOK_ABEBE" -H "Idempotency-Key: $IDEM_KEY" -H "Content-Type: application/json" -d "{\"addressId\":\"$ABEBE_ADDR_ID\",\"paymentMethod\":\"TELEBIRR\"}" "$BASE_URL/orders")
assert_code "Attack 09: Idempotency key payload mismatch" "$c9" "422"

# Attack 10: Customer cancelling DELIVERED order
c10=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Authorization: Bearer $TOK_TIGIST" "$BASE_URL/orders/$TIGIST_DELIVERED_ID/cancel")
assert_code "Attack 10: Cancel DELIVERED order refused" "$c10" "409"

# Attack 11: Customer trying to cancel another customer's order (404)
c11=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Authorization: Bearer $TOK_ABEBE" "$BASE_URL/orders/$TIGIST_ORDER_ID/cancel")
assert_code "Attack 11: Cross-customer POST /orders/:id/cancel" "$c11" "404"

# Attack 12: Mass-assignment extra field on PATCH /products/:id
c12=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH -H "Authorization: Bearer $TOK_ADMIN" -H "Content-Type: application/json" -d '{"priceMinor":99000,"id":"00000000-0000-4000-8000-000000000001"}' "$BASE_URL/products/$PROD_ID")
assert_code "Attack 12: Mass-assignment extra field rejected" "$c12" "400"

# Attack 13: Enumerate 50 non-existent product IDs (no 500s)
ENUM_500=0
for n in $(seq -w 1 50); do
  code=$(curl -s -o /dev/null -w "%{http_code}" "$BASE_URL/products/00000000-0000-4000-8000-0000000000$n")
  if [ "$code" != "404" ]; then
    ENUM_500=$((ENUM_500 + 1))
  fi
done
assert_code "Attack 13: Enumerate 50 missing products (0 non-404)" "$ENUM_500" "0"

echo "------------------------------------------------------------"
echo "Security Attack Summary: $PASS_COUNT PASS, $FAIL_COUNT FAIL (Total: $((PASS_COUNT + FAIL_COUNT)))"
[ "$FAIL_COUNT" -eq 0 ]
