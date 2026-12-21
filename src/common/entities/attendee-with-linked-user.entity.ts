import { ApiProperty } from '@nestjs/swagger';
import { AttendeeEntity } from './attendee.entity';
import { UserSummaryEntity } from './user-summary.entity';

// An attendee with the app account linked to it, if any. Used by the admin
// attendee listing (GET /con/:id/attendees) so the editor can show who a badge
// belongs to.
export class AttendeeWithLinkedUserEntity extends AttendeeEntity {
  @ApiProperty({ type: () => UserSummaryEntity, nullable: true })
  user: UserSummaryEntity | null;
}
