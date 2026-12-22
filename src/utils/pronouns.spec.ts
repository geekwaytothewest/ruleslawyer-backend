import { PronounsMatcher } from './pronouns';

describe('PronounsMatcher', () => {
  it('connects to an existing row regardless of case', () => {
    const matcher = new PronounsMatcher([{ id: 3, pronouns: 'She/Her' }]);

    expect(matcher.relationInput('she/her')).toEqual({ connect: { id: 3 } });
    expect(matcher.relationInput('SHE/HER')).toEqual({ connect: { id: 3 } });
  });

  it('prefers the exact spelling when case variants already exist', () => {
    const matcher = new PronounsMatcher([
      { id: 9, pronouns: 'she/her' },
      { id: 2, pronouns: 'She/Her' },
    ]);

    expect(matcher.relationInput('she/her')).toEqual({ connect: { id: 9 } });
    expect(matcher.relationInput('She/Her')).toEqual({ connect: { id: 2 } });
  });

  it('falls back to the oldest case variant when none is exact', () => {
    const matcher = new PronounsMatcher([
      { id: 9, pronouns: 'she/her' },
      { id: 2, pronouns: 'She/Her' },
    ]);

    expect(matcher.relationInput('SHE/HER')).toEqual({ connect: { id: 2 } });
  });

  it('creates unknown pronouns with the text as given', () => {
    const matcher = new PronounsMatcher([{ id: 1, pronouns: 'he/him' }]);

    expect(matcher.relationInput('Xe/Xem')).toEqual({
      connectOrCreate: {
        where: { pronouns: 'Xe/Xem' },
        create: { pronouns: 'Xe/Xem' },
      },
    });
  });

  it('reuses the first spelling of new pronouns for later case variants', () => {
    const matcher = new PronounsMatcher([]);

    matcher.relationInput('they/them');
    expect(matcher.relationInput('They/Them')).toEqual({
      connectOrCreate: {
        where: { pronouns: 'they/them' },
        create: { pronouns: 'they/them' },
      },
    });
  });
});
