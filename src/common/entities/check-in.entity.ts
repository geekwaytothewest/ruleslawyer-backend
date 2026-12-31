import { ApiProperty } from '@nestjs/swagger';
import { SuccessEntity } from './success.entity';

/** Response of `POST /con/:id/checkIn`. */
export class CheckInEntity extends SuccessEntity {
  @ApiProperty({
    description: 'Name printed on the badge that was checked in',
    example: 'Ada Lovelace',
  })
  badgeName: string;
}
