/**
 * What survives a reload: the session, the group, and the group's bearer token.
 *
 * The device is shared by three people and may be closed, refreshed or handed over
 * mid-round, so the token has to outlive the page. It is scoped to one group in one
 * session and expires with the session, which is what makes localStorage acceptable
 * here rather than merely convenient.
 *
 * Storage is injected so this is testable without a DOM, and so a device with storage
 * disabled degrades to "works until you refresh" instead of failing to load.
 */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StoredSession {
  sessionId: string;
  trioId: string;
  trioToken: string;
  /** Kept so a reload can re-derive the session without another lookup. */
  joinCode: string | null;
}

const KEY = 'verification-drill.session';

/** A no-op store, for private browsing or storage-blocked devices. */
const memoryStorage = (): StorageLike => {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
  };
};

/**
 * Reached through globalThis rather than the DOM lib, so this module compiles and runs
 * in a worker or a test as readily as in a browser.
 */
const defaultStorage = (): StorageLike => {
  const candidate = (globalThis as { localStorage?: StorageLike }).localStorage;
  if (!candidate) return memoryStorage();
  try {
    const probe = '__vd__';
    candidate.setItem(probe, '1');
    candidate.removeItem(probe);
    return candidate;
  } catch {
    // Private browsing, or site data blocked. Degrade to "works until you refresh".
    return memoryStorage();
  }
};

export class SessionStore {
  private readonly storage: StorageLike;

  constructor(storage?: StorageLike) {
    this.storage = storage ?? defaultStorage();
  }

  read(): StoredSession | null {
    let raw: string | null;
    try {
      raw = this.storage.getItem(KEY);
    } catch {
      return null;
    }
    if (!raw) return null;

    try {
      const parsed = JSON.parse(raw) as Partial<StoredSession>;
      if (
        typeof parsed.sessionId !== 'string' ||
        typeof parsed.trioId !== 'string' ||
        typeof parsed.trioToken !== 'string'
      ) {
        return null;
      }
      return {
        sessionId: parsed.sessionId,
        trioId: parsed.trioId,
        trioToken: parsed.trioToken,
        joinCode: typeof parsed.joinCode === 'string' ? parsed.joinCode : null,
      };
    } catch {
      // Corrupt or half-written value: treat as absent rather than crashing the app.
      return null;
    }
  }

  write(session: StoredSession): void {
    try {
      this.storage.setItem(KEY, JSON.stringify(session));
    } catch {
      // Storage full or blocked. The session still works for this page view.
    }
  }

  clear(): void {
    try {
      this.storage.removeItem(KEY);
    } catch {
      // Nothing to do.
    }
  }
}
