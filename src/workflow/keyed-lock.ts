export type KeyedLock = {
  readonly withLock: <T>(key: string, fn: () => Promise<T>) => Promise<T>;
};

export function createKeyedLock(): KeyedLock {
  const locks = new Map<string, Promise<unknown>>();

  const withLock = <T>(key: string, fn: () => Promise<T>): Promise<T> => {
    const prev = locks.get(key) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    const tracked: Promise<unknown> = next.catch(() => undefined).finally(
      () => {
        if (locks.get(key) === tracked) {
          locks.delete(key);
        }
      },
    );
    locks.set(key, tracked);
    return next;
  };

  return { withLock };
}
