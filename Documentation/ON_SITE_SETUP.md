# On-Site Setup for Conventions

This is the operational runbook for standing up the Rules Lawyer system at a
convention (e.g. Geekway to the West). It covers the physical stations you need,
how each one connects to the deployed backend, what to do before doors open,
during the event, and the prize drawings.

It assumes the backend and frontends are already **deployed** to AWS (see
[`../DEPLOYMENT.md`](../DEPLOYMENT.md)). On-site machines are just browsers and a
laptop pointed at those deployed services — nothing runs the Docker stack
locally at the convention.

## System overview

Everything on-site talks to the deployed `ruleslawyer-backend` API and
authenticates through Auth0. The pieces you interact with on the floor:

| Station            | What it runs                                   | Used by                  |
| ------------------ | ---------------------------------------------- | ------------------------ |
| Library checkout   | Librarian frontend (`/legacy/librarian`) + scanner | Library attendants       |
| Play and Win kiosk   | Rules Lawyer dashboard (`/`), signed in as a kiosk | Attendees (self-serve)   |
| Admin station      | Board-game-admin frontend (`/legacy/admin`) + Rules Lawyer dashboard (`/`)    | Convention admins    |
| Prize drawings     | Rules Lawyer dashboard (`/`) + label printer   | Convention and organization admins |

In production these frontends are served behind CloudFront at the convention's
public host; routes and hosts are listed in [`../DEPLOYMENT.md`](../DEPLOYMENT.md)
(prod: `library.geekway.com`, nonprod: `nonprod.library.geekway.com`).

## Stations and hardware

### Library checkout (one or more)

- A machine running the **librarian** frontend (`/legacy/librarian`) in a browser.
- A **barcode scanner** (USB or Bluetooth, configured as a keyboard-emulation
  HID device) for scanning game and badge barcodes.
- Recommended: a wired or otherwise stable network connection — checkouts and
  check-ins are the most latency-sensitive operation on the floor.
- Attendees can normally only have one game checked out at a time. The librarian
  app has an **override-limit** toggle that lets an attendant check out more than
  one game to the same attendee — used for things like a base game plus its
  expansions. The deployed build can start with this toggle already enabled via
  the `ALWAYS_OVERRIDE_LIMIT` build arg (see the `frontends` repo).

### Play and Win kiosks (one or more)

- A kiosk device signed in to the **Rules Lawyer dashboard** (`/`) with an account
  that has the `kiosk` role and no badge. While the convention is running, it
  opens straight to the Play and Win kiosk
  (`/dashboard/convention/:conId/playandwin`). Geekway uses iPads in
  kiosk/guided-access mode.
- These are self-serve: attendees record the games they've played so they're
  eligible for the Play and Win drawing.
- Lock the device to the single tab/URL so attendees can't navigate away.

### Admin station (at least one)

- Any computer that can reach the **board-game-admin** frontend
  (`/legacy/admin`) and the **Rules Lawyer dashboard** (`/`).
- If you're running the drawings here, a printer that takes US Letter label
  sheets.
- Used to manage the convention, games/copies, attendees, and permissions.

## Prerequisites before the convention

1. **Backend and dashboard are deployed and scaled up.** Between conventions
   each normally runs a single small task. **Before the event**, raise
   `autoScaling.minCapacity` for both `backend` and `ruleslawyerFrontend` in
   `ruleslawyer-infra` (`lib/config.ts`) and deploy. Don't change it in the AWS
   console, as the next deploy resets it. Confirm both services are healthy
   before relying on them on the floor.
2. **Convention data exists in the backend.** There must be an Organization, at
   least one Convention Type, and the current Convention configured. First-time /
   post-deploy setup (super admin assignment, org and convention-type creation)
   is described in the backend [`../README.md`](../README.md) → *Post Deployment
   Setup*.
