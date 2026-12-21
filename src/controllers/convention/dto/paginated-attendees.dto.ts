import { ApiProperty } from '@nestjs/swagger';
import { AttendeeWithLinkedUserEntity } from '../../../common/entities/attendee-with-linked-user.entity';

// Response shape for the paginated `:id/attendees` listing. Each item is an
// attendee with its pronouns, badge type, and linked user (id, email, name).
export class PaginatedAttendeesDto {
  @ApiProperty({ type: AttendeeWithLinkedUserEntity, isArray: true })
  data: AttendeeWithLinkedUserEntity[];

  @ApiProperty({
    description: 'Total attendees matching the query (across all pages).',
  })
  total: number;

  @ApiProperty({ description: '1-based page number returned.' })
  page: number;

  @ApiProperty()
  pageSize: number;

  @ApiProperty()
  totalPages: number;

  @ApiProperty()
  hasMore: boolean;
}
