-- Fills the load test's database: one organization whose Mini (477 attendees)
-- and Prime (4,000) have run every year since 2023, with their checkouts and
-- plays. The library and history sizes are guesses; change them under "sizes".
--
-- Only for the load test's own database. Does nothing if it has already run.
\set ON_ERROR_STOP on

SELECT EXISTS (SELECT FROM "Organization" WHERE "name" = 'Load Test') AS seeded \gset
\if :seeded
  \echo 'Already seeded.'
  \quit
\endif

BEGIN;
SELECT setseed(0.42) \g /dev/null

-- sizes
CREATE TEMP TABLE size (kind text, attendees int, librarians int, games_out int);
INSERT INTO size VALUES ('mini', 477, 20, 50), ('prime', 4000, 20, 400);
\set library_games 1500
\set play_and_win_games 250
\set checkouts_per_attendee 2.5
\set first_year 2023
\set this_year 2027

INSERT INTO "User" ("email", "name") VALUES ('owner@loadtest.invalid', 'Owner');
INSERT INTO "Organization" ("name", "ownerId")
  SELECT 'Load Test', "id" FROM "User" WHERE "email" = 'owner@loadtest.invalid';
SELECT "id" AS org FROM "Organization" WHERE "name" = 'Load Test' \gset

INSERT INTO "Collection" ("name", "organizationId", "allowWinning")
  VALUES ('Library', :org, false), ('Play and Win', :org, true);
SELECT "id" AS library FROM "Collection" WHERE "name" = 'Library' AND "organizationId" = :org \gset
SELECT "id" AS paw FROM "Collection" WHERE "name" = 'Play and Win' AND "organizationId" = :org \gset

-- Games have a description about as long as BoardGameGeek's: every game on a
-- library page is sent with all of its columns.
INSERT INTO "Game" ("organizationId", "name", "bggId", "minPlayers", "maxPlayers",
                    "minTime", "maxTime", "yearPublished", "shortDescription", "longDescription")
  SELECT :org,
         (ARRAY['Castles','Trains','Dragons','Merchants','Islands','Robots','Gardens','Pirates'])[1 + n % 8]
           || ' of ' ||
         (ARRAY['Avalon','Burgundy','Catalonia','Denmark','Egypt','Florence','Granada'])[1 + n % 7]
           || ' ' || n,
         n, 2, 4, 30, 90, 2000 + n % 27,
         'A game about building things better than your friends do.',
         repeat('Players take turns placing workers and collecting resources. ', 20)
    FROM generate_series(1, :library_games + :play_and_win_games) n;

-- Two copies of each game, labeled 1 and up.
INSERT INTO "Copy" ("gameId", "dateAdded", "barcodeLabel", "barcode", "winnable",
                    "collectionId", "organizationId")
  SELECT g."id", '2023-01-01', label, label, g."bggId" > :library_games,
         CASE WHEN g."bggId" > :library_games THEN :paw ELSE :library END, :org
    FROM "Game" g
    CROSS JOIN generate_series(0, 1) c
    CROSS JOIN LATERAL (SELECT (g."bggId" * 2 - c)::text AS label) l
   WHERE g."organizationId" = :org;
-- 200 more, labeled 90001 and up, that stay in for script.js to check out.
INSERT INTO "Copy" ("gameId", "dateAdded", "barcodeLabel", "barcode", "winnable",
                    "collectionId", "organizationId")
  SELECT g."id", '2023-01-01', (90000 + g."bggId")::text, (90000 + g."bggId")::text, false, :library, :org
    FROM "Game" g WHERE g."organizationId" = :org AND g."bggId" <= 200;

-- This year's conventions started three days ago and are still on.
INSERT INTO "ConventionType" ("name", "organizationId") SELECT kind, :org FROM size;
INSERT INTO "Convention" ("name", "organizationId", "typeId", "annual", "size", "startDate", "endDate")
  SELECT kind || ' ' || year, :org, t."id", year::text, attendees, starts, starts + interval '4 days'
    FROM size
    JOIN "ConventionType" t ON t."name" = kind AND t."organizationId" = :org
    CROSS JOIN generate_series(:first_year, :this_year) year
    CROSS JOIN LATERAL (
      SELECT CASE WHEN year = :this_year THEN now()::timestamp - interval '3 days'
                  ELSE make_date(year, CASE kind WHEN 'mini' THEN 1 ELSE 5 END, 15)::timestamp
             END AS starts) s;
INSERT INTO "ConventionCollections" ("conventionId", "collectionId")
  SELECT c."id", col."id" FROM "Convention" c JOIN "Collection" col USING ("organizationId")
   WHERE c."organizationId" = :org;

-- Accounts: "prime-1", "prime-librarian-1" and so on. Each attendee comes back
-- every year with the same account.
INSERT INTO "User" ("email", "auth0Sub", "name")
  SELECT who || '@loadtest.invalid', 'loadtest|' || who, who
    FROM size CROSS JOIN LATERAL (
      SELECT kind || '-' || n AS who FROM generate_series(1, attendees) n
      UNION ALL
      SELECT kind || '-librarian-' || n FROM generate_series(1, librarians) n) people;

