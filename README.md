## Description

Geekway to the West Rules Lawyer is the premier play and win convention backend.

Built with [NestJS](https://nestjs.com/) (Fastify) + [Prisma](https://www.prisma.io/) on PostgreSQL, with Auth0 for authentication.

## Requirements

- Docker / Docker Compose
- Auth0 tenant (for auth)
- Node.js 24 (pinned via [`.nvmrc`](.nvmrc); only needed to run tests and tooling locally — the app itself runs in Docker)

## Installation

Clone the backend and both frontend repositories into the same parent directory. Prize drawings are now run from the dashboard, so you don't need the legacy `pnw-picker` tool that did this before (see [ON_SITE_SETUP.md](Documentation/ON_SITE_SETUP.md#prize-drawings)):

```bash
git clone https://github.com/geekwaytothewest/ruleslawyer-backend.git
git clone https://github.com/geekwaytothewest/frontends.git
git clone https://github.com/geekwaytothewest/ruleslawyer-frontend.git
```

Resulting layout:

```
geekway/
├── ruleslawyer-backend/
├── ruleslawyer-frontend/
└── frontends/
    ├── board-game-admin/
    ├── librarian/
    └── play-prize-entry/
```

Create an `.env` file from the `.env.template` in each project (backend, plus each frontend). Note: `ruleslawyer-frontend` uses `.env.docker`.

There is a database seed file for initial deployments available at [`prisma/seed.ts`](prisma/seed.ts).

## Running the app

```bash
docker compose --profile all up
```

On startup the backend container automatically runs Prisma migrations and seeds the database, so no manual migration step is required.

When the API and the Ruleslawyer dashboard are both up, the `ready` container prints a link to the dashboard and exits. If you started with `-d`, run `docker compose logs -f ready` to see it (`ready-dev` with the `dev` profile).

| Service             | URL                                |
| ------------------- | ---------------------------------- |
| Backend             | http://localhost:8080              |
| Backend debugger    | localhost:9229                     |
| Admin               | http://localhost:8081/legacy/admin        |
| Librarian           | http://localhost:8082/legacy/librarian    |
| Play and Win        | http://localhost:8083/legacy/playandwin   |
| Ruleslawyer dashboard | http://localhost:8084              |
| Database (Postgres) | localhost:5432                     |

The local database runs Postgres 17, matching production. If the `ruleslawyer-db` container exits with "database files are incompatible with server", its volume was created by an older Postgres version. Either remove it (`docker rm -f ruleslawyer-db && docker volume rm ruleslawyer-db`) and let the backend re-run migrations, or, to keep the data, dump it with the old image first and load the dump into the new one.

## Using compose profiles

Boot only the services you need with one or more profiles.

| Profile      | Services started                          |
| ------------ | ----------------------------------------- |
| `all`        | Everything except `frontend-dev` and the load test |
| `backend`    | Backend + Postgres                        |
| `dev`        | Backend + Postgres + Ruleslawyer dashboard dev server, with hot reload |
| `db`         | Postgres                                  |
| `ruleslawyer`| Backend + Postgres + Ruleslawyer dashboard |
| `frontends`  | Admin + Librarian + Play and Win          |
| `frontend`   | Ruleslawyer dashboard                     |
| `admin`      | Admin                                     |
| `librarian`  | Librarian                                 |
| `playandwin` | Play and Win                              |
| `loadtest`   | A separate backend and database, and a load test of them. Not part of `all`; see [loadtest/README.md](loadtest/README.md) |

Example — boot just the backend (with its database) and the admin frontend:

```bash
docker compose --profile backend --profile admin up
```

### Developing the dashboard

```bash
docker compose --profile dev up
```

This runs the backend, and `npm run dev` for `ruleslawyer-frontend` in a container at http://localhost:3000. It uses your checkout, so edits reload as usual. Before you start:

- Run `npm install` in `ruleslawyer-frontend` on the host, and again whenever its dependencies change. The container uses the host's `node_modules`, so this needs a Linux host.
- Create `ruleslawyer-frontend/.env` (not `.env.docker`), with `NEXT_PUBLIC_API_URL` set to `http://localhost:8080/api`. Compose sets `API_URL` for you.
- Stop any `npm run dev` running on the host. It uses the same port and `.next` folder.

## API requests

There are two ways to explore and exercise the API:

- **Bruno** — a [Bruno](https://www.usebruno.com/) collection for hitting the API lives in [`bruno/Backend`](bruno/Backend).
- **Swagger UI** — interactive API docs are served at [`/api/docs`](http://localhost:8080/api/docs) (e.g. http://localhost:8080/api/docs when running locally). It is generated from the controllers, so every route, parameter, and request DTO is documented and can be tried out in the browser.

### Authenticating Swagger with Auth0

Swagger logs in through Auth0 directly (OAuth2 Authorization Code + PKCE) — click **Authorize**, sign in, and Swagger uses the returned token automatically. This requires:

- `SWAGGER_AUTH0_CLIENT_ID` set in `.env` to an Auth0 **Single Page Application** client id.
- That Auth0 application must list the Swagger redirect as an **Allowed Callback URL** and **Allowed Web Origin**, for each origin you use:
  - `http://localhost:8080/api/docs/oauth2-redirect.html` (local)
  - `https://<your-api-domain>/api/docs/oauth2-redirect.html` (deployed)

The authorize/token endpoints and audience are derived from the existing `AUTH0_ISSUER_URL` and `AUTH0_AUDIENCE` settings.

## Test

```bash
# unit tests
npm run test

# e2e tests
npm run test:e2e

# test coverage
npm run test:cov
```

## Deployment

Deployed to AWS ECS via the **Build and Deploy** GitHub Action (manual `workflow_dispatch`; choose `nonprod` or `prod`). It builds the Docker image, pushes it (tagged `:<sha>` and `:latest`) to the `ruleslawyer-backend` ECR repo, then forces a new deployment of the `ruleslawyer-backend` ECS service on the `geekway-{env}` cluster (`aws ecs update-service --force-new-deployment`). The task definition is owned by the infra CDK (see [DEPLOYMENT.md](DEPLOYMENT.md)), not this repo.

See [DEPLOYMENT.md](DEPLOYMENT.md) for the full process, prerequisites, and the per-service reference for all repos.

## Post Deployment Setup

Set up a real deployment through Bruno or Swagger. For local development, you can fill the database with example data instead.

### Real deployments: Bruno or Swagger

1. Authenticate with Auth0.
2. Run the **Get Status** route. The system will detect the first user login and assign them Super Admin permissions.
3. Run the **Create Organization** route.
4. Run the **Create Convention Type** route for at least one convention type.

### Local development: example data

> [!WARNING]
> Never run the example seed against production. It adds about 39,000 fake attendees, two super admin accounts, and accounts with other roles, and there is no script to remove them.

[`prisma/example-seed.ts`](prisma/example-seed.ts) creates:

- Four made-up organizations, each with a small convention (300–500 attendees) and a large one (3,000–5,000 attendees), each with its own convention type.
- The 2026 edition of each of those conventions, already over, with the same attendees, all checked in.
- Meeple Meridian: Always On, a small convention that is on now. It starts the day before you run the seed and lasts four days. Most attendees are checked in, some games are out, and Play and Win is open. It has its own library.
- A badge at Always On for the admin user, with Play and Win games in each state: one checked out, three checked in with no play submitted, and three checked in with one.
- A badge and a door prize for the admin user at two 2026 conventions: one already certified, at Meeple Meridian: Pocket Edition 2026, and one still waiting to be, at Dicehaven Short Rest 2026.
- Cardboard Cascade Drought 2027, a cancelled convention.
- One game library per organization, linked to all of its conventions except Always On. Each has one copy of 500 games picked from the BoardGameGeek top 2000, with made-up player counts, play times, weights, and descriptions.
- A Play and Win collection and a door prize collection for each 2026 convention and Always On.
- About 2.5 checkouts per attendee at the 2026 conventions, all returned. 80% of the Play and Win checkouts have a play entered, with two to four players, their ratings, and whether they want to win.
- Prize draws for the 2026 conventions, described below.
- Some less usual data to test with: lost badges and their replacements, attendees who can't win prizes, retired copies, and unrated plays.
- BoardGameGeek sync turned on for Meeple Meridian and Dicehaven, and off for the other two, so you can try both. Syncing also needs `BOARDGAMEGEEK_API_TOKEN` to be set; see [BOARDGAMEGEEK.md](Documentation/BOARDGAMEGEEK.md).
- Attendees with generated names, pronouns, `@example.com` emails, badge numbers, barcodes, badge types, and registration codes. Each convention has two registration dates.
- Two super admin users: the owner of all four organizations (`admin@example.com` by default) and `coadmin@example.com`.
- An account for each role, in every organization. To sign in as one, create an Auth0 user with the same email:

  | Email | Role |
  | ----- | ---- |
  | `librarian@example.com` | Librarian |
  | `kiosk@example.com` | Kiosk |
  | `readonly@example.com` | Read only |
  | `geekguide1@example.com` to `geekguide3@example.com` | Geek guide, with a badge at every convention |
  | `attendee@example.com` | None, but has a badge at every convention |

Each organization's 2026 conventions are at a different stage of their prize draws, for both Play and Win and door prizes:

| Organization | Draws |
| ------------ | ----- |
| Meeple Meridian | Certified. The admin user has won a door prize at Pocket Edition 2026. |
| Dicehaven | Drawn but not certified. The admin user always wins a door prize at Short Rest 2026, so you can certify that draw to see what a winner sees. Critical Mass 2026 also has a voided Play and Win draw. |
| Cardboard Cascade | Not drawn. Play and Win is closed, so you can run both draws. |
| Turn Order Expo | Not drawn, and Play and Win is still open. Close it to run that draw. |

With the backend container running, and once it has finished compiling:

```bash
docker exec -e SEED_ADMIN_EMAIL=you@example.com ruleslawyer-backend node dist/prisma/example-seed.js
```

Set `SEED_ADMIN_EMAIL` to the email you sign in to Auth0 with. If that account doesn't exist yet, it is created as a super admin, and you claim it the first time you sign in. This matters on an empty database: the first person to sign in only becomes super admin automatically if there are no users, and the seed creates some. If the account already exists, it becomes the owner of the new organizations but its super admin setting is not changed.

The data comes from fixed random seeds, so everyone gets the same names and games (registration codes, prize winners, and who has a game out at Always On vary). Running the seed again adds nothing new and leaves existing rows alone, as long as you use the same `SEED_ADMIN_EMAIL`, with these exceptions:

- Collections' prize types are set again.
- If the admin user isn't a winner in Pocket Edition 2026's certified door prize draw, or in Short Rest 2026's while it isn't certified, they replace one of the winners.
- If Always On is over, it moves back to the present, along with its checkouts.
- Games in the example organizations that have no details, and haven't been synced with BoardGameGeek, get made-up ones.

To change the data, edit these files:

| File | Contains |
| ---- | -------- |
| [`prisma/example-seed.ts`](prisma/example-seed.ts) | Organizations, conventions, draws, role accounts, attendee ranges, pronouns, games per collection, and checkouts per attendee |
| [`prisma/example-data/names.ts`](prisma/example-data/names.ts) | First and last names for attendees |
| [`prisma/example-data/bgg-top-games.ts`](prisma/example-data/bgg-top-games.ts) | Snapshot of the BoardGameGeek top 2000, so the seed needs no network access |

The example seed never runs on its own. [`prisma/seed.ts`](prisma/seed.ts) is a separate file that runs every time the backend container starts, and it is currently empty.

## Documentation

Two top-level docs live at the repo root:

- [AUTHORIZATION.md](AUTHORIZATION.md) — the authentication flow (Auth0 + JWT) and the permission model (super admin, organization roles, convention roles) enforced by the route guards.
- [DEPLOYMENT.md](DEPLOYMENT.md) — the full deployment process, prerequisites, and per-service reference for all repos.

The rest of the documentation lives in [`Documentation/`](Documentation):

| Document | Covers |
| -------- | ------ |
| [DATABASE.md](Documentation/DATABASE.md) | Database structure — domain overview, ER diagram, and per-model field/relationship tables. The schema of record is [`prisma/schema.prisma`](prisma/schema.prisma). |
| [AUTH0_TENANT_SETUP.md](Documentation/AUTH0_TENANT_SETUP.md) | How to configure the Auth0 tenant (API/resource server, custom-claims Action, application clients) the apps authenticate against. |
| [BOARDGAMEGEEK.md](Documentation/BOARDGAMEGEEK.md) | The read-only BoardGameGeek (BGG) integration that pulls game metadata and cover art into local `Game` rows. |
| [TABLETOPEVENTS.md](Documentation/TABLETOPEVENTS.md) | The read-only Tabletop.Events (TTE) integration that pulls attendee/badge data for badge-barcode lookups. |
| [ATTENDEE_BADGE_SETUP.md](Documentation/ATTENDEE_BADGE_SETUP.md) | How attendee badge barcodes tie attendees to checkouts, prize entries, and game sessions. |
| [PHYSICAL_LIBRARY_SETUP.md](Documentation/PHYSICAL_LIBRARY_SETUP.md) | The barcode-based physical library model — Games (titles) vs. Copies (physical items). |
| [ON_SITE_SETUP.md](Documentation/ON_SITE_SETUP.md) | Operational runbook for standing up the system at a convention: stations, pre-doors prep, and the Play and Win and door prize drawings. |
| [LEGACY_CONTROLLER.md](Documentation/LEGACY_CONTROLLER.md) | The legacy admin/library controller — its root-mounted routes and older response envelope. |

Architecture references also live in [`Documentation/`](Documentation): the entity-relationship diagram in [`Documentation/ERD/`](Documentation/ERD) and the system diagram ([`System Diagram.drawio.png`](Documentation/System%20Diagram.drawio.png)).

## Stay in touch

- Contributors
  - [Mattie Schraeder](mailto:mattie@geekway.com)
  - [Libby Swanger](mailto:libby.swanger@gmail.com)
- Website - [https://geekway.com](https://geekway.com/)

## License

Licensed under [Creative Commons Attribution 4.0 International (CC BY 4.0)](LICENSE).
