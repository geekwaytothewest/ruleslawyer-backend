import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsPositive, ValidateIf } from 'class-validator';

/**
 * Body of `PUT /con/:id/attendee/:attendeeId/user`: the app account to link to
 * the attendee, or null to unlink it. The key is required, so an empty body
 * can't unlink by accident.
 */
export class LinkAttendeeUserDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Id of the user to link, or null to unlink.',
  })
  @ValidateIf((o: LinkAttendeeUserDto) => o.userId !== null)
  @IsInt()
  @IsPositive()
  userId: number | null;
}
