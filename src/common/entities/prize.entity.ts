import { ApiProperty } from '@nestjs/swagger';
import { DrawType } from '@prisma/client';
import { AttendeeConventionEntity } from './attendee-with-convention.entity';
import { GameEntity } from './game.entity';

// The draw a prize was won in.
export class PrizeDrawEntity {
  @ApiProperty({ enum: DrawType })
  type: DrawType;

  @ApiProperty({ type: Date, nullable: true })
  certifiedAt: Date | null;
}

export class PrizeCollectionEntity {
  id: number;
  name: string;
}

// The copy that was won.
export class PrizeCopyEntity {
  id: number;
  barcodeLabel: string;

  @ApiProperty({ type: () => GameEntity })
  game: GameEntity;

  @ApiProperty({ type: () => PrizeCollectionEntity })
  collection: PrizeCollectionEntity;
}

// The user's badge that won, with the convention it is for.
export class PrizeAttendeeEntity {
  badgeNumber: string;

  @ApiProperty({ type: () => AttendeeConventionEntity })
  convention: AttendeeConventionEntity;
}

// A copy one of the user's badges won in a certified draw. Used by
// GET /user/:id/prizes.
export class PrizeEntity {
  id: number;

  @ApiProperty({ type: () => PrizeDrawEntity })
  draw: PrizeDrawEntity;

  @ApiProperty({ type: () => PrizeCopyEntity })
  copy: PrizeCopyEntity;

  @ApiProperty({ type: () => PrizeAttendeeEntity })
  attendee: PrizeAttendeeEntity;
}
