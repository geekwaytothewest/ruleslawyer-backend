import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DrawType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export class DrawOptionsDto {
  @ApiPropertyOptional({
    enum: DrawType,
    default: DrawType.PLAY_AND_WIN,
    description:
      "PLAY_AND_WIN picks a play of each copy's game, then one of its players. DOOR_PRIZES gives each copy to a random badge that is checked in.",
  })
  @IsOptional()
  @IsEnum(DrawType)
  type?: DrawType;

  @ApiPropertyOptional({
    default: false,
    description:
      'DOOR_PRIZES only: enter just geek guides rather than everyone checked in.',
  })
  @IsOptional()
  // The summary takes this as a query parameter, so as text.
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  geekGuidesOnly?: boolean;

  @ApiPropertyOptional({
    default: false,
    description:
      'DOOR_PRIZES only: leave out attendees who have won a door prize from another collection at this convention. Refused while any of those draws is not certified.',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  onePerConvention?: boolean;

  @ApiPropertyOptional({
    description:
      'PLAY_AND_WIN only: shortest play that counts, in minutes. No limit if omitted.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minDuration?: number;

  @ApiPropertyOptional({
    description:
      'PLAY_AND_WIN only: longest play that counts, in minutes. No limit if omitted.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maxDuration?: number;
}

export class RedrawDto extends DrawOptionsDto {
  @ApiProperty({ description: 'Why the draw is being replaced.' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  reason: string;

  @ApiProperty({ description: 'The uncertified draw to replace.' })
  @IsInt()
  drawId: number;
}

export class CertifyDrawDto {
  @ApiProperty({ description: 'The draw to certify.' })
  @IsInt()
  drawId: number;
}
