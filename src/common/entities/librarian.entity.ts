import { ApiProperty } from '@nestjs/swagger';

// Response shapes of the /librarian routes. Borrowers are other people's
// attendee records, so only what the library desk shows is included.

export class LibrarianAttendeeEntity {
  id: number;
  badgeName: string;
  badgeNumber: string;
}

export class LibrarianNamedEntity {
  id: number;
  name: string;
}

export class LibrarianGameEntity extends LibrarianNamedEntity {
  /** Changes when the cover art may have. */
  @ApiProperty({ type: Date, nullable: true })
  lastBGGSync: Date | null;
}

export class LibrarianCopySummaryEntity {
  id: number;
  barcodeLabel: string;

  @ApiProperty({ type: () => LibrarianGameEntity })
  game: LibrarianGameEntity;

  @ApiProperty({ type: () => LibrarianNamedEntity })
  collection: LibrarianNamedEntity;
}

export class LibrarianOpenCheckOutEntity {
  id: number;
  checkOut: Date;

  @ApiProperty({ type: () => LibrarianAttendeeEntity })
  attendee: LibrarianAttendeeEntity;
}

export class LibrarianCopyEntity extends LibrarianCopySummaryEntity {
  /** The checkout the copy is out on; empty while it is in the library. */
  @ApiProperty({ type: () => LibrarianOpenCheckOutEntity, isArray: true })
  checkOuts: LibrarianOpenCheckOutEntity[];
}

export class LibrarianCheckOutEntity extends LibrarianOpenCheckOutEntity {
  /** Return timestamp; null while the copy is still out. */
  @ApiProperty({ type: Date, nullable: true })
  checkIn: Date | null;

  @ApiProperty({ type: () => LibrarianCopySummaryEntity, nullable: true })
  copy: LibrarianCopySummaryEntity | null;
}
