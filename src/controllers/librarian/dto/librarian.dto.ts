import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class SearchCopiesDto {
  @ApiProperty({
    description: 'Part of a game name, or the ID or barcode of a copy.',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  search: string;
}

export class CheckOutCopyDto {
  @ApiProperty({ description: "The attendee's badge barcode or number." })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  badge: string;

  @ApiProperty({
    required: false,
    default: false,
    description:
      'Check the copy out even if the attendee already has a game out.',
  })
  @IsOptional()
  @IsBoolean()
  overrideLimit?: boolean;
}
