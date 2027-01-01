# Authorization

This document describes how `ruleslawyer-backend` authenticates requests and
decides whether a given user may perform a given action.

## Overview

Authorization happens in two layers:

1. **Authentication** — a global JWT strategy validates an Auth0-issued bearer
   token and resolves it to a `User` record from the database.
2. **Authorization** — per-route NestJS guards check that the resolved user has
   the right relationship to the resource being acted on (ownership, an
   organization role, or a convention role).

Every protected route lists `JwtAuthGuard` first, followed by one or more
authorization guards. Guards run in declaration order and **all** must return
`true` for the request to proceed.

```ts
@UseGuards(JwtAuthGuard, ConventionWriteGuard)
@Put(':id')
async updateConvention(...) { ... }
```

## Authentication

### JWT validation

`JwtStrategy` ([src/modules/authz/jwt.strategy.ts](src/modules/authz/jwt.strategy.ts))
extends Passport's `passport-jwt` strategy, registered under the name `gwJwt`.
It:

- Extracts a bearer token from the `Authorization` header.
- Validates the signature against Auth0's JWKS endpoint
  (`${AUTH0_ISSUER_URL}.well-known/jwks.json`), using `RS256`.
- Verifies the `audience` (`AUTH0_AUDIENCE`) and `issuer` (`AUTH0_ISSUER_URL`).

The relevant configuration comes from environment variables: `AUTH0_ISSUER_URL`
and `AUTH0_AUDIENCE`.

### Token → User resolution

A user's account is identified by the token's `sub`, the Auth0 user id, which
is stored as `User.auth0Sub`. In `validate()`, a token missing `sub` or
`user_email` is rejected with `UnauthorizedException`. Otherwise the strategy:

1. Looks up the `User` by `auth0Sub`. If one is found, that's the account,
   whatever email it has on file.
2. If none is found, this is the sub's first sign-in, and the strategy looks up
   the `User` by `user_email`:
   - **Unbound** (`auth0Sub` is null): the account was created by email before
     anyone signed in as it, for example an org or convention admin adding a
     user, or it predates sub binding. The sign-in **claims** it: the sub is
     bound with `UserService.bindAuth0Sub`, which only sets it while it is
     still null.
   - **Bound to a different sub**: rejected with `UnauthorizedException`. An
     email match never hands over an account another Auth0 identity already
     signs in as, so an address that changes hands doesn't bring the account
     along. The same person signing in through a second connection (Google
     and password, say) gets a different sub and is refused too, unless the
     two are linked in Auth0.
   - **No account**: it **creates one** using `user_email` / `user_name` and
     the sub. This means any successfully authenticated Auth0 identity is
     auto-provisioned a local account on first request.

   A first page load sends several requests at once. Only one of them can bind
   or create the account; the others find it by sub on a second lookup.
3. **Bootstrap super admin:** if the users table was empty immediately before
   this user was created (i.e. they are the very first user in the system), they
   are promoted to `superAdmin`. Emptiness is determined by counting existing
   users (`UserService.getUserCount`).

> **Caveat — an emptied users table is a self-promoting state.** Because the rule
> fires whenever the table is empty (not only on genuine first install), if every
> user is ever deleted, the *next* identity to sign in is auto-promoted to
> `superAdmin`. This is intended "first boot" behavior, but it means wiping all
> users effectively hands super admin to whoever authenticates next. A stricter,
> config-driven alternative — promoting only emails named in a
> `SUPER_ADMIN_EMAILS` environment variable — was considered and deliberately
> deferred; the count-based rule is the current behavior.

The strategy then saves `user_name`, `user_email` and `user_username` to the
account's `name`, `email` and `username` where they differ, so Auth0 is the
source for all three. Missing or empty claims change nothing. An email or
username another account already holds is skipped with a warning; the other
fields are still saved and the sign-in continues. Machine-to-machine tokens
don't sync.

The resolved DB user is attached to the token payload as `payload.user`, and the
whole payload becomes `request.user`. So inside guards the DB user is reached
via `request.user.user` (note the double `.user`).

### `JwtAuthGuard`

