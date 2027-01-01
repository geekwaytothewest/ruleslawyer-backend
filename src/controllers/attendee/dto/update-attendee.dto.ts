import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  ValidateIf,
} from 'class-validator';

/**
 * The attendee fields admins may edit through `PUT /attendee/:id`.
 *
 * This is an allowlist: the route's ValidationPipe rejects any other property.
 * Relations (convention, user, copies won, checkouts, prize-entry players)
 * and status flags (eligibleForPrizes, lostBadge, registrationCode, ...) are
 * deliberately absent — they have dedicated flows (badge transfer/replacement,
 * QR claim, check-out, prize entry) with their own checks, and accepting them
 * here let a caller bypass those checks with nested Prisma writes. checkedIn is
 * the exception, as admins check attendees in by hand.
 *
 * Every field is optional so a caller can patch a subset.
 */
export class UpdateAttendeeDto {
  @ApiPropertyOptional({ description: 'Display name printed on the badge.' })
  @IsOptional()
  @IsString()
  badgeName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  badgeFirstName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  badgeLastName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  legalName?: string;

  @ApiPropertyOptional({
    description:
      'Convention-local badge number (unique within the convention).',
  })
  @IsOptional()
  @IsString()
  badgeNumber?: string;

  @ApiPropertyOptional({
    description:
      'Scannable barcode encoded on the badge (unique within the convention).',
  })
  @IsOptional()
  @IsString()
  barcode?: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Pronouns id, or null to clear.',
  })
  @IsOptional()
  @IsInt()
  pronounsId?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Contact email; null or an empty string clears it.',
  })
  @IsOptional()
  // The dashboard sends '' when the field is cleared.
  @ValidateIf((o: UpdateAttendeeDto) => o.email !== '')
  @IsEmail()
  email?: string | null;

  @ApiPropertyOptional({
    description:
      'Whether the attendee has checked in / arrived. Needed to win door prizes.',
  })
  @IsOptional()
  @IsBoolean()
  checkedIn?: boolean;

  @ApiPropertyOptional({
    description:
      "True stops Tabletop.Events syncs from changing this attendee. Can't be undone here.",
  })
  @IsOptional()
  @IsBoolean()
  disconnectTte?: boolean;
}