3. **Auth0 logins work.** Staff accounts (library attendants, admins) can sign in
   via Auth0 and have the right permissions. The permission model (super admin,
   organization roles, convention roles) is documented in
   [`../AUTHORIZATION.md`](../AUTHORIZATION.md).
4. **Network/Wi‑Fi.** All stations can reach the public API host over the venue
   network. Verify from each station type, not just one.
5. **Rate limiting is set up for the venue.** The limits cover the whole site,
   dashboard pages as well as the API. Most attendees share the
   venue's few public IP addresses, so they need the higher venue limit. Get
   the public IP of every venue network that stations or attendees will use
   (ask venue IT, or connect to each network and check a "what's my IP" site).
   Add them to `waf.venueCidrs` in `ruleslawyer-infra`, check the WAF logs for
   false positives, then set `waf.action` to `'block'` and deploy. See the WAF
   note in the infra README. Never set `'block'` without the venue's IPs: it
   could lock out everyone on the venue network.
6. **Alerts reach someone.** Whoever is on call has a confirmed subscription to
   the `geekway-prod-alerts` SNS topic. Raise `alerts.requestsPer5Min` in
   `ruleslawyer-infra` and deploy, so normal convention traffic doesn't set off
   the request alarm.
7. **Barcode scanners** are paired/configured and tested against the librarian
   app (scan a known game and confirm it resolves).
8. **Game library is loaded** — copies and barcodes for the convention's games
   are in the system and match the physical barcodes on the boxes.

## Per-station setup steps

For each browser-based station:

1. Open the station's URL (the deployed host + the route from the table above).
2. Sign in through Auth0 with an account that has the appropriate role.
3. Confirm the app loads data from the API (e.g. the librarian app finds a known
   game; the admin app lists the current convention).
4. For kiosks, enable guided/kiosk mode and lock to the single URL.
5. For checkout stations, do a test scan end-to-end (check a game out and back
   in) before opening to attendees.

## During the convention

- **Checkouts/check-ins** happen at the library stations via barcode scan.
- **Play and Win entries** are recorded by attendees at the kiosks throughout the
  event — this data is what the Play and Win drawing uses.
- **Admins** handle exceptions, attendee/permission issues, and data corrections
  from the admin station.

## Prize drawings

Drawings are run from the **Rules Lawyer dashboard** (`ruleslawyer-frontend`).
This replaces `pnw-picker`, which is now a legacy tool; see
[Legacy: `pnw-picker`](#legacy-pnw-picker).

There are two types, and either way an attendee can win at most one copy per
collection:

- **Play and Win** — for each copy, picks a random play of its game, then a
  random player from that play who wanted to win. Plays count for every copy of
  the game in the collection.
- **Door Prizes** — gives each copy to a random **checked-in** badge, from
  either all of them or geek guides only. It can also be limited to one door
  prize per attendee for the whole convention.

### Who can do what

Convention admins and organization admins can run, redraw and view drawings.
**Only organization admins can certify one**, so make sure one is available.

### Before drawing

1. The collection has winning enabled, is not archived, and is attached to the
   convention.
2. Staff, family and anyone else who can't win have **Eligible to win prizes**
   turned off on their badge (open the attendee in the dashboard). This replaces
   the ineligible-players file `pnw-picker` used.
3. For Play and Win, all kiosk entries are submitted and the games are checked
   back in, as a play only counts once its game is returned. Then turn off
   **Play and Win open** on the convention. Door prizes can be drawn at any time.
4. For door prizes, attendees are checked in, as other badges aren't entered.
   Claiming a badge by scanning its QR code checks it in. For anyone without an
   app account, including children under 13, a convention or organization admin
   turns on **Checked in** on their badge (open the attendee in the dashboard).
   They won't see a prize in the app, so tell them if they win.

### Running a drawing

1. Open the collection's games in the dashboard and choose **Draw** (the gift
   icon) from the floating buttons.
2. Pick the drawing type and its options. For Play and Win, you can set the
   shortest and longest play that counts. Check the counts shown, including any
   games with fewer eligible players than copies.
