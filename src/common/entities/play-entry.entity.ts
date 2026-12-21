import { ApiProperty } from '@nestjs/swagger';
import { CheckOutEntity } from './check-out.entity';
import {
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

// One of the user's own checkouts, with what is needed to enter a play for it.
// A play can be entered once the copy is checked in (checkIn set), only once
// (submitted false), and only for a copy in a Play & Win collection
// (copy.collection.allowWinning). Used by GET /user/:id/play/:checkOutId.
export class PlayEntryCheckOutEntity extends CheckOutEntity {
  @ApiProperty({ type: () => CopyWithGameAndCollectionEntity, nullable: true })
  copy: CopyWithGameAndCollectionEntity | null;

  @ApiProperty({ type: () => PlayEntryAttendeeEntity })
  attendee: PlayEntryAttendeeEntity;
}

// An attendee who can be added as a player: other people's attendee records,
// so only the id, badge name, and badge number to tell apart people who share
// a name.
export class PlayerSearchAttendeeEntity {
  id: number;
  badgeName: string;
  badgeNumber: string;
}

// The result of a player search. tooBroad is true when the search matched too
// many attendees to return; attendees is then empty.
export class PlayerSearchResultEntity {
  @ApiProperty({ type: () => PlayerSearchAttendeeEntity, isArray: true })
  attendees: PlayerSearchAttendeeEntity[];

  tooBroad: boolean;
}