[src/guards/auth/auth.guard.ts](src/guards/auth/auth.guard.ts) wraps the `gwJwt`
strategy. It short-circuits `OPTIONS` requests (CORS preflight) to `true`;
everything else must carry a valid token.

### 401 vs 403

The two failure modes map to distinct status codes, and which guard rejected the
request decides which one the client sees:

- **401 Unauthorized — authentication failed.** Raised by `JwtAuthGuard` /
  `JwtStrategy`, i.e. the request never established *who* the caller is. Causes:
  a missing or malformed `Authorization` header, a bad signature, the wrong
  `audience`/`issuer`, an expired token, a token whose payload has no `sub` or
  no `user_email`, or an email whose account is bound to a different `sub`. Under the hood Passport's `AuthGuard` throws
  `UnauthorizedException`. Because `JwtAuthGuard` is listed first on every
  protected route, an unauthenticated request fails here and never reaches the
  authorization guards.
- **403 Forbidden — authenticated but not allowed.** Raised by the authorization
  guards (everything after `JwtAuthGuard`). The caller's identity is known, but
  they lack the required ownership or role for the resource. NestJS converts a
  guard whose `canActivate` returns `false` into a `ForbiddenException`, so every
  "→ `false`" path in the guards below surfaces as a 403.

One precondition guard is an exception to the "reject ⇒ 403" rule: `UploadGuard`
throws `BadRequestException` (**400**) when the body isn't `multipart/form-data`.
`OrganizationBggGuard` also rejects with a **403**, but throws an explicit
`ForbiddenException('BGG support is not enabled for this organization.')` so a
disabled-feature rejection is distinguishable from a missing-role one (rather than
a bare `Forbidden`); a missing/unknown org id still returns plain `false`.

### `@User()` decorator

[src/modules/authz/user.decorator.ts](src/modules/authz/user.decorator.ts) is a
param decorator that pulls the DB user out of the request
(`request.user?.user`) so controllers can inject it directly:

```ts
async getConventions(@User() user: any) { ... }
```

## The permission model

Roles are stored in the database (see [prisma/schema.prisma](prisma/schema.prisma)),
not in the token. There are three sources of authority:

### 1. Super admin

`User.superAdmin` is a global boolean. **Every** authorization guard returns
`true` immediately if the user is a super admin — it bypasses all
resource-level checks.

### 2. Organization roles — `UserOrganizationPermissions`

Joins a `User` to an `Organization` (unique per `userId`/`organizationId`) with
three boolean flags:

| Flag        | Meaning |
|-------------|---------|
| `admin`     | Full control of the organization and everything under it. |
| `librarian` | Operational role (read convention data, handle check-outs and checkin-ins of library games, and allows using the prize entries). |
| `geekGuide` | Marks a geek guide (volunteer). Grants no access; it only decides who is entered in door prize draws limited to geek guides. |
| `readOnly`  | Read access to the organization, its conventions and its collections. |

Separately, `Organization.ownerId` points to the owning `User`. The owner is
treated as equivalent to an org admin throughout the guards.

### 3. Convention roles — `UserConventionPermissions`

Joins a `User` to a `Convention` (unique per `userId`/`conventionId`) with three
boolean flags:

| Flag        | Meaning |
|-------------|---------|
| `admin`     | Full control of the convention. |
| `librarian` | Operational role within the convention. Same as the Organization role of the same name, but for a specific convention. |
| `geekGuide` | Marks a geek guide at the convention. Same as the Organization flag of the same name; grants no access. |
| `attendee`  | Limited access (read, prize entry). |

