import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { backoffFor, connectRealtime, type RealtimeSocket, type RealtimeStatus } from '../../src/client/shared/realtime';

/** A socket a test drives by hand. */
class FakeSocket implements RealtimeSocket {
  static last: FakeSocket | null = null;
  static built = 0;
  closed = false;
  private readonly listeners = new Map<string, Array<(event: unknown) => void>>();

  constructor() {
    FakeSocket.last = this;
    FakeSocket.built += 1;
  }

  addEventListener(type: string, listener: (event: unknown) => void): void {
    const existing = this.listeners.get(type) ?? [];
    this.listeners.set(type, [...existing, listener]);
  }

  close(): void {
    this.closed = true;
  }

  fire(type: string, event: unknown = {}): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

const setup = (over: { fetchState?: () => Promise<string>; socketUrl?: () => string | null } = {}) => {
  const states: string[] = [];
  const statuses: RealtimeStatus[] = [];
  let fetches = 0;

  const realtime = connectRealtime<string>({
    socketUrl: over.socketUrl ?? (() => '/socket?token=t'),
    fetchState:
      over.fetchState ??
      (async () => {
        fetches += 1;
        return `state-${fetches}`;
      }),
    onState: (state) => states.push(state),
    onStatus: (status) => statuses.push(status),
    socketFactory: () => new FakeSocket(),
  });

  return { realtime, states, statuses, fetchCount: () => fetches };
};

beforeEach(() => {
  FakeSocket.last = null;
  FakeSocket.built = 0;
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('the socket replaces polling', () => {
  it('fetches once on connect and goes live on open', async () => {
    const { statuses, fetchCount } = setup();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchCount()).toBe(1);

    FakeSocket.last!.fire('open');
    await vi.advanceTimersByTimeAsync(0);

    expect(statuses).toContain('live');
    expect(fetchCount()).toBe(2); // the on-open re-fetch
  });

  it('re-fetches state on every event rather than patching locally', async () => {
    const { fetchCount } = setup();
    FakeSocket.last!.fire('open');
    await vi.advanceTimersByTimeAsync(0);
    const before = fetchCount();

    FakeSocket.last!.fire('message', { data: JSON.stringify({ type: 'phase_changed', phase: 'live', round: 1 }) });
    await vi.advanceTimersByTimeAsync(0);

    expect(fetchCount()).toBe(before + 1);
  });

  it('ignores a pong without fetching', async () => {
    const { fetchCount } = setup();
    FakeSocket.last!.fire('open');
    await vi.advanceTimersByTimeAsync(0);
    const before = fetchCount();

    FakeSocket.last!.fire('message', { data: 'pong' });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchCount()).toBe(before);
  });

  it('stops polling once the socket is live', async () => {
    const { fetchCount } = setup();
    FakeSocket.last!.fire('open');
    await vi.advanceTimersByTimeAsync(0);
    const settled = fetchCount();

    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchCount()).toBe(settled);
  });
});

describe('a device that slept through an event', () => {
  it('re-fetches on reconnect rather than assuming it missed nothing', async () => {
    const seen: string[] = [];
    let phase = 'lobby';
    const realtime = connectRealtime<string>({
      socketUrl: () => '/socket?token=t',
      fetchState: async () => phase,
      onState: (state) => seen.push(state),
      socketFactory: () => new FakeSocket(),
    });

    FakeSocket.last!.fire('open');
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toContain('lobby');

    // The connection drops. While it is down the presenter starts the round, so the
    // phase_changed event is never delivered to this device.
    FakeSocket.last!.fire('close');
    phase = 'live';
    await vi.advanceTimersByTimeAsync(600);

    FakeSocket.last!.fire('open');
    await vi.advanceTimersByTimeAsync(0);

    // It lands on the right screen because it asked, not because it was told.
    expect(seen[seen.length - 1]).toBe('live');
    realtime.stop();
  });

  it('shows a quiet indicator while it is not live', async () => {
    const { statuses } = setup();
    FakeSocket.last!.fire('open');
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses[statuses.length - 1]).toBe('live');

    FakeSocket.last!.fire('close');
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses[statuses.length - 1]).toBe('offline');
  });
});

describe('when the socket will not open at all', () => {
  it('keeps fetching on an interval so the drill still runs', async () => {
    const { fetchCount } = setup();
    await vi.advanceTimersByTimeAsync(0);
    const initial = fetchCount();

    // No 'open' ever fires — a blocked WebSocket on venue wifi.
    await vi.advanceTimersByTimeAsync(6100);
    expect(fetchCount()).toBeGreaterThan(initial + 1);
  });

  it('survives a socket constructor that throws', async () => {
    let fetches = 0;
    const realtime = connectRealtime<string>({
      socketUrl: () => '/socket?token=t',
      fetchState: async () => {
        fetches += 1;
        return 'state';
      },
      onState: () => {},
      socketFactory: () => {
        throw new Error('blocked');
      },
    });

    await vi.advanceTimersByTimeAsync(5000);
    expect(fetches).toBeGreaterThan(1);
    realtime.stop();
  });

  it('backs off, and caps, rather than hammering the Worker', async () => {
    expect(backoffFor(0)).toBe(500);
    expect(backoffFor(1)).toBe(1000);
    expect(backoffFor(4)).toBe(8000);
    expect(backoffFor(50)).toBe(8000);

    setup();
    await vi.advanceTimersByTimeAsync(0);
    const built = FakeSocket.built;

    // Five minutes of failure must not be hundreds of attempts.
    for (let i = 0; i < 40; i++) {
      FakeSocket.last?.fire('close');
      await vi.advanceTimersByTimeAsync(9000);
    }
    expect(FakeSocket.built - built).toBeLessThan(45);
  });

  it('idles without a token instead of opening a socket', async () => {
    const { fetchCount } = setup({ socketUrl: () => null });
    await vi.advanceTimersByTimeAsync(2000);
    expect(FakeSocket.built).toBe(0);
    expect(fetchCount()).toBeGreaterThan(0);
  });
});

describe('stopping', () => {
  it('closes the socket and stops everything', async () => {
    const { realtime, fetchCount } = setup();
    FakeSocket.last!.fire('open');
    await vi.advanceTimersByTimeAsync(0);

    const socket = FakeSocket.last!;
    realtime.stop();
    expect(socket.closed).toBe(true);

    const settled = fetchCount();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchCount()).toBe(settled);
  });
});
