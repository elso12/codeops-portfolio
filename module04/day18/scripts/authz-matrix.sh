#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3000/api/v1}"
PASS="Sheger@2026!"

login() {
  local email="$1"
  curl -s -X POST "$BASE_URL/auth/login" \
    -H "Content-Type: application/json" \
    -d "{\"email\":\"$email\",\"password\":\"$PASS\"}" | node -e "
      let d=''; process.stdin.on('data',c=>d+=c); process.stdin.on('end',()=>{
        const j = JSON.parse(d);
        if (!j.data || !j.data.accessToken) { process.exit(1); }
        console.log(j.data.accessToken);
      });
    "
}

TOK_NONE=""
TOK_CUSTOMER=$(login "abebe@sheger.et")
TOK_TIGIST=$(login "tigist@sheger.et")
TOK_INVENTORY=$(login "inventory@sheger.et")
TOK_ORDER_MGR=$(login "orders@sheger.et")
TOK_ADMIN=$(login "admin@sheger.et")

PROD_ID=$(curl -s "$BASE_URL/products" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data[0].id));")
ABEBE_ORDER_ID=$(curl -s -H "Authorization: Bearer $TOK_CUSTOMER" "$BASE_URL/orders" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data[0].id));")
TIGIST_ORDER_ID=$(curl -s -H "Authorization: Bearer $TOK_TIGIST" "$BASE_URL/orders" | node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>console.log(JSON.parse(d).data[0].id));")

PASS_COUNT=0
FAIL_COUNT=0

check() {
  local label="$1"
  local method="$2"
  local path="$3"
  local token="$4"
  local body="$5"
  local expected="$6"

  local auth_header=()
  if [ -n "$token" ]; then
    auth_header=(-H "Authorization: Bearer $token")
  fi

  local code
  if [ -n "$body" ]; then
    code=$(curl -s -o /dev/null -w "%{http_code}" -X "$method" "$BASE_URL$path" \
      "${auth_header[@]}" -H "Content-Type: application/json" -d "$body")
  else
    code=$(curl -s -o /dev/null -w "%{http_code}" -X "$method" "$BASE_URL$path" \
      "${auth_header[@]}")
  fi

  if [ "$code" = "$expected" ]; then
    printf "PASS  %-48s (%s == %s)\n" "$label" "$code" "$expected"
    PASS_COUNT=$((PASS_COUNT + 1))
  else
    printf "FAIL  %-48s (got %s, expected %s)\n" "$label" "$code" "$expected"
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
}

ROLES=("none" "customer" "inventory" "order_mgr" "admin")
TOKENS=("$TOK_NONE" "$TOK_CUSTOMER" "$TOK_INVENTORY" "$TOK_ORDER_MGR" "$TOK_ADMIN")

run_matrix_row() {
  local name="$1" method="$2" path="$3" body="$4"
  shift 4
  local expected=("$@")
  for i in 0 1 2 3 4; do
    check "$name [${ROLES[$i]}]" "$method" "$path" "${TOKENS[$i]}" "$body" "${expected[$i]}"
  done
}

run_matrix_row "GET /users"                  "GET"   "/users"                              ""                     401 403 403 403 200
run_matrix_row "GET /products/:id"           "GET"   "/products/$PROD_ID"                  ""                     200 200 200 200 200
run_matrix_row "PATCH /products/:id"         "PATCH" "/products/$PROD_ID"                  '{"isActive":true}'    401 403 200 403 200
run_matrix_row "POST /products/:id/gen-desc" "POST"  "/products/$PROD_ID/generate-description" ""                 401 403 201 403 201
run_matrix_row "GET /inventory/:productId"   "GET"   "/inventory/$PROD_ID"                 ""                     401 403 200 403 200
run_matrix_row "GET /orders/:ownId"          "GET"   "/orders/$ABEBE_ORDER_ID"             ""                     401 200 404 404 404
run_matrix_row "GET /orders/:strangerId"     "GET"   "/orders/$TIGIST_ORDER_ID"            ""                     401 404 404 404 404
run_matrix_row "GET /reports/low-stock"      "GET"   "/reports/low-stock"                  ""                     401 403 200 403 200
run_matrix_row "GET /reports/daily-revenue"  "GET"   "/reports/daily-revenue"              ""                     401 403 403 200 200

echo "------------------------------------------------------------"
echo "AuthZ Matrix Summary: $PASS_COUNT PASS, $FAIL_COUNT FAIL (Total: $((PASS_COUNT + FAIL_COUNT)))"
[ "$FAIL_COUNT" -eq 0 ]
