import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PlayEntryCheckOutEntity } from '../common/entities/play-entry.entity';
import { SubmitPlayDto } from '../controllers/user/dto/submit-play.dto';

// Shared by the two ways to enter a play: attendees for their own checkouts
// (/user/:id/play) and the Play and Win kiosk (/playAndWin).

// What entering or editing a play needs to know about its checkout: its copy,
// game and collection (allowWinning), the badge on it with its convention, and
// the players already entered (none until it's submitted). Only the badge
// fields the form shows are selected, as some are other people's records.
export const playEntryInclude = {
  copy: { include: { game: true, collection: true } },
  attendee: {
    select: {
      id: true,
      badgeName: true,
      badgeNumber: true,
      conventionId: true,
      convention: {
        select: { id: true, name: true, playAndWinOpen: true },
      },
    },
  },
  players: {
    orderBy: { id: 'asc' },
    select: {
      attendeeId: true,
      rating: true,
      wantToWin: true,
      attendee: {
        select: { id: true, badgeName: true, badgeNumber: true },
      },
    },
  },
} satisfies Prisma.CheckOutInclude;

// Players can be entered for a checkout's play, first or as an edit, only
// for a copy in a Play and Win collection, only while Play and Win is open at its
// convention, and only once it is checked in. A checkout outside Play and Win
// when it was made is created submitted with no players: it has no play to
// enter or edit, even if its collection has joined Play and Win since.
// allowCheckedOut skips the check-in rule, for filling out a play early.
export function assertPlayEnterable(
  checkOut: PlayEntryCheckOutEntity,
  { allowCheckedOut = false } = {},
) {
  if (!checkOut.copy?.collection.allowWinning) {
    throw new ConflictException('not a play and win game');
  }
  if (!checkOut.attendee.convention.playAndWinOpen) {
    throw new ConflictException('play and win closed');
  }
  if (!allowCheckedOut && !checkOut.checkIn) {
    throw new ConflictException('not checked in');
  }
  if (checkOut.submitted && !checkOut.players.length) {
    throw new ConflictException('not a play and win game');
  }
}

// The players of a play, as submitPrizeEntry and editPrizeEntry take them.
export function playersOf(checkOutId: number, body: SubmitPlayDto) {
  return body.players.map((p) => ({
    checkOutId: checkOutId,
    attendeeId: p.attendeeId,
    rating: p.rating ?? null,
    wantToWin: p.wantToWin,
  }));
}
