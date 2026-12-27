/**
 * Whether two badge names are the same apart from differences a person can't
 * see on a printed badge or that a phone keyboard introduces: letter case,
 * extra whitespace, curly vs straight quotes, and Unicode composition.
 */
export function badgeNamesMatch(a: string, b: string): boolean {
  return normalizeBadgeName(a) === normalizeBadgeName(b);
}

function normalizeBadgeName(name: string): string {
  return name
    .normalize('NFKC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
