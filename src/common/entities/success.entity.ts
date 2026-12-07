import { ApiProperty } from '@nestjs/swagger';

export class SuccessEntity {
  @ApiProperty({ example: true })
  success: boolean;
}
