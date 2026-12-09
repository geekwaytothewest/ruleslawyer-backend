import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateIf,
} from 'class-validator';

// Badge numbers are strings in the DB, but some dashboard clients send them as
// numbers. Coerce so either works; anything else fails validation.
export const toBadgeNumberString = ({ value }: { value: unknown }) =>
  typeof value === 'number' ? String(value) : value;

export class TransferBadgeDto {
  @ApiProperty({ description: 'Badge number being transferred.' })
  @Transform(toBadgeNumberString)
  @IsString()
  @IsNotEmpty()
  fromBadgeNumber: string;

  @ApiProperty({ description: 'Display name for the new badge holder.' })
  @IsString()
  newBadgeName: string;

  @ApiProperty()
  @IsString()
  newBadgeFirstName: string;

  @ApiProperty()
  @IsString()
  newBadgeLastName: string;

  @ApiProperty()
  @IsString()
  newBadgeLegalName: string;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Existing pronouns id; null or omitted for "Prefer Not To Say".',
  })
  @IsOptional()
  @IsInt()
  newBadgePronounsId?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'New holder email; null or empty clears it.',
  })
  @IsOptional()
  @ValidateIf((o) => o.newBadgeEmail !== '')
  @IsEmail()
  newBadgeEmail?: string | null;
}
