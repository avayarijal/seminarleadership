/**
 * The realtime event vocabulary (§10.5). These five session events and two group events
 * are the whole of it — §10.5 is a closed list, and one absence in it is load-bearing.
 *
 * THERE IS NO EVENT ANNOUNCING A REPORT IS READY, deliberately. Reports are fetched on
 * reports_released and nowhere else, which removes any path to an early render (G3). A
 * group that submitted at minute two must sit on the locked screen until the presenter
 * releases, even though its report finished server-side minutes earlier. An event here
 * would hand a client the one thing it needs to jump the gate.
 */

export type SessionEvent =
  | { type: 'trio_enrolled'; trioName: string; count: number }
  | { type: 'phase_changed'; phase: string; round: number; endsAt?: number | null }
  | { type: 'submission_count_changed'; submittedCount: number; expectedTrioCount: number }
  | { type: 'reports_released'; reportsReleasedAt: number; round: number }
  | { type: 'round_started'; round: number; endsAt: number; scenarioName: string | null };

export type TrioEvent =
  | { type: 'flags_changed'; flags: unknown[] }
  | { type: 'coach_budget_changed'; remaining: number };

export type DrillEvent = SessionEvent | TrioEvent;

export const SESSION_EVENT_TYPES = [
  'trio_enrolled',
  'phase_changed',
  'submission_count_changed',
  'reports_released',
  'round_started',
] as const;

export const TRIO_EVENT_TYPES = ['flags_changed', 'coach_budget_changed'] as const;

/** Every event name the system may ever send. Nothing outside this list is valid. */
export const ALL_EVENT_TYPES: readonly string[] = [...SESSION_EVENT_TYPES, ...TRIO_EVENT_TYPES];

/**
 * Socket tags. 'session' reaches every device; 'trio:<id>' reaches one group.
 *
 * The tag says trio because it is an identifier, not copy — see CLAUDE.md's terminology
 * rule. Nothing a participant reads comes from this string.
 */
export const SESSION_TAG = 'session';
export const trioTag = (trioId: string): string => `trio:${trioId}`;
