/**
 * The router is a phase guard, not a navigation system (§12).
 *
 * The server decides which screen a device is on; the device renders what matches. A
 * URL exists and survives a refresh, but it is never authoritative — deep-linking to
 * /report during a live round resolves back to /drill, because that is where the
 * session actually is.
 */
import type { TrioState } from './api';

export type ParticipantRoute = '/join' | '/waiting' | '/drill' | '/locked' | '/report' | '/reveal';

export const PARTICIPANT_ROUTES: ParticipantRoute[] = [
  '/join',
  '/waiting',
  '/drill',
  '/locked',
  '/report',
  '/reveal',
];

export interface GuardInput {
  /** Null until this device has enrolled or resumed. */
  trio: { trioId: string } | null;
  /** Null before the first state response has arrived. */
  state: TrioState | null;
}

/**
 * §12's resolveParticipantRoute. The state argument stands in for the session, the trio
 * and the trio's round together — GET /trios/:id/state carries all three.
 *
 * /reveal is never returned: it is reached from /report by the trio choosing to advance,
 * and the guard has no opinion about that. See revealIsAllowed.
 */
export const resolveParticipantRoute = ({ trio, state }: GuardInput): ParticipantRoute => {
  if (!trio) return '/join';

  // Enrolled, but the first poll has not landed. /waiting is the safe screen to hold on:
  // it shows nothing that depends on the phase.
  if (!state) return '/waiting';

  if (state.phase === 'lobby') return '/waiting';
  if (state.phase === 'live' && state.submittedAt === null) return '/drill';
  if (state.reportsReleasedAt === null) return '/locked';
  return '/report';
};

/**
 * The trio may advance from its report to the reveal. That is the one participant-driven
 * move in the app, and it only holds while the guard still says /report — a new round
 * starting pulls every device back to /drill underneath it (§12).
 */
export const revealIsAllowed = (input: GuardInput): boolean => resolveParticipantRoute(input) === '/report';

/** Phases 6b and later build these. Nothing is stubbed with invented content. */
export const BUILT_IN_THIS_PHASE: ParticipantRoute[] = ['/join', '/waiting', '/drill', '/locked'];

export const isBuilt = (route: ParticipantRoute): boolean => BUILT_IN_THIS_PHASE.includes(route);

export const PHASE_THAT_BUILDS: Record<ParticipantRoute, string> = {
  '/join': 'Phase 6a',
  '/waiting': 'Phase 6a',
  '/locked': 'Phase 6a',
  '/drill': 'Phase 6b',
  '/report': 'Phase 6c',
  '/reveal': 'Phase 6c',
};
