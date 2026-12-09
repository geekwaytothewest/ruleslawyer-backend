import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString } from 'class-validator';
import { toBadgeNumberString } from './transfer-badge.dto';

export class ReplaceBadgeDto {
  @ApiProperty({ description: 'Badge number of the lost badge.' })
  @Transform(toBadgeNumberString)
  @IsString()
  @IsNotEmpty()
  fromBadgeNumber: string;

  @ApiProperty({ description: 'Blank badge number taking its place.' })
  @Transform(toBadgeNumberString)
  @IsString()
  @IsNotEmpty()
  toBadgeNumber: string;
}
