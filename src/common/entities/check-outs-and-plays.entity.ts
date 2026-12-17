import { ApiProperty } from '@nestjs/swagger';
import { CheckOutEntity } from './check-out.entity';
import { CopyEntity } from './copy.entity';
import { GameEntity } from './game.entity';
import { PlayerEntity } from './player.entity';

// A Copy with its game, as included on a user's checkouts.
export class CopyWithGameEntity extends CopyEntity {
  @ApiProperty({ type: () => GameEntity })
  game: GameEntity;
}

// A CheckOut with its borrowed copy and that copy's game. copy is null when the
// checkout has no copy linked (CheckOut.copyId is optional).
export class CheckOutWithCopyEntity extends CheckOutEntity {
  @ApiProperty({ type: () => CopyWithGameEntity, nullable: true })
  copy: CopyWithGameEntity | null;
}

// A user's library history across all of their badges (attendee records):
// every checkout, newest first, and every play they were recorded as a player
// in. Used by GET /user/:id/checkOutsAndPlays.
export class CheckOutsAndPlaysEntity {
  @ApiProperty({ type: () => CheckOutWithCopyEntity, isArray: true })
  checkOuts: CheckOutWithCopyEntity[];

  @ApiProperty({ type: () => PlayerEntity, isArray: true })
  plays: PlayerEntity[];
}
