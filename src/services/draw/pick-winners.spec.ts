import { DrawPlay, pickDoorPrizeWinners, pickWinners } from './pick-winners';

const copies = (gameId: number, ...ids: number[]) =>
  ids.map((id) => ({ id, gameId }));
const play = (id: number, gameId: number, ...attendeeIds: number[]) =>
  ({ id, gameId, attendeeIds }) as DrawPlay;

describe('pickWinners', () => {
  it('awards each copy to a player of the winning play, once per badge', () => {
    const plays = [
      play(1, 1, 1, 2, 3),
      play(2, 1, 2, 3, 4),
      play(3, 2, 1, 4, 5),
      play(4, 2, 5, 6),
    ];

    for (let i = 0; i < 200; i++) {
      const { wins, unawardedCopyIds } = pickWinners(
        [...copies(1, 10, 11), ...copies(2, 20, 21)],
        plays,
      );

      expect(unawardedCopyIds).toEqual([]);
      expect(new Set(wins.map((w) => w.copyId)).size).toBe(4);
      expect(new Set(wins.map((w) => w.attendeeId)).size).toBe(4);
      for (const win of wins) {
        const from = plays.find((p) => p.id === win.checkOutId);
        expect(from?.attendeeIds).toContain(win.attendeeId);
        expect(from?.gameId).toBe(win.copyId < 20 ? 1 : 2);
      }
    }
  });

  it('picks another player when one on the play has already won', () => {
    const { wins } = pickWinners(copies(1, 10), [play(1, 1, 1, 2)], [1]);

    expect(wins).toEqual([{ copyId: 10, attendeeId: 2, checkOutId: 1 }]);
  });

  it('picks another play when everyone on one has already won', () => {
    const { wins } = pickWinners(
      copies(1, 10),
      [play(1, 1, 1, 2), play(2, 1, 1, 3)],
      [1, 2],
    );

    expect(wins).toEqual([{ copyId: 10, attendeeId: 3, checkOutId: 2 }]);
  });

  it('uses a different play for each copy while it can', () => {
    for (let i = 0; i < 100; i++) {
      const { wins } = pickWinners(copies(1, 10, 11), [
        play(1, 1, 1, 2),
        play(2, 1, 3, 4),
      ]);

      expect(new Set(wins.map((w) => w.checkOutId)).size).toBe(2);
    }
  });

  it('uses a play again rather than leave a copy unawarded', () => {
    const { wins, unawardedCopyIds } = pickWinners(copies(1, 10, 11), [
      play(1, 1, 1, 2),
    ]);

    expect(wins).toHaveLength(2);
    expect(unawardedCopyIds).toEqual([]);
  });

  it('reports copies nobody is left to win', () => {
    const { wins, unawardedCopyIds } = pickWinners(
      [...copies(1, 10, 11), ...copies(2, 20)],
      [play(1, 1, 1)],
    );

    expect(wins).toHaveLength(1);
    expect(unawardedCopyIds).toHaveLength(2);
    expect(unawardedCopyIds).toContain(20);
  });

  it('picks the play before the player', () => {
    // A solo play and a four-player play are equally likely, so the solo
    // player should win half the time rather than one time in five.
    const runs = 10_000;
    let solo = 0;
    for (let i = 0; i < runs; i++) {
      const { wins } = pickWinners(copies(1, 10), [
        play(1, 1, 1),
        play(2, 1, 2, 3, 4, 5),
      ]);
      if (wins[0].attendeeId === 1) {
        solo++;
      }
    }

    expect(solo / runs).toBeGreaterThan(0.45);
    expect(solo / runs).toBeLessThan(0.55);
  });
});

describe('pickDoorPrizeWinners', () => {
  const prizes = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ id: 100 + i }));

  it('gives each copy to a different badge that has not won before', () => {
    for (let i = 0; i < 100; i++) {
      const { wins, unawardedCopyIds } = pickDoorPrizeWinners(
        prizes(3),
        [1, 2, 3, 4, 5],
        [1, 2],
      );

      expect(unawardedCopyIds).toEqual([]);
      expect(wins.map((w) => w.copyId).sort()).toEqual([100, 101, 102]);
      expect(wins.map((w) => w.attendeeId).sort()).toEqual([3, 4, 5]);
      expect(wins.every((w) => w.checkOutId === null)).toBe(true);
    }
  });

  it('reports the copies left when badges run out', () => {
    const { wins, unawardedCopyIds } = pickDoorPrizeWinners(prizes(3), [1]);

    expect(wins).toHaveLength(1);
    expect([...wins.map((w) => w.copyId), ...unawardedCopyIds].sort()).toEqual([
      100, 101, 102,
    ]);
  });

  it('gives every badge the same chance', () => {
    const counts = new Map<number, number>();
    for (let i = 0; i < 10_000; i++) {
      const [win] = pickDoorPrizeWinners(prizes(1), [1, 2, 3, 4]).wins;
      counts.set(win.attendeeId, (counts.get(win.attendeeId) ?? 0) + 1);
    }

    for (const id of [1, 2, 3, 4]) {
      expect((counts.get(id) ?? 0) / 10_000).toBeGreaterThan(0.21);
      expect((counts.get(id) ?? 0) / 10_000).toBeLessThan(0.29);
    }
  });
});
