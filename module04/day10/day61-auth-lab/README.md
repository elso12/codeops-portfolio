# Day 61 — JWT Authentication (`day61-auth-lab`)

NestJS authentication service implementing Argon2id password hashing, dual-token JWT authentication (`accessToken` + rotated `refreshToken`), global `APP_GUARD` protection with `@Public()` opt-out, and Swagger Bearer documentation.

## Environment & Secret Configuration

1. Copy `.env.example` to `.env` (never commit `.env` to Git):
   ```bash
   cp .env.example .env
   ```
2. Generate two distinct 48-byte base64 secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`:
   ```bash
   node -e "const c = require('crypto'); console.log('JWT_ACCESS_SECRET=' + c.randomBytes(48).toString('base64')); console.log('JWT_REFRESH_SECRET=' + c.randomBytes(48).toString('base64'));"
   ```
3. Configure `.env`:
   ```env
   PORT=3000
   JWT_ACCESS_SECRET=<generated-access-secret>
   JWT_REFRESH_SECRET=<generated-refresh-secret>
   ```

## Token Flow

1. **Register (`POST /api/auth/register`, `@Public()`)**: Validates `email` and `password` (8–64 chars) via global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`), rejects duplicate emails (`409`), hashes the password with Argon2id, assigns default role `['customer']`, and returns `{ id, email, roles }`.
2. **Login (`POST /api/auth/login`, `@Public()`)**: Verifies credentials with `argon2.verify` (returning a generic `401 Invalid credentials` for both unknown email and wrong password) and issues:
   - **`accessToken`**: Short-lived (`15m`), signed with `JWT_ACCESS_SECRET` (`HS256`), containing `{ sub, email, roles }`.
   - **`refreshToken`**: Longer-lived (`7d`), signed with `JWT_REFRESH_SECRET` (`HS256`), containing `{ sub, jti }`. Only its Argon2 hash (`refreshHash`) is stored on the user record.
3. **Protected Routes (`GET /api/auth/me`, `POST /api/auth/logout`)**: Protected by default via global `APP_GUARD` (`JwtAuthGuard`). `JwtStrategy` extracts the Bearer token, verifies signature and `exp`, and attaches `{ id, email, roles }` to `req.user`.
4. **Refresh Rotation (`POST /api/auth/refresh`, `@Public()`)**: Verifies the presented refresh token against `JWT_REFRESH_SECRET` and the stored `refreshHash`, then issues a new token pair and replaces `refreshHash`. Reusing an old refresh token returns `401 Invalid refresh token`.
5. **Logout (`POST /api/auth/logout`)**: Clears `refreshHash` (`null`) for `req.user.id` and returns `{ message: 'Logged out' }`.

### Logout Limitation

Clearing `refreshHash` immediately blocks all future `POST /api/auth/refresh` calls (`401`). However, because access tokens are **stateless** (validated by signature and `exp` without a database lookup), an already-issued access token remains valid on protected routes such as `GET /api/auth/me` until its `exp` timestamp expires. Immediate access-token revocation would require additional server state (such as a Redis denylist or a per-user `tokenVersion`).

## Running & Testing

```bash
# Install dependencies
npm install

# Build & run
npm run build
npm run start:dev

# Swagger UI
# http://localhost:3000/api/docs

# Automated tests
npm test
npm run test:e2e
```

Manual HTTP test requests are also available in `auth.http`, and lab write-up/experiment evidence is in `HOMEWORK.md`.
