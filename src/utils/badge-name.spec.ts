import { badgeNamesMatch } from './badge-name';

describe('badgeNamesMatch', () => {
  it.each([
    ['letter case', 'Ada Lovelace', 'ada LOVELACE'],
    ['surrounding whitespace', 'Ada Lovelace ', 'Ada Lovelace'],
    ['repeated inner whitespace', 'Ada  Lovelace', 'Ada Lovelace'],
    ['curly apostrophes', "Pat O'Brien", 'Pat O\u2019Brien'],
    ['curly double quotes', 'Ada "Ace" L', 'Ada \u201CAce\u201D L'],
    ['Unicode composition', 'Zo\u00EB', 'Zoe\u0308'],
  ])('ignores differences in %s', (_label, stored, typed) => {
    expect(badgeNamesMatch(stored, typed)).toBe(true);
  });

  it.each([
    ['Ada Lovelace', 'Ada'],
    ['Zo\u00EB', 'Zoe'],
    ['Ada Lovelace', ''],
  ])('does not match %p with %p', (stored, typed) => {
    expect(badgeNamesMatch(stored, typed)).toBe(false);
  });
});
