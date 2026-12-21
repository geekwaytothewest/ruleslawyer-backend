import { ApiProperty } from '@nestjs/swagger';
import { AttendeeEntity } from './attendee.entity';
import { PronounsEntity } from './pronouns.entity';

// The convention a badge is for, identified for display.
export class AttendeeConventionEntity {
  id: number;
  name: string;
}

// One of a user's badges, with the convention it is for and the badge's
// pronouns (null when none are set). Used by GET /user/:id/badges.
export class AttendeeWithConventionEntity extends AttendeeEntity {
  @ApiProperty({ type: () => AttendeeConventionEntity })
  convention: AttendeeConventionEntity;

  @ApiProperty({ type: () => PronounsEntity, nullable: true })
  pronouns: PronounsEntity | null;
}
