/**
 * Every word the presenter console puts on screen, in one place.
 *
 * Gathered here so the wording can be read together and revised without touching
 * component logic — which matters more than usual for this bundle, because the screen is
 * projected in front of the participants whose work it describes, and because three of
 * these strings (the two post-release states and the round-2 control) have no equivalent
 * in the prototype and have not yet been reviewed by anyone but their author.
 *
 * Strings that vary take the varying part as an argument rather than being assembled at
 * the call site, so a reviewer sees the finished sentence here.
 */

export const CHROME = {
  productName: 'Verification Drill',
  roleBadge: 'Presenter console',
  unavailableHeading: 'Console unavailable',
} as const;

export const AUTH = {
  connecting: 'Connecting to the session…',
  urlIncomplete:
    'This console URL is incomplete. It should look like /console?s=<sessionId>&k=<presenterKey> — the link saved when the session was created.',
  wrongKey:
    'That presenter key is not right for this session. Check the link saved when the session was created — the key is shown once and cannot be recovered.',
  unreachable: 'Could not reach the server.',
} as const;

export const LOBBY = {
  heading: 'Lobby',
  subheading: 'Trios join from their own device. Start when the room is in.',
  joinCodeLabel: 'Join code',
  joinCodeHelp: 'Scan the QR code, or type this on the join screen.',
  triosIn: 'trios in',
  roundLengthHeading: 'Round length',
  round1Label: 'Round 1 (seconds)',
  round2Label: 'Round 2 (seconds)',
  roundLengthNote: 'Editable in the lobby only. Once a round starts, the clock is fixed.',
  presetsLabel: 'Presets',
  rehearsalPreset: 'Rehearsal — 90s and 60s',
  seminarPreset: 'Seminar — 8:00 and 6:00',
  start: 'Start round',
  waitingForFirstTrio: 'Waiting for the first trio to join.',
} as const;

export const LIVE = {
  projectionSafe: 'Projection-safe — no answers on this screen',
  round: (round: number): string => `Round ${round}`,
  submittedOf: (expected: number): string => `of ${expected} submitted`,
  reportsHeld: 'Reports are held until every trio is in, then released from this console.',
  allIn: (expected: number): string =>
    `All ${expected} ${expected === 1 ? 'trio is' : 'trios are'} in.`,
  reportsReady: 'Audit reports are ready and held. Release them to every trio at once.',
  release: 'Release reports',

  /* -- after release. No prototype reference for any of the three below. -- */
  released: (round: number): string => `Round ${round} reports released.`,
  betweenRounds: 'Every trio is reading its own report. Start round 2 when the debrief is done.',
  startRound2: 'Start round 2',
  sessionOver: 'That is the session. Both rounds are released and every trio has its reports.',
} as const;

export const CHART = {
  heading: 'What the room caught',
  subheading: 'One bar per planted error · anonymised',
  phaseTag: 'Phase 9 (audit agent)',
  unavailable:
    'The chart is not built yet. Its bars are counts of which planted errors the room caught, and those come from the audit reports, which Phase 9 produces. Nothing is shown here rather than something invented — this screen is projected, and a placeholder would be read as the result.',
  open: 'What the room caught',
  back: 'Back to the round',
} as const;
