import { ShortCache } from './short-cache';

describe('ShortCache', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('reuses a value until it expires', async () => {
    const cache = new ShortCache<number>(10_000, 5);
    const load = jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);

    expect(await cache.get('a', load)).toBe(1);
    jest.advanceTimersByTime(9_999);
    expect(await cache.get('a', load)).toBe(1);
    jest.advanceTimersByTime(1);
    expect(await cache.get('a', load)).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('shares a load that is still running, however long it takes', async () => {
    const cache = new ShortCache<number>(10_000, 5);
    let finish!: (value: number) => void;
    const load = jest.fn(() => new Promise<number>((r) => (finish = r)));

    const first = cache.get('a', load);
    jest.advanceTimersByTime(60_000);
    const second = cache.get('a', load);
    finish(1);

    expect(await Promise.all([first, second])).toEqual([1, 1]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reloads when asked for a fresh value, and keeps that one', async () => {
    const cache = new ShortCache<number>(10_000, 5);
    await cache.get('a', async () => 1);

    expect(await cache.get('a', async () => 2, true)).toBe(2);
    expect(await cache.get('a', async () => 3)).toBe(2);
  });

  it('does not keep a failure', async () => {
    const cache = new ShortCache<number>(10_000, 5);
    await expect(
      cache.get('a', () => Promise.reject(new Error('down'))),
    ).rejects.toThrow('down');

    expect(await cache.get('a', async () => 1)).toBe(1);
  });

  it('drops the oldest entry once full', async () => {
    const cache = new ShortCache<number>(10_000, 2);
    for (const key of ['a', 'b', 'c']) {
      await cache.get(key, async () => 1);
    }

    expect(await cache.get('c', async () => 2)).toBe(1);
    expect(await cache.get('a', async () => 2)).toBe(2);
  });
});
