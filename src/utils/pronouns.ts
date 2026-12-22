import { Pronouns } from '@prisma/client';

export type PronounsRow = Pick<Pronouns, 'id' | 'pronouns'>;

// Nested relation input for an attendee's pronouns. Assignable to both the
// create and update nested-input types.
export type PronounsRelationInput =
  | { connect: { id: number } }
  | {
      connectOrCreate: {
        where: { pronouns: string };
        create: { pronouns: string };
      };
    };

const fold = (text: string) => text.toLowerCase();

const connectOrCreate = (pronouns: string): PronounsRelationInput => ({
  connectOrCreate: { where: { pronouns }, create: { pronouns } },
});

// Pronouns.pronouns is unique case-sensitively, so a plain connectOrCreate on
// free text makes "She/Her" and "she/her" separate rows. This matches free
// text against existing rows case-insensitively instead: a row with the exact
// spelling wins, else the oldest case variant. Text with no match falls back
// to connectOrCreate on the text as given, and that spelling is remembered so
// later case variants in the same batch reuse it rather than adding a row.
export class PronounsMatcher {
  private readonly rows = new Map<string, PronounsRow[]>();
  private readonly pending = new Map<string, string>();

  constructor(existing: PronounsRow[]) {
    for (const row of [...existing].sort((a, b) => a.id - b.id)) {
      const key = fold(row.pronouns);
      this.rows.set(key, [...(this.rows.get(key) ?? []), row]);
    }
  }

  relationInput(text: string): PronounsRelationInput {
    const key = fold(text);
    const candidates = this.rows.get(key);
    if (candidates) {
      const match =
        candidates.find((row) => row.pronouns === text) ?? candidates[0];
      return { connect: { id: match.id } };
    }

    const spelling = this.pending.get(key) ?? text;
    this.pending.set(key, spelling);
    return connectOrCreate(spelling);
  }
}
