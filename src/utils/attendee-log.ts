import { Prisma } from '@prisma/client';

// Attendee rows hold legal names, emails and the registration code that
// claims a badge, so attendee logs carry these identifiers and nothing else.
const LOGGABLE_IDS = [
  'id',
  'conventionId',
  'badgeNumber',
  'tteBadgeNumber',
  'barcode',
  'userId',
];

/**
 * The identifiers in an attendee create input or where clause, for logging,
 * e.g. `id=4, conventionId=2, badgeNumber=101`. Compound unique keys such as
 * `conventionId_badgeNumber` are read too. Every other value is left out.
 */
export function attendeeLogIds(input: unknown): string {
  if (!input || typeof input !== 'object') {
    return 'no ids';
  }

  const ids: Record<string, unknown> = {};
  const conventionId = (input as any).convention?.connect?.id;

  if (conventionId !== undefined) {
    ids.conventionId = conventionId;
  }

  for (const [key, value] of Object.entries(input)) {
    if (key.includes('_') && value && typeof value === 'object') {
      for (const [innerKey, innerValue] of Object.entries(value)) {
        if (LOGGABLE_IDS.includes(innerKey)) {
          ids[innerKey] = innerValue;
        }
      }
    } else if (LOGGABLE_IDS.includes(key)) {
      ids[key] = value;
    }
  }

  const parts = Object.entries(ids)
    .filter(
      ([, value]) =>
        value === null ||
        typeof value === 'string' ||
        typeof value === 'number',
    )
    .map(([key, value]) => `${key}=${value}`);

  return parts.length > 0 ? parts.join(', ') : 'no ids';
}

/** The names of the fields an update sets, without their values. */
export function changedFields(data: unknown): string {
  const keys = data && typeof data === 'object' ? Object.keys(data) : [];

  return keys.length > 0 ? keys.join(',') : 'none';
}

/**
 * An error, for logging. Prisma validation errors print the query's arguments,
 * attendee data included, so only their type is kept. Known request errors
 * keep their code.
 */
export function loggableError(ex: unknown): string {
  if (ex instanceof Prisma.PrismaClientValidationError) {
    return ex.name;
  }

  if (ex instanceof Prisma.PrismaClientKnownRequestError) {
    return `${ex.name} ${ex.code}`;
  }

  return String(ex);
}
