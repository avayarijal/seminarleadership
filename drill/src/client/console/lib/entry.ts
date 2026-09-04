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

/**
 * What a bare /console means.
 *
 * Three arrivals, and they are not the same event:
 *
 * - `session` — the saved link. Both halves present; go and authenticate.
 * - `setup`   — no s and no k at all. Nobody has typed half a URL; this is someone
 *               opening the console to make a session, which until now was only
 *               possible with curl.
 * - `incomplete` — one half present and not the other. That is a link that lost
 *               something in a copy or a paste, and offering to create a second session
 *               would be the wrong answer to it: the session it names already exists,
 *               and the presenter needs the rest of their link, not a new one.
 */
export type ConsoleEntry =
  | { kind: 'session'; credentials: ConsoleCredentials }
  | { kind: 'setup' }
  | { kind: 'incomplete' };

export const consoleEntryFromUrl = (search: string): ConsoleEntry => {
  const credentials = credentialsFromUrl(search);
  if (credentials) return { kind: 'session', credentials };

  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const partial = (params.get('s') ?? '').trim() !== '' || (params.get('k') ?? '').trim() !== '';
  return partial ? { kind: 'incomplete' } : { kind: 'setup' };
};

/**
 * The console URL, built from the browser's own origin so it is right locally and
 * deployed without anything to configure. §10.1: this is the whole credential, and it
 * is shown once.
 */
export const consoleUrl = (origin: string, credentials: ConsoleCredentials): string =>
  `${origin}/console?s=${encodeURIComponent(credentials.sessionId)}&k=${encodeURIComponent(credentials.presenterKey)}`;

/**
 * What the lobby's QR code encodes: the participant bundle with the join code already
 * in it, so a scan lands on /join with the field filled (see participant/lib/entry).
 * Built from the origin for the same reason as above — the workers.dev subdomain is
 * account-level and nothing here should have to know it.
 */
export const participantJoinUrl = (origin: string, joinCode: string): string =>
  `${origin}/join?c=${encodeURIComponent(joinCode)}`;

/**
 * Whether the origin this console is being served from is one only this machine can
 * reach.
 *
 * It exists because the failure it catches is invisible. The QR and the join link are
 * built from the browser's own origin, which is the right design — nothing has to know
 * the workers.dev subdomain. But it means a console opened at localhost hands out
 * localhost, and the presenter's own click on that link works perfectly, so the screen
 * looks correct right up until thirty people get a dead address out of a group chat.
 *
 * Anything that cannot be parsed is treated as not local: the warning is a prompt to go
 * and open the deployed URL, and crying wolf on an origin we simply did not understand
 * would train the presenter team to ignore it.
 */
export const isLocalOrigin = (origin: string): boolean => {
  try {
    const { hostname } = new URL(origin);
    return hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    return false;
  }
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
