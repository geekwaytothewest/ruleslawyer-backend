interface Entry<T> {
  value: Promise<T>;
  /** Infinity while the value is still loading, so callers share one load. */
  expiresAt: number;
}

/**
 * Keeps loaded values in memory for a few seconds, so many callers asking for
 * the same thing share one load. Each ECS task has its own, so a change can't
 * clear the others' copies: a caller that must see it passes `fresh`.
 *
 * Callers get the same object, and must not change it.
 */
export class ShortCache<T> {
  private readonly entries = new Map<string, Entry<T>>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries: number,
  ) {}

  get(key: string, load: () => Promise<T>, fresh = false): Promise<T> {
    const cached = this.entries.get(key);
    if (cached && !fresh && Date.now() < cached.expiresAt) {
      return cached.value;
    }

    const entry: Entry<T> = { value: load(), expiresAt: Infinity };
    // Deleted first so a reloaded key counts as the newest.
    this.entries.delete(key);
    this.entries.set(key, entry);
    if (this.entries.size > this.maxEntries) {
      this.entries.delete(this.entries.keys().next().value!);
    }

    entry.value.then(
      () => {
        entry.expiresAt = Date.now() + this.ttlMs;
      },
      () => {
        // Don't keep failures. A newer load may have taken the key already.
        if (this.entries.get(key) === entry) {
          this.entries.delete(key);
        }
      },
    );

    return entry.value;
  }
}
