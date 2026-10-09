import { describe, expect, it } from 'vitest';
import { SessionStore, type StorageLike, type StoredSession } from '../src/client/participant/lib/store';
import { Api, ApiError, NetworkError } from '../src/client/participant/lib/api';
import { joinCodeFromUrl } from '../src/client/participant/lib/entry';

/** A stand-in for the browser's localStorage, so this runs without a DOM. */
const fakeStorage = (): StorageLike & { dump(): Record<string, string> } => {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
    dump: () => Object.fromEntries(map),
  };
};

const session: StoredSession = {
  sessionId: 'abc123',
  trioId: 't1',
  trioToken: 'tok.sig',
  joinCode: 'QMRT4',
};

describe('the token survives a reload', () => {
  it('reads back what a previous page view wrote', () => {
    const storage = fakeStorage();

    new SessionStore(storage).write(session);
    // A reload is a fresh store over the same storage.
    expect(new SessionStore(storage).read()).toEqual(session);
  });

  it('returns null when nothing has been stored', () => {
    expect(new SessionStore(fakeStorage()).read()).toBeNull();
  });

  it('treats a corrupt or half-written value as absent, rather than crashing', () => {
    const storage = fakeStorage();
    storage.setItem('verification-drill.session', '{not json');
    expect(new SessionStore(storage).read()).toBeNull();

    storage.setItem('verification-drill.session', JSON.stringify({ sessionId: 'x' }));
    expect(new SessionStore(storage).read()).toBeNull();
  });

  it('survives storage that throws, without taking the app down', () => {
    const hostile: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    const store = new SessionStore(hostile);
    expect(() => store.write(session)).not.toThrow();
    expect(store.read()).toBeNull();
    expect(() => store.clear()).not.toThrow();
  });
});

describe('the API client', () => {
  const respond = (status: number, body: unknown): typeof fetch =>
    (async () =>
      new Response(body === undefined ? '' : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      })) as unknown as typeof fetch;

  it('attaches the trio token as a bearer', async () => {
    let seen: Headers | undefined;
    const api = new Api({
      fetchImpl: (async (_input: RequestInfo | URL, init?: RequestInit) => {
        seen = new Headers(init?.headers);
        return new Response(JSON.stringify({ trioId: 't1' }), { status: 200 });
      }) as unknown as typeof fetch,
    });

    api.setToken('tok.sig');
    await api.trioState('t1');
    expect(seen?.get('authorization')).toBe('Bearer tok.sig');
  });

  it('sends no token on the unauthenticated join endpoints', async () => {
    const seen: Array<string | null> = [];
    const api = new Api({
      fetchImpl: (async (_input: RequestInfo | URL, init?: RequestInit) => {
        seen.push(new Headers(init?.headers).get('authorization'));
        return new Response(JSON.stringify({}), { status: 200 });
      }) as unknown as typeof fetch,
    });

    api.setToken('tok.sig');
    await api.sessionByCode('QMRT4');
    await api.enrol('abc', 'Table 4', 'korimako');
    await api.resume('abc', 'QK4M');
    expect(seen).toEqual([null, null, null]);
  });

  it('surfaces {error:{code,message}} as a typed ApiError', async () => {
    const api = new Api({
      fetchImpl: respond(404, { error: { code: 'not_found', message: 'No trio has that resume code.' } }),
    });

    await expect(api.resume('abc', 'ZZZZ')).rejects.toBeInstanceOf(ApiError);
    try {
      await api.resume('abc', 'ZZZZ');
      expect.unreachable('should have thrown');
    } catch (caught) {
      const error = caught as ApiError;
      expect(error.code).toBe('not_found');
      expect(error.status).toBe(404);
      expect(error.message).toBe('No trio has that resume code.');
    }
  });

  it('does not throw a bare string when the body is not the error envelope', async () => {
    const api = new Api({ fetchImpl: respond(500, undefined) });
    try {
      await api.trioState('t1');
      expect.unreachable('should have thrown');
    } catch (caught) {
      expect(caught).toBeInstanceOf(ApiError);
      expect((caught as ApiError).code).toBe('unexpected');
    }
  });

  it('reports a dead network as NetworkError, not as a server code', async () => {
    const api = new Api({
      fetchImpl: (async () => {
        throw new TypeError('Failed to fetch');
      }) as unknown as typeof fetch,
    });
    await expect(api.trioState('t1')).rejects.toBeInstanceOf(NetworkError);
  });
});

describe('resume with a bad code', () => {
  /**
   * The failure that matters: a trio mistypes its code on a device that is already in
   * the round. The error must be visible and the existing session must be untouched.
   */
  it('surfaces the error and leaves the stored session alone', async () => {
    const storage = fakeStorage();
    const store = new SessionStore(storage);
    store.write(session);

    const api = new Api({
      fetchImpl: (async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/by-code/')) {
          return new Response(JSON.stringify({ sessionId: 'abc123', phase: 'live', round: 1 }), { status: 200 });
        }
        return new Response(
          JSON.stringify({ error: { code: 'not_found', message: 'No trio has that resume code.' } }),
          { status: 404 },
        );
      }) as unknown as typeof fetch,
    });

    const found = await api.sessionByCode('QMRT4');
    let message: string | null = null;
    try {
      await api.resume(found.sessionId, 'ZZZZ');
    } catch (caught) {
      message = (caught as ApiError).message;
    }

    expect(message).toBe('No trio has that resume code.');
    expect(store.read()).toEqual(session);
    expect(Object.keys(storage.dump())).toHaveLength(1);
  });
});

describe('arriving from the QR code', () => {
  it('reads the join code out of the URL, upper-cased', () => {
    expect(joinCodeFromUrl('?c=qmrt4')).toBe('QMRT4');
    expect(joinCodeFromUrl('c=QMRT4')).toBe('QMRT4');
    expect(joinCodeFromUrl('?c=QMRT4&other=1')).toBe('QMRT4');
  });

  it('gives an empty string when the code is absent, so the field shows for manual entry', () => {
    expect(joinCodeFromUrl('')).toBe('');
    expect(joinCodeFromUrl('?x=1')).toBe('');
  });
});
