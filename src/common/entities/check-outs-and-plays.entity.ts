import { ApiProperty } from '@nestjs/swagger';
import { CheckOutEntity } from './check-out.entity';
import { CollectionEntity } from './collection.entity';
import { CopyEntity } from './copy.entity';
import { GameEntity } from './game.entity';
import { PlayerEntity } from './player.entity';

// A Copy with its game, as included on a user's checkouts.
export class CopyWithGameEntity extends CopyEntity {
  @ApiProperty({ type: () => GameEntity })
  game: GameEntity;
}

// A Copy with its game and its collection. The collection says whether a play
// of this copy counts toward Play and Win (allowWinning).
export class CopyWithGameAndCollectionEntity extends CopyWithGameEntity {
  @ApiProperty({ type: () => CollectionEntity })
  collection: CollectionEntity;
}

// A CheckOut with its borrowed copy and that copy's game and collection. copy
// is null when the checkout has no copy linked (CheckOut.copyId is optional).
export class CheckOutWithCopyEntity extends CheckOutEntity {
  @ApiProperty({ type: () => CopyWithGameAndCollectionEntity, nullable: true })
  copy: CopyWithGameAndCollectionEntity | null;
}

// The only attendee fields exposed for a play's borrower and players: these are other
// people's attendee records, so legal name, email, barcode, etc. stay out.
export class PlayerAttendeeEntity {
  id: number;
  badgeName: string;
}

// One player at a play's table, with their badge name.
export class PlayerWithAttendeeEntity extends PlayerEntity {
  @ApiProperty({ type: () => PlayerAttendeeEntity })
  attendee: PlayerAttendeeEntity;
}

// A play's session: the checkout, who checked it out, its copy and game, and
// every player recorded. The borrower need not be one of the players.
export class CheckOutWithCopyAndPlayersEntity extends CheckOutWithCopyEntity {
  @ApiProperty({ type: () => PlayerAttendeeEntity })
  attendee: PlayerAttendeeEntity;

  @ApiProperty({ type: () => PlayerWithAttendeeEntity, isArray: true })
  players: PlayerWithAttendeeEntity[];
}

// The convention a play or checkout was at, identified for grouping and
// display. playAndWinOpen says whether plays there can still be entered or
// edited.
export class PlayConventionEntity {
  id: number;
  name: string;
  playAndWinOpen: boolean;
}

// The user's own badge on a play or checkout, reduced to the convention it
// was for.
export class PlayAttendeeEntity {
  @ApiProperty({ type: () => PlayConventionEntity })
  convention: PlayConventionEntity;
}

// One of the user's checkouts, with the convention it was at (via their badge).
export class UserCheckOutEntity extends CheckOutWithCopyEntity {
  @ApiProperty({ type: () => PlayAttendeeEntity })
  attendee: PlayAttendeeEntity;
}

// The user's own Player row for a play, with the convention it was at and the
// session it belongs to.
export class PlayWithCheckOutEntity extends PlayerEntity {
  @ApiProperty({ type: () => PlayAttendeeEntity })
  attendee: PlayAttendeeEntity;

  @ApiProperty({ type: () => CheckOutWithCopyAndPlayersEntity })
  checkOut: CheckOutWithCopyAndPlayersEntity;
}

// A user's library history across all of their badges (attendee records):
// every checkout and every play they were recorded as a player in, both newest
// first, each copy with its game and collection and each with its convention.
// Used by GET /user/:id/checkOutsAndPlays.
export class CheckOutsAndPlaysEntity {
  @ApiProperty({ type: () => UserCheckOutEntity, isArray: true })
  checkOuts: UserCheckOutEntity[];

  @ApiProperty({ type: () => PlayWithCheckOutEntity, isArray: true })
  plays: PlayWithCheckOutEntity[];
}
