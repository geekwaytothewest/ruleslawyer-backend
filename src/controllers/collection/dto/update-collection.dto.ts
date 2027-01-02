import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DrawType } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';

export class UpdateCollectionDto {
  @ApiProperty()
  @IsString()
  name: string;

  @ApiProperty({
    description: 'Whether copies in this collection can be won as prizes.',
  })
  @IsBoolean()
  allowWinning: boolean;

  @ApiPropertyOptional({
    enum: DrawType,
    nullable: true,
    description:
      "The only type of draw the collection can have; null allows either. Unchanged if omitted, and can't be changed once a draw is certified.",
  })
  @IsOptional()
  @IsEnum(DrawType)
  prizeType?: DrawType | null;
}
