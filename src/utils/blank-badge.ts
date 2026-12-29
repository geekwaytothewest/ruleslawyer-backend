/**
 * How the names of spare badges start. They are attendee rows that belong to
 * nobody until one replaces a lost badge.
 */
export const BLANK_BADGE_PREFIXES = ['Attendee Blank', 'Blank Vendor'];

export function isBlankBadge(badgeName: string): boolean {
  return BLANK_BADGE_PREFIXES.some((prefix) => badgeName.startsWith(prefix));
}
