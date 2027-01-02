import { ApiProperty } from '@nestjs/swagger';
import { Collection, DrawType } from '@prisma/client';

// Scalar response shape for Collection. See user.entity.ts for the pattern.
export class CollectionEntity implements Collection {
  id: number;
  name: string;
  organizationId: number;
  /** Whether the collection is visible publicly. */
  public: boolean;
  /** Whether copies in this collection may be won as prizes. */
  allowWinning: boolean;
  /** The only type of draw the collection can have; null allows either. */
  @ApiProperty({ enum: DrawType, nullable: true })
  prizeType: DrawType | null;
  archived: boolean;
}
