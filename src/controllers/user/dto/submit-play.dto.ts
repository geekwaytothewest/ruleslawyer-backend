import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class SubmitPlayPlayerDto {
  @ApiProperty({
    description: "The player's attendee id, at the checkout's convention.",
  })
  @IsInt()
  attendeeId: number;

  @ApiPropertyOptional({
    nullable: true,
    description: '1-5 rating of the game, or null if unrated.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number | null;

  @ApiProperty({
    description: 'Whether the player wants to be entered to win this copy.',
  })
  @IsBoolean()
  wantToWin: boolean;
}

// The players at the table for a play: POST /user/:id/play/:checkOutId to
// enter it, PUT to replace the players of one already entered.
export class SubmitPlayDto {
  @ApiProperty({ type: [SubmitPlayPlayerDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SubmitPlayPlayerDto)
  players: SubmitPlayPlayerDto[];
}
