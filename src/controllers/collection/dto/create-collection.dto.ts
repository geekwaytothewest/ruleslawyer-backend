import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DrawType } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';

export class CreateCollectionDto {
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
      'The only type of draw the collection can have; null allows either.',
  })
  @IsOptional()
  @IsEnum(DrawType)
  prizeType?: DrawType | null;
}
