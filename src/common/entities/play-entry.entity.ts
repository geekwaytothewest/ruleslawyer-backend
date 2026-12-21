import { ApiProperty } from '@nestjs/swagger';
import { CheckOutEntity } from './check-out.entity';
import { CollectionEntity } from './collection.entity';
import {
  CopyWithGameEntity,
  PlayConventionEntity,
} from './check-outs-and-plays.entity';

// A borrowed copy with its game and its collection. The collection says whether
// a play of this copy counts toward Play & Win (allowWinning).
export class CopyWithGameAndCollectionEntity extends CopyWithGameEntity {
  @ApiProperty({ type: () => CollectionEntity })
  collection: CollectionEntity;
}

// The user's own badge on the checkout: who they are at the table, and which
// convention the play is entered for.
export class PlayEntryAttendeeEntity {
  id: number;
  badgeName: string;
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
// so only the id and badge name.
export class PlayerSearchAttendeeEntity {
  id: number;
  badgeName: string;
}

// The result of a player search. tooBroad is true when the search matched too
// many attendees to return; attendees is then empty.
export class PlayerSearchResultEntity {
  @ApiProperty({ type: () => PlayerSearchAttendeeEntity, isArray: true })
  attendees: PlayerSearchAttendeeEntity[];

  tooBroad: boolean;
}
