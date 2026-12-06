# Campus Fair API

NestJS REST API for managing campus fair events, sessions, posters, and role- and ownership-based authorization.

## Authorization Architecture

### Roles & Permissions

The API enforces three strict roles (`'ADMIN' | 'ORGANIZER' | 'STUDENT'`) attached to `req.user` by `JwtStrategy.validate()` as `{ id, role }`:

- **`ADMIN`**: Full access to view, create, update, publish, delete, and manage posters/sessions for all events (published and unpublished).
- **`ORGANIZER`**: Can create events (with `organizerId` always assigned from `req.user.id`), view all published events plus their own unpublished events, and manage only events (and their child sessions/posters) where `event.organizerId === req.user.id`.
- **`STUDENT`**: Read-only access to published events, their sessions, and their posters. Blocked from all write routes (`POST`, `PATCH`, `DELETE`) with `403 Forbidden`.

### Ownership Verification

- **Never trust body fields**: `CreateEventDto`, `UpdateEventDto`, and `UpdateSessionDto` exclude `id`, `organizerId`, and `eventId` (enforced by global `ValidationPipe({ whitelist: true, transform: true })`). `EventsService` also explicitly copies only allowed fields.
- **Events**: Ownership is checked by comparing `req.user.id` against `event.organizerId` via `EventPolicy.canManage(user, event)`.
- **Sessions**: Nested session routes (`/api/events/:id/sessions/:sessionId`) verify that the parent event exists, the session exists, `session.eventId === event.id` (preventing cross-event IDOR), and `EventPolicy.canManage(user, event)` passes.

### `404 Not Found` vs. `403 Forbidden`

- **`403 Forbidden`**: Returned by `RolesGuard` when a signed-in user's role is not permitted on the route (e.g., a `STUDENT` calling `PATCH /api/events/:id`).
- **`404 Not Found`**: Returned by `EventsService` when an `ORGANIZER` attempts to view an unpublished event they do not own, or modify/delete an event, session, or poster they do not own (or when an ID does not exist). Returning `404` instead of `403` prevents resource enumeration and existence disclosure.

### Where Each Authorization Check Lives

1. **`JwtAuthGuard`** (`src/auth/guards/jwt-auth.guard.ts`): Validates JWT bearer tokens and attaches `{ id, role }` to `req.user` (skips routes marked `@Public()`).
2. **`RolesGuard`** (`src/common/guards/roles.guard.ts`): Coarse route-level role gate reading `@Roles(...)` metadata via `Reflector`. Performs no database or ownership lookups.
3. **`EventPolicy`** (`src/events/policies/event.policy.ts`): Pure, stateless decision helper (`canManage(user, event)` and `canView(user, event)`) with zero HTTP or database dependencies.
4. **`EventsService`** (`src/events/events.service.ts`): Resource-level enforcement using `EventPolicy` for all event, session, and poster reads and writes.

### Extra Hardening Layers

- **Rate Limiting (`@nestjs/throttler`)**: Global `ThrottlerGuard` (`100` req / `60s`) with `trust proxy` enabled in `main.ts`; stricter overrides on `POST /api/auth/login` (`5` req / `60s`), `EventsController` write routes (`30` req / `60s`), `POST /api/events/:id/poster` (`10` req / `60s`), and `@SkipThrottle()` on `GET /api/health`.
- **Private Poster Uploads**: `POST /api/events/:id/poster` buffers files in memory (`5 MB` limit), validates MIME types (`image/jpeg`, `image/png`) and magic-byte signatures (`FF D8 FF` / `89 50 4E 47`), verifies `canManage` before writing to `./uploads` with a server-generated filename, and cleans up old posters on replace/delete. `GET /api/events/:id/poster` streams posters only if `canView` passes.
- **Admin-Edit Email Notifications**: `MailService` (`src/mail/mail.service.ts`) uses Nodemailer (with `jsonTransport` fallback when `SMTP_HOST` is unset) to notify the owning organizer when an `ADMIN` updates their event, escaping HTML in `eventTitle` and catching SMTP errors so mail outages never fail event updates.

## Running the Project

```bash
# Install dependencies
npm install

# Run unit tests
npm test

# Run end-to-end authorization tests
npm run test:e2e

# Build for production
npm run build

# Start the development server
npm run start:dev
```
