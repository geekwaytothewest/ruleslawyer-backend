import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, ValidateIf } from 'class-validator';

// Trim before validation so whitespace-only input fails @IsNotEmpty.
// Non-strings pass through untouched so @IsString can reject them.
const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

/**
 * Body of `POST /con/:id/checkIn`: the badge number an attendee typed at a
 * kiosk, or the code from the badge they scanned. The code wins if both are sent.
 */
export class CheckInAttendeeDto {
  @ApiPropertyOptional({
    description: 'Full badge number, as stored. Required without a qrCode.',
    example: '2610042',
  })
  @ValidateIf(({ qrCode }) => qrCode === undefined)
  @Trim()
  @IsString()
  @IsNotEmpty()
  badgeNumber?: string;

  @ApiPropertyOptional({
    description: "Code from the end of the badge's QR code URL",
    example: 'A1B2C3D4E5F6',
  })
  @ValidateIf(({ qrCode }) => qrCode !== undefined)
  @Trim()
  @IsString()
  @IsNotEmpty()
  qrCode?: string;
}