3. Choose **Run Draw**. The winners are provisional.
4. Use **Download CSV** to review the winners, sorted by last name. If something is
   wrong, fix it and **Redraw** with a reason. This picks all the winners again.
5. Have an organization admin **Certify** the draw. This is final: the
   collection can never be drawn again. Winners with an account linked to their
   badge see their prize under **Your Prizes** in the dashboard straight away, so
   certify only when you're ready for them to know.
6. Use **Print Labels** for the labels that go on the games, sorted by game. They
   fit Avery 6460 sheets and must be printed at 100% scale. Wait until the draw
   is certified, as a redraw makes printed labels wrong.

A door prize drawing limited to one per attendee for the whole convention can't
be run while another collection's door prizes there are drawn but not certified.
The limit only applies to drawings that have it turned on, so turn it on for each
one.

Before the convention, print a page of labels on plain paper and hold it against
a label sheet to check that they line up.

### Legacy: `pnw-picker`

`pnw-picker` is the standalone Python tool that drawings were run with before.
It is superseded by the dashboard and shouldn't be used for new drawings. It
doesn't record winners in Rules Lawyer, so never use both for one collection: the
dashboard wouldn't know who had already won. Its repo's `README.md` still covers
how it works.

## After the convention

- Undo the convention settings in `ruleslawyer-infra` and deploy: lower
  `minCapacity` for the backend and dashboard, empty `waf.venueCidrs`, and lower
  `alerts.requestsPer5Min`.
- Archive the collections that are finished with: an organization admin opens the
  collection for editing in the dashboard and chooses **Archive**. An archived
  collection can't be edited, and its drawings can't be run or certified. The
  dashboard has no way to undo this.
- Keep a copy of each drawing's winners (**Download CSV**). Certified winners also
  stay in Rules Lawyer.

## Troubleshooting

| Symptom                                   | Things to check                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------- |
| App won't load / spinner forever          | Station can't reach the API host; check venue Wi‑Fi/DNS and that the backend ECS service is scaled up and healthy. |
| Can sign in but no data / 403s            | Account is missing the right org/convention role — see [`../AUTHORIZATION.md`](../AUTHORIZATION.md). |
| "Too Many Requests" / 429 errors           | If many people at the venue get them at once, check that the venue's current public IPs are all in `waf.venueCidrs`; to stop the blocking quickly, set `waf.action` back to `'count'` and deploy. If it's one account, it hit the backend's per-user limit: wait a minute (15 for badge claiming), and check whether several stations share that login. |
| Scanner does nothing / wrong characters   | Scanner not in keyboard-emulation (HID) mode, or focus isn't in the scan field. |
| Scan resolves to wrong/no game            | Game/copy not loaded for this convention, or physical barcode doesn't match the record. |
| Kiosk navigated away from the entry app   | Re-enable guided/kiosk mode and lock to the single URL.                         |
| No **Draw** button on a collection        | Winning isn't enabled on the collection, or the account isn't a convention or organization admin. |
| Drawing shows no plays or few players     | Confirm kiosk entries were submitted, the games were checked back in, the right convention is selected, and the play length limits aren't too narrow. |
| Can't certify a draw                      | Only organization admins can. If it says some wins are no longer valid, a winner or copy has changed since the draw; redraw it. |

## Related documentation

- [`../README.md`](../README.md) — running the stack, post-deployment setup, API access.
- [`../DEPLOYMENT.md`](../DEPLOYMENT.md) — environments, hosts, routes, deploy process.
- [`../AUTHORIZATION.md`](../AUTHORIZATION.md) — auth flow and permission model.
- `ruleslawyer-infra` — infrastructure, including convention-time scaling, rate limits and alerts.
- `frontends` repo — the three web apps and their build/runtime config.
- `ruleslawyer-frontend` repo — the dashboard, where prize drawings are run.
- `pnw-picker` repo — the legacy Play and Win drawing tool, superseded by the dashboard.
