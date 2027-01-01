import { ApiProperty } from '@nestjs/swagger';
import { CheckOutEntity } from './check-out.entity';
import {
  CheckOutWithCopyEntity,
  CopyWithGameAndCollectionEntity,
  PlayConventionEntity,
} from './check-outs-and-plays.entity';

// The user's own badge on the checkout: who they are at the table, and which
// convention the play is entered for.
export class PlayEntryAttendeeEntity {
  id: number;
  badgeName: string;
  badgeNumber: string;
  conventionId: number;

  @ApiProperty({ type: () => PlayConventionEntity })
  convention: PlayConventionEntity;
}

// An attendee who can be added as a player: other people's attendee records,
// so only the id, badge name, and badge number to tell apart people who share
// a name.
export class PlayerSearchAttendeeEntity {
  id: number;
  badgeName: string;
  badgeNumber: string;
}

// A player already entered on the checkout's play, for editing it.
export class PlayEntryPlayerEntity {
  attendeeId: number;

  @ApiProperty({ type: Number, nullable: true })
  rating: number | null;

  wantToWin: boolean;

  @ApiProperty({ type: () => PlayerSearchAttendeeEntity })
  attendee: PlayerSearchAttendeeEntity;
}

// One of the user's own checkouts, with what is needed to enter or edit a play
// for it. Only for a copy in a Play and Win collection
// (copy.collection.allowWinning), once the copy is checked in (checkIn set). A
// play is entered once (submitted false until then) and can then be edited:
// players lists who was entered, in the order entered, and is empty until
// then. A submitted checkout with no players was made outside Play and Win and
// has no play. Used by GET /user/:id/play/:checkOutId.
export class PlayEntryCheckOutEntity extends CheckOutEntity {
  @ApiProperty({ type: () => CopyWithGameAndCollectionEntity, nullable: true })
  copy: CopyWithGameAndCollectionEntity | null;

  @ApiProperty({ type: () => PlayEntryAttendeeEntity })
  attendee: PlayEntryAttendeeEntity;

  @ApiProperty({ type: () => PlayEntryPlayerEntity, isArray: true })
  players: PlayEntryPlayerEntity[];
}

// The result of a player search. tooBroad is true when the search matched too
// many attendees to return; attendees is then empty.
export class PlayerSearchResultEntity {
  @ApiProperty({ type: () => PlayerSearchAttendeeEntity, isArray: true })
  attendees: PlayerSearchAttendeeEntity[];

  tooBroad: boolean;
}

// What a badge can enter plays for at a Play and Win kiosk: whose badge it is, and
// their Play and Win checkouts that are checked in but have no play yet, newest
// first. Used by GET /playAndWin/con/:conId/checkOuts.
export class KioskCheckOutsEntity {
  @ApiProperty({ type: () => PlayerSearchAttendeeEntity })
  attendee: PlayerSearchAttendeeEntity;

  @ApiProperty({ type: () => CheckOutWithCopyEntity, isArray: true })
  checkOuts: CheckOutWithCopyEntity[];
}
