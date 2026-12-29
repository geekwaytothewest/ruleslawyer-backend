import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString } from 'class-validator';

// Trim before validation so whitespace-only input fails @IsNotEmpty.
// Non-strings pass through untouched so @IsString can reject them.
const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/** Body of `POST /con/:id/checkIn`, as typed by an attendee at a kiosk. */
export class CheckInAttendeeDto {
  @ApiProperty({
    description:
      'Name as printed on the badge (case and extra spaces are ignored)',
    example: 'Ada Lovelace',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({
    description: 'Full badge number, as stored',
    example: '2610042',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  badgeNumber: string;
}