`createConvention`
([src/services/convention/convention.service.ts](src/services/convention/convention.service.ts))
does **not** seed any `UserConventionPermissions` rows. A newly created
convention has no explicit convention members; access is governed by the
caller's organization role, since the convention guards fall back to org
ownership / org `admin` / org `librarian` when no convention-level permission
exists (see [ConventionReadGuard / ConventionWriteGuard](#convention-guards)).
Convention-level permissions are granted explicitly afterward through the
permission-management endpoints.

## Guards

All resource guards follow the same skeleton: reject if no user → allow if super
admin → load the resource → allow if owner / has a qualifying role → otherwise
reject. They resolve the resource id from route params (commonly `id`, with
fallbacks like `conId`, `orgId`, `colId`, `copyId`, or the request body).

### Global / identity guards

| Guard | File | Allows when |
|-------|------|-------------|
| `JwtAuthGuard` | [auth/auth.guard.ts](src/guards/auth/auth.guard.ts) | Valid JWT (or `OPTIONS` preflight). |
| `SuperAdminGuard` | [superAdmin/superAdmin.guard.ts](src/guards/superAdmin/superAdmin.guard.ts) | `user.superAdmin` is true. Used to gate global operations (e.g. creating a convention). |
| `UserGuard` | [user/user.guard.ts](src/guards/user/user.guard.ts) | The route's `:id` matches the caller's own email or id, or is `me`, **or** caller is super admin. For `me`, the guard rewrites `:id` to the caller's numeric id before the handler runs ([self-user-param.ts](src/guards/user/self-user-param.ts)). |
| `UserSelfGuard` | [user/user-self.guard.ts](src/guards/user/user-self.guard.ts) | Same as `UserGuard` but **without** the super-admin bypass — strictly self. |

### Organization guards

| Guard | File | Allows when (after super-admin bypass) |
|-------|------|----------------------------------------|
| `OrganizationReadGuard` | [organization/organization-read.guard.ts](src/guards/organization/organization-read.guard.ts) | Caller is org owner, or has org `admin`, `librarian`, or `readOnly`. |
| `OrganizationWriteGuard` | [organization/organization-write.guard.ts](src/guards/organization/organization-write.guard.ts) | Caller is org owner, or has org `admin`. **Does not** accept `librarian` — the code only checks `admin`, so this guard is currently identical to `OrganizationAdminGuard`. |
| `OrganizationAdminGuard` | [organization/organization-admin.guard.ts](src/guards/organization/organization-admin.guard.ts) | Caller is org owner, or has org `admin`. Used for org-management actions (creating conventions, convention types, collections, copies, importing/deleting collections) and for certifying Play and Win and door prize draws (`/api/draw`), where it resolves the org from the convention in `params.conId`; convention admins can't certify. |

All three resolve the org id from `params.id` → `params.orgId` → `body.organizationId`.

### Convention guards

| Guard | File | Allows when (after super-admin bypass) |
|-------|------|----------------------------------------|
| `ConventionReadGuard` | [convention/convention-read.guard.ts](src/guards/convention/convention-read.guard.ts) | Convention role `admin`/`librarian`/`attendee`/`kiosk`, **or** org owner, **or** org `admin`/`librarian`/`kiosk`/`readOnly`. |
| `ConventionWriteGuard` | [convention/convention-write.guard.ts](src/guards/convention/convention-write.guard.ts) | Convention role `admin`, **or** org owner, **or** org `admin`. The org fallback only checks `admin` (not `librarian`), so this guard is currently identical to `ConventionAdminGuard`. |
| `ConventionAdminGuard` | [convention/convention-admin.guard.ts](src/guards/convention/convention-admin.guard.ts) | Convention role `admin`, **or** org owner, **or** org `admin`. Used for convention-management actions (update, attendee import/create, prize eligibility, badge-file export) and for running, redrawing and viewing Play and Win and door prize draws (`/api/draw`). |
| `ConventionKioskGuard` | [convention/convention-kiosk.guard.ts](src/guards/convention/convention-kiosk.guard.ts) | Convention role `kiosk`/`admin`, **or** org owner, **or** org `kiosk`/`admin`. Used for attendees checking themselves in at a kiosk (`POST /con/:id/checkIn`), and for every `/api/playAndWin` route, where they enter plays by badge number. |

All four resolve the convention id from `params.id` → `params.conId`.

### Collection guards

| Guard | File | Allows when (after super-admin bypass) |
|-------|------|----------------------------------------|
| `CollectionReadGuard` | [collection/collection-read.guard.ts](src/guards/collection/collection-read.guard.ts) | Collection is `public`; or it's attached to a convention the caller can see; or org owner / org `admin`/`librarian`/`readOnly`. Resolves the collection from `colId`, then `collId`, then `id`. On routes with an `:orgId`, rejects a collection that belongs to another organization. |
| `CollectionWriteGuard` | [collection/collection-write.guard.ts](src/guards/collection/collection-write.guard.ts) | Org owner or org `admin`. **Rejects if the collection is `archived`** (this check runs before the super-admin bypass, so archived collections are read-only for everyone). Resolves the collection from `colId`, then `collId`, then `id`. On routes with an `:orgId`, rejects a collection that belongs to another organization; this also runs before the super-admin bypass. |

### Resource guards (org-admin scoped)

These load a child resource, walk up to its organization, and allow the org
owner or org `admin`.

| Guard | File | Resource |
|-------|------|----------|
| `GameGuard` | [game/game.guard.ts](src/guards/game/game.guard.ts) | A `Game` (`params.id`/`params.gameId`). |
| `CopyGuard` | [copy/copy.guard.ts](src/guards/copy/copy.guard.ts) | A `Copy`, looked up by `params.id`/`params.copyId` or by `orgId` + `oldBarcodeLabel`. Rejects if the copy's collection is `archived`. |

### Attendee guard

`AttendeeGuard` ([attendee/attendee.guard.ts](src/guards/attendee/attendee.guard.ts))
loads an `Attendee` by `params.id`, then walks attendee → convention → org. It is
used for the attendee read endpoint; `AttendeeWriteGuard` does the same for the
update endpoint, for admins only
([src/controllers/attendee/attendee.controller.ts](src/controllers/attendee/attendee.controller.ts)).

| Guard | File | Allows when |
|-------|------|-------------|
| `AttendeeGuard` | [attendee/attendee.guard.ts](src/guards/attendee/attendee.guard.ts) | The attendee record exists **and** the caller is: super admin; **or** the attendee themselves (`attendee.userId === user.id`); **or** convention `admin`; **or** org owner; **or** org `admin`. Not librarians or kiosks. Used for `GET /attendee/:id`, which leaves out the badge's `registrationCode`. |
| `AttendeeWriteGuard` | [attendee/attendee-write.guard.ts](src/guards/attendee/attendee-write.guard.ts) | The attendee record exists **and** the caller is: super admin; **or** convention `admin`; **or** org owner; **or** org `admin`. Not librarians, nor the attendee themselves. Used for `PUT /attendee/:id`, including checking an attendee in. |

Note: the attendee is loaded **before** the super-admin check, so a request for a
non-existent attendee id is rejected (`false`) even for a super admin.

### Convention-operations guards (librarian scoped)

Used for floor operations during a convention. Except for `LibrarianGuard`,
whose routes carry no org, they verify the convention belongs to the org in the
route. They then check convention/org roles.

| Guard | File | Allows when (after super-admin bypass) |
|-------|------|----------------------------------------|
| `CheckOutGuard` | [check-out/check-out.guard.ts](src/guards/check-out/check-out.guard.ts) | Convention `admin`/`librarian`, or org owner, or org `admin`/`librarian`. Requires `orgId`/`id` + `conId`, and verifies the convention belongs to that org. |
| `LibrarianGuard` | [librarian/librarian.guard.ts](src/guards/librarian/librarian.guard.ts) | Same people as `CheckOutGuard`: convention `admin`/`librarian`, or org owner, or org `admin`/`librarian`. Takes only `conId` and resolves the org from the convention. Used for every `/api/librarian` route. |
| `PrizeEntryGuard` | [prize-entry/prize-entry.guard.ts](src/guards/prize-entry/prize-entry.guard.ts) | Convention `admin`/`librarian`/`attendee`, or org owner, or org `admin`/`librarian`. |

### Permission-management guards

These gate the endpoints that create/update/delete the permission rows
themselves.

| Guard | File | Allows when (after super-admin bypass) |
|-------|------|----------------------------------------|
| `OrganizationPermissionsGuard` | [permissions/organization-permissions.guard.ts](src/guards/permissions/organization-permissions.guard.ts) | Loads the target `UserOrganizationPermissions` row by `params.id`, walks to its org, allows org owner or org `admin`. |
| `ConventionPermissionsGuard` | [permissions/convention-permissions.guard.ts](src/guards/permissions/convention-permissions.guard.ts) | Loads the target `UserConventionPermissions` row, walks convention → org, allows org owner or org `admin`. |
| `ConventionCreatePermissionsGuard` | [permissions/convention-create-permissions.guard.ts](src/guards/permissions/convention-create-permissions.guard.ts) | For creating a convention permission: resolves `body.conventionId` → org, allows org owner or org `admin`. |
| `OrganizationPermissionsSelfUpdateGuard` | [permissions/organization-permissions-self-update.guard.ts](src/guards/permissions/organization-permissions-self-update.guard.ts) | Allows only when the target permission's `userId` is **not** the caller — prevents editing/deleting your own org permission. |
| `ConventionPermissionsSelfUpdateGuard` | [permissions/convention-permissions-self-update.guard.ts](src/guards/permissions/convention-permissions-self-update.guard.ts) | Same self-protection for convention permissions. |

Because guards are AND-ed together, a permission update route like

```ts
@UseGuards(JwtAuthGuard, OrganizationPermissionsGuard, OrganizationPermissionsSelfUpdateGuard)
```

requires the caller to be an org admin/owner (or super admin) **and** to be
acting on someone other than themselves.

### Precondition guards (not authorization)

These guards gate routes on a precondition rather than the caller's identity or
role. They carry **no** super-admin bypass — the condition holds for everyone,
super admin included — and are always paired with the real authorization guards
on the route.

`OrganizationBggGuard` ([organization/organization-bgg.guard.ts](src/guards/organization/organization-bgg.guard.ts))
is a feature-flag gate for the BoardGameGeek integration. It resolves the org id
from `params.orgId` → `body.organizationId`, loads the `Organization`, and allows
the request only if `organization.enableBggSupport` is true. A missing org id or
unknown org returns `false` (generic 403); an org that exists with the flag
disabled throws `ForbiddenException('BGG support is not enabled for this
organization.')`. It does **not** look at the caller at all. The BGG endpoints
([src/controllers/game/game.controller.ts](src/controllers/game/game.controller.ts))
stack it ahead of `GameGuard` / `OrganizationWriteGuard`, e.g.
`@UseGuards(JwtAuthGuard, OrganizationBggGuard, GameGuard)`, so the feature must be
enabled **and** the caller must be authorized.

`UploadGuard` ([upload/upload.guard.ts](src/guards/upload/upload.guard.ts))
rejects non-`multipart/form-data` requests for file-upload endpoints.

## How a request is authorized (end to end)

1. The request arrives with an `Authorization: Bearer <jwt>` header.
2. `JwtAuthGuard` runs the `gwJwt` strategy: the token is validated against
   Auth0, the matching `User` is loaded (or created), and attached as
   `request.user.user`. If the token is missing or invalid the request is
   rejected here with **401** and the later guards never run.
3. The next guard(s) in the route's `@UseGuards(...)` list run in order:
   - Super admin → allowed immediately.
   - Otherwise the guard loads the target resource, walks up to its convention
     and/or organization, and checks ownership and role flags.
   - If any guard returns `false`, the request is rejected with **403** (see
     [401 vs 403](#401-vs-403)).
4. If all guards pass, the controller handler runs. Handlers may further scope
   results to the caller — e.g. `ConventionService.conventions(user, ctx)` only
   returns conventions whose org or convention membership includes the user.

## Notes & caveats

- **Auto-provisioning:** any valid Auth0 token mints a local `User` on first
  use. Access is then governed entirely by the role rows that get assigned to
  that user.
- **First-user bootstrap:** the first user created in an empty users table
  becomes super admin automatically. There is no other code path that grants
  `superAdmin`.
- **Owner ≈ org admin:** `Organization.ownerId` is checked directly in the
  guards and is treated as equivalent to an org admin everywhere.
- **`request.user.user`:** the double nesting (Passport payload `.user`, then
  the DB `User` at `.user`) is intentional — guards and the `@User()` decorator
  both rely on it.
- **Archived collections/copies** are blocked for writes by the collection/copy
  guards *before* the super-admin bypass, so not even a super admin can write to
  archived data through those routes.
