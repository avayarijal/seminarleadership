/**
 * The console arrives as /console?s=<sessionId>&k=<presenterKey> (§10.1) — a URL the
 * presenter team saves before the seminar, because the key is shown once and cannot be
 * retrieved afterwards.
 */
export interface ConsoleCredentials {
  sessionId: string;
  presenterKey: string;
}

export const credentialsFromUrl = (search: string): ConsoleCredentials | null => {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const sessionId = (params.get('s') ?? '').trim();
  const presenterKey = (params.get('k') ?? '').trim();
  if (!sessionId || !presenterKey) return null;
  return { sessionId, presenterKey };
};

/** The last fifth of the round takes the urgent treatment (G5). */
export const remainingMs = (endsAt: number | null, now: number): number =>
  endsAt === null ? 0 : Math.max(0, endsAt - now);

export const formatRemaining = (endsAt: number | null, now: number): string => {
  const seconds = Math.ceil(remainingMs(endsAt, now) / 1000);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
};

export const FALLBACK_URGENT_MS = 72_000;

export const isUrgent = (startedAt: number | null, endsAt: number | null, now: number): boolean => {
  if (endsAt === null) return false;
  const left = remainingMs(endsAt, now);
  if (left === 0) return false;
  const total = startedAt === null ? null : endsAt - startedAt;
  const threshold = total !== null && total > 0 ? total * 0.2 : FALLBACK_URGENT_MS;
  return left <= threshold;
};

/** Whether the presenter's release control should be on screen at all (§9). */
export const allTriosIn = (submittedCount: number, expectedTrioCount: number): boolean =>
  expectedTrioCount > 0 && submittedCount >= expectedTrioCount;
