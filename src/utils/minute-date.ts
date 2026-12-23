import { Prisma } from '@prisma/client';

// Start and end times are set to the minute, but the dashboard's date pickers
// send the current seconds and milliseconds along with the chosen time.

/**
 * The same instant with its seconds and milliseconds set to zero. A value that
 * isn't a valid date is returned unchanged, so Prisma rejects it as before.
 */
export function truncateToMinute(value: Date | string): Date | string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  date.setUTCSeconds(0, 0);
  return date;
}

type DateUpdate =
  Date | string | Prisma.DateTimeFieldUpdateOperationsInput | undefined;

function truncateDateUpdate(value: DateUpdate): DateUpdate {
  if (value === undefined) {
    return value;
  }

  if (typeof value === 'string' || value instanceof Date) {
    return truncateToMinute(value);
  }

  return value.set === undefined
    ? value
    : { ...value, set: truncateToMinute(value.set) };
}

/**
 * A copy of the data with seconds and milliseconds dropped from startDate and
 * endDate. Fields that aren't present are left out.
 */
export function withMinuteStartEnd<
  T extends { startDate?: DateUpdate; endDate?: DateUpdate },
>(data: T): T {
  const result = { ...data };

  if (data.startDate !== undefined) {
    result.startDate = truncateDateUpdate(data.startDate) as T['startDate'];
  }

  if (data.endDate !== undefined) {
    result.endDate = truncateDateUpdate(data.endDate) as T['endDate'];
  }

  return result;
}
