import { randomInt } from 'crypto';

export type DrawCopy = { id: number; gameId: number };
export type DrawPlay = { id: number; gameId: number; attendeeIds: number[] };
export type PickedWin = {
  copyId: number;
  attendeeId: number;
  /** The play it was won from, or null for a door prize. */
  checkOutId: number | null;
};

/** A random integer from 0 up to, but not including, max. */
export type RandomInt = (max: number) => number;

function shuffle<T>(items: readonly T[], random: RandomInt): T[] {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

/**
 * The "old school" Play and Win pick: for each copy, pick a random play of its
 * game, then a random player from that play. Plays count per game, so every
 * copy of a game draws from the same plays.
 *
 * Someone who has already won is passed over for another player on the play,
 * and a play whose players have all won is passed over for another play. A
 * play that has produced a winner is used again only when no other play of the
 * game has anyone left to win.
 *
 * Copies are awarded in random order, since the later ones have fewer people
 * left to win them. Those with nobody left are returned as unawarded.
 */
export function pickWinners(
  copies: readonly DrawCopy[],
  plays: readonly DrawPlay[],
  previousWinnerIds: Iterable<number> = [],
  random: RandomInt = (max) => randomInt(max),
): { wins: PickedWin[]; unawardedCopyIds: number[] } {
  const won = new Set(previousWinnerIds);
  const usedPlayIds = new Set<number>();
  const wins: PickedWin[] = [];
  const unawardedCopyIds: number[] = [];

  const playsByGame = new Map<number, DrawPlay[]>();
  for (const play of plays) {
    const gamePlays = playsByGame.get(play.gameId);
    if (gamePlays) {
      gamePlays.push(play);
    } else {
      playsByGame.set(play.gameId, [play]);
    }
  }

  for (const copy of shuffle(copies, random)) {
    const candidates = (playsByGame.get(copy.gameId) ?? [])
      .map((play) => ({
        id: play.id,
        eligible: play.attendeeIds.filter((id) => !won.has(id)),
      }))
      .filter((play) => play.eligible.length > 0);
    const unused = candidates.filter((play) => !usedPlayIds.has(play.id));
    const pool = unused.length > 0 ? unused : candidates;

    if (pool.length === 0) {
      unawardedCopyIds.push(copy.id);
      continue;
    }

    const play = pool[random(pool.length)];
    const attendeeId = play.eligible[random(play.eligible.length)];

    won.add(attendeeId);
    usedPlayIds.add(play.id);
    wins.push({ copyId: copy.id, attendeeId, checkOutId: play.id });
  }

  return { wins, unawardedCopyIds };
}

/**
 * Door prizes: give each copy to a random badge, at most one per badge. If
 * there are more copies than badges, which copies go unawarded is random too.
 */
export function pickDoorPrizeWinners(
  copies: readonly { id: number }[],
  attendeeIds: Iterable<number>,
  previousWinnerIds: Iterable<number> = [],
  random: RandomInt = (max) => randomInt(max),
): { wins: PickedWin[]; unawardedCopyIds: number[] } {
  const won = new Set(previousWinnerIds);
  const badges = shuffle(
    [...new Set(attendeeIds)].filter((id) => !won.has(id)),
    random,
  );
  const prizes = shuffle(copies, random);

  return {
    wins: prizes.slice(0, badges.length).map((copy, i) => ({
      copyId: copy.id,
      attendeeId: badges[i],
      checkOutId: null,
    })),
    unawardedCopyIds: prizes.slice(badges.length).map((copy) => copy.id),
  };
}