CREATE TEMP TABLE badge AS
  SELECT c."id" AS convention, c."startDate" AS starts, c."annual"::int AS year, kind, n, u."id" AS "user"
    FROM size
    CROSS JOIN LATERAL generate_series(1, attendees) n
    JOIN "ConventionType" t ON t."name" = kind AND t."organizationId" = :org
    JOIN "Convention" c ON c."typeId" = t."id"
    JOIN "User" u ON u."email" = kind || '-' || n || '@loadtest.invalid';

INSERT INTO "Attendee" ("conventionId", "badgeName", "badgeFirstName", "badgeLastName", "legalName",
                        "userId", "badgeNumber", "barcode", "checkedIn")
  SELECT convention, 'Attendee ' || n, 'Attendee', n::text, 'Attendee ' || n, "user", n::text, 'B' || n, true
    FROM badge;
INSERT INTO "UserConventionPermissions" ("userId", "conventionId", "admin", "geekGuide", "librarian", "attendee")
  SELECT "user", convention, false, false, false, true FROM badge
  UNION ALL
  SELECT u."id", c."id", false, false, true, false
    FROM size
    JOIN "ConventionType" t ON t."name" = kind AND t."organizationId" = :org
    JOIN "Convention" c ON c."typeId" = t."id" AND c."annual" = :'this_year'
    JOIN "User" u ON u."email" LIKE kind || '-librarian-%@loadtest.invalid';

CREATE TEMP TABLE numbered_attendee AS
  SELECT a."id", a."conventionId", b.starts, b.kind, b.n, b.year
    FROM badge b JOIN "Attendee" a ON a."conventionId" = b.convention AND a."userId" = b."user";
CREATE TEMP TABLE numbered_copy AS
  SELECT "id", "collectionId" = :paw AS paw, row_number() OVER (ORDER BY "id") AS n
    FROM "Copy" WHERE "organizationId" = :org AND "barcodeLabel"::int < 90000;
ANALYZE numbered_attendee;
ANALYZE numbered_copy;
SELECT count(*) AS copies FROM numbered_copy \gset

-- Checkouts that have come back.
CREATE TEMP TABLE past AS
  SELECT a."id" AS attendee,
         1 + floor(random() * :copies)::int AS copy_n,
         a.starts + random() * interval '60 hours' AS taken
    FROM numbered_attendee a
    CROSS JOIN LATERAL generate_series(1, floor(:checkouts_per_attendee + random() + a.n * 0)::int);
INSERT INTO "CheckOut" ("attendeeId", "copyId", "checkOut", "checkIn", "submitted")
  SELECT attendee, c."id", taken, taken + interval '30 minutes' + random() * interval '3 hours',
         NOT c.paw OR random() < 0.8
    FROM past JOIN numbered_copy c ON c.n = copy_n;

-- Two to four players for each Play and Win play, the borrower first.
INSERT INTO "Player" ("checkOutId", "attendeeId", "rating", "wantToWin")
  SELECT co."id", co."attendeeId", 1 + floor(random() * 5)::int, random() < 0.7
    FROM "CheckOut" co JOIN numbered_copy c ON c."id" = co."copyId" WHERE c.paw AND co."submitted";
INSERT INTO "Player" ("checkOutId", "attendeeId", "rating", "wantToWin")
  SELECT p."checkOutId", friend."id", 1 + floor(random() * 5)::int, random() < 0.7
    FROM "Player" p
    JOIN numbered_attendee a ON a."id" = p."attendeeId"
    JOIN size ON size.kind = a.kind
    CROSS JOIN LATERAL generate_series(1, 1 + (p."checkOutId" % 3)) i
    JOIN numbered_attendee friend
      ON friend."conventionId" = a."conventionId" AND friend.n = 1 + (a.n + i * 7) % size.attendees;

-- Games out now. Badges 1 to 200 have none, for script.js to use.
INSERT INTO "CheckOut" ("attendeeId", "copyId", "checkOut", "submitted")
  SELECT a."id", c."id", now() - random() * interval '4 hours', NOT c.paw
    FROM size
    JOIN numbered_attendee a ON a.kind = size.kind AND a.year = :this_year
     AND a.n BETWEEN 201 AND 200 + size.games_out
    -- Mini and Prime take different copies.
    JOIN numbered_copy c ON c.n = a.n * 5 + CASE a.kind WHEN 'mini' THEN 0 ELSE 1 END;

COMMIT;
ANALYZE;
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

SELECT (SELECT count(*) FROM "Attendee") AS attendees,
       (SELECT count(*) FROM "Copy") AS copies,
       (SELECT count(*) FROM "CheckOut") AS checkouts,
       (SELECT count(*) FROM "CheckOut" WHERE "checkIn" IS NULL) AS out_now,
       (SELECT count(*) FROM "Player") AS players;
