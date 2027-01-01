# Attendee Badge Setup

Each attendee at a convention is issued a physical badge carrying two codes:

- A **barcode**, scanned by staff at the library desk. It ties the attendee to
  library checkouts, prize entries, and game sessions.
- A **QR code** on the back, scanned by the attendee with their own phone. It
  links the badge to their app account so they can see their badges, checkouts,
  and plays, and enter Play and Win plays themselves.

The barcode works whether or not the badge is linked to an account.

## Badge identifiers

An `Attendee` ([schema.prisma](../prisma/schema.prisma) `model Attendee`)
carries several identifiers:

| Field            | Purpose                                                                     |
| ---------------- | --------------------------------------------------------------------------- |
| `barcode`        | The scannable barcode value encoded on the badge.                           |
| `badgeNumber`    | The convention-local badge number printed on the badge.                     |
| `tteBadgeNumber` | Badge number from the external Tabletop.Events system, if integrated.       |
| `tteBadgeId`     | Badge id from the external Tabletop.Events system, if integrated.           |
| `registrationCode` | Random code in the badge's QR code URL, used to claim the badge.          |
| `userId`         | The linked app account (`User`), or null if the badge is unclaimed.         |

`barcode`, `badgeNumber`, and `tteBadgeNumber` are each unique **within a
convention** (see the `@@unique` constraints on `model Attendee`):
`[conventionId, barcode]`, `[conventionId, badgeNumber]`, and
`[conventionId, tteBadgeNumber]`. Scoping uniqueness to the convention means
the same barcode value could be reused across different conventions without
collision, while a single scan unambiguously identifies one attendee at the
event where it is used.

## How badge barcodes are used

The badge barcode is scanned alongside a copy barcode whenever a game is checked
out. `CheckOutService.checkOut`
([check-out.service.ts](../src/services/check-out/check-out.service.ts)) looks
the attendee up by `conventionId_barcode`, then:

- Rejects the scan if no attendee matches the badge barcode in that convention.
- Enforces the per-attendee checkout limit (one game out at a time) unless
  `overrideLimit` is set.

This pairs the lending event to a specific attendee, so the copy barcode answers
*which game* and the badge barcode answers *who has it*. See
[PHYSICAL_LIBRARY_SETUP.md](./PHYSICAL_LIBRARY_SETUP.md) for how copy barcodes
work on the other side of that scan.

## QR codes

Each badge's QR code holds a URL built from the attendee's `registrationCode`:

```
https://library.geekway.com/qr/<registrationCode>
```

The code is 12 random uppercase letters and digits
([registration-code.ts](../src/utils/registration-code.ts)). It is generated
when the attendee is created, whether by Tabletop.Events sync, CSV import, or
the dashboard. Re-syncing from Tabletop.Events keeps the existing code, so
badges that are already printed stay valid.

### Printing them

`GET /con/:id/exportBadgeFile` (convention admins only) returns the CSV used to
print badges. Along with the name, badge number, and barcode, each row has:

- `RegistrationCode`: the code on its own.
- `QRCodeURL`: the full URL to encode as the QR code.

The host in `QRCodeURL` is hardcoded to production, so a file exported from
nonprod still points at `library.geekway.com`.

Treat the badge file as sensitive: it holds the code, name, and badge number
for every attendee, which is everything needed to claim a badge.

## Linking attendees and users

An `Attendee` is one person's badge at one convention. A `User` is an app
account that signs in through Auth0. Attendees are created without a user, and
linking sets `Attendee.userId`.

- A user can have many attendees, one for each convention they attend.
- A user can have only one attendee per convention
  (`@@unique([conventionId, userId])`).
- An attendee has at most one user.

### Claiming a badge by QR code

1. The attendee scans the QR code, which opens `/qr/<registrationCode>` in
   `ruleslawyer-frontend`.
2. They sign in if needed, and are returned to the same page. If the badge is
   already linked to their account, they go straight to the dashboard.
3. They enter the **badge name** and **badge number** printed on the badge. The
   code is filled in from the URL.
4. The frontend sends all three to `POST /qr`
   ([qr.controller.ts](../src/controllers/qr/qr.controller.ts)), which links the
   attendee, checks the badge in (`checkedIn`), and grants the user the `attendee`
   role at that convention. This all happens in one transaction, so a failed claim can be retried.

The code and badge number must match exactly. The badge name ignores letter
case, extra spaces, and curly versus straight quotes
([badge-name.ts](../src/utils/badge-name.ts)).

| Response | Meaning                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------- |
| 400      | A field is missing or empty.                                                                   |
| 404      | No attendee matches that code, name, and badge number.                                         |
| 409      | The badge is already claimed, or the user already has a badge at this convention.              |
| 429      | Too many attempts: more than 10 in 5 minutes blocks that user from claiming for 15 minutes.    |

### Linking by an admin

If an attendee can't claim their badge, a convention admin can link it by
editing the attendee in the dashboard and choosing an account. The person must
already have an account.

- `GET /con/:id/userSearch?search=` finds accounts by name or email (3 or more
  characters, at most 20 results).
- `PUT /con/:id/attendee/:attendeeId/user` with `{ "userId": 123 }` links the
  account and grants the `attendee` role. `{ "userId": null }` unlinks it.

Unlike a QR claim, this replaces any account already linked to the badge. It
returns a 409 if the chosen user has a different badge at the convention. It
also doesn't check the badge in; use **Checked in** on the same form for that.

### Transferred and lost badges

| Action                                      | Linked account                             | QR code                                                                                      |
| ------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Transfer (`PUT /con/:id/transferBadge`)     | Unlinked from the badge.                   | Unchanged. The new holder claims the badge with the same QR code and their own badge name.   |
| Replace lost (`PUT /con/:id/replaceBadge`)  | Moved to the replacement badge.            | The replacement has its own. If the lost badge was linked, there is no need to claim again.  |

Unlinking, transferring, or replacing a badge does not remove the previous
user's `attendee` role at the convention.
