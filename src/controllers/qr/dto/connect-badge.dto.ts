import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString } from 'class-validator';

// Trim strings before validation so whitespace-only input fails @IsNotEmpty and
// padded input still matches the stored attendee. Non-strings pass through
// untouched so @IsString can reject them.
const Trim = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

// Mirrors the fields submitted by the frontend registration-form.
export class ConnectBadgeDto {
  @ApiProperty({
    description: 'Registration code from the QR code URL',
    example: '4WLCDW1RJ7SY',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  qrCode: string;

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
