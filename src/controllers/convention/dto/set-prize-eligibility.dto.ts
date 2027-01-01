import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';

/** Body of `PUT /con/:id/attendee/:attendeeId/prizeEligibility`. */
export class SetPrizeEligibilityDto {
  @ApiProperty({
    description: 'Whether the attendee can win copies in Play and Win draws.',
  })
  @IsBoolean()
  eligibleForPrizes: boolean;
}
