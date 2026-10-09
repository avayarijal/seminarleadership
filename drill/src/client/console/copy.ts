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
  // Read in front of a room, by someone who cannot reconstruct a URL from a description
  // of its parts. Tell them what to do, not how it is built.
  urlIncomplete: 'This console link is incomplete. Open the full link saved when the session was created.',
  wrongKey:
    'This key does not match this session. Open the link saved when the session was created — the key is shown once and cannot be recovered.',
  unreachable: 'Could not reach the server.',
} as const;

/**
 * /console with no session in the URL. Read by one of four students at the front of a
 * room, so it says what to do rather than what the fields are for.
 */
export const SETUP = {
  heading: 'New session',
  subheading:
    'Set the two round lengths and the two coach budgets, then create the session. Each group picks its own round-1 memo when it joins — there is nothing to choose here.',
  round1Label: 'Round 1 (seconds)',
  round2Label: 'Round 2 (seconds)',
  round1CoachLabel: 'Round 1 coach messages per group',
  round2CoachLabel: 'Round 2 coach messages per group',
  presetsLabel: 'Presets',
  rehearsalPreset: 'Rehearsal — 90s and 60s',
  seminarPreset: 'Seminar — 8:00 and 6:00',
  create: 'Create session',
  creating: 'Creating…',
  invalid: 'Every field needs a whole number greater than zero.',
} as const;

/**
 * The screen between creating a session and running it.
 *
 * It exists because §10.1 returns the presenter key once. Dropping straight into the
 * lobby would leave the only copy of it in an address bar nobody had looked at, and a
 * closed tab an hour before the seminar would make the session unreachable — no start,
 * no release, with a room already in it. So the link is put on screen, said to be
 * unrecoverable in those words, and the way past it is a press rather than a timer.
 */
/**
 * The copy control's three words, shared by the handover screen and the lobby. Kept in
 * one place because the failure line is the one a presenter reads when the clipboard is
 * unavailable, and it must say the same thing wherever that happens.
 */
export const COPY_LINK = {
  copy: 'Copy link',
  copied: 'Copied',
  copyFailed: 'Could not copy — select the link above and copy it by hand.',
} as const;

export const HANDOVER = {
  heading: 'Save this link now',
  lead: 'This is the console for the session you just created. It is shown once and cannot be recovered — not by us, not by anyone. If this tab closes without it saved, the session cannot be started or released, and there is no way to make it reachable again.',
  where:
    'Put it somewhere you can reach without this room’s wifi: a note on your phone, a message to the rest of the presenter team, a printed line in your run sheet.',
  urlLabel: 'Console link',
  joinCodeLabel: 'Join code for this session',
  confirmLabel: 'I have saved this link somewhere I can reach it.',
  continue: 'Continue to the lobby',
} as const;

export const LOBBY = {
  heading: 'Lobby',
  subheading: 'Groups join from their own device. Start when the room is in.',
  joinCodeLabel: 'Join code',
  joinCodeHelp: 'Scan the QR code, or type this on the join screen.',
  qrAlt: 'QR code to join this session',
  // The third way in. A camera that will not focus and five characters misheard from
  // the back of a room are both ordinary; a link that can be read out, messaged, or
  // pasted into a chat is the route that does not depend on either.
  joinLinkLabel: 'Or open this link',
  joinLinkHelp: 'The same address the QR code holds. Send it to anyone whose camera will not scan.',
  // Read at the moment the link is about to be shared, which is the only moment it can
  // still be prevented. A localhost console opens its own link perfectly, so nothing on
  // this screen would otherwise look wrong.
  localOriginWarning:
    'This console is running on this machine, so the link and the QR code both point at this machine. Nobody else can open them. Close this session, open the console at the deployed address, and create the session there before sharing anything.',
  triosIn: 'groups in',
  roundLengthHeading: 'Round length',
  round1Label: 'Round 1 (seconds)',
  round2Label: 'Round 2 (seconds)',
  roundLengthNote: 'Editable in the lobby only. Once a round starts, the clock is fixed.',
  presetsLabel: 'Presets',
  rehearsalPreset: 'Rehearsal — 90s and 60s',
  seminarPreset: 'Seminar — 8:00 and 6:00',
  start: 'Start round',
  waitingForFirstTrio: 'Waiting for the first group to join.',
} as const;

export const LIVE = {
  // 'Projection-safe — no answers on this screen' used to sit here. It was a note to the
  // builders that ended up projected: G2 is enforced by the payload's shape and by a
  // test, not by a label, and to the room it read as an unexplained reassurance about a
  // risk nobody had raised.
  round: (round: number): string => `Round ${round}`,
  submittedOf: (expected: number): string => `of ${expected} submitted`,
  reportsHeld: 'Reports are held until every group is in, then released from this console.',
  allIn: (expected: number): string =>
    `All ${expected} ${expected === 1 ? 'group is' : 'groups are'} in.`,
  reportsReady: 'Audit reports are ready and held. Release them to every group at once.',
  release: 'Release reports',

  /* -- after release. No prototype reference for any of the three below. -- */
  released: (round: number): string => `Round ${round} reports released.`,
  betweenRounds: 'Every group is reading its own report. Start round 2 when the debrief is done.',
  startRound2: 'Start round 2',
  // The last thing projected. It hands the moment to the presenter rather than announcing
  // a completion — and a grander line would sit badly in a seminar arguing against
  // confident-sounding conclusions.
  sessionOver: 'Both rounds are released. Every group has its reports — the room is yours.',
} as const;

export const CHART = {
  heading: 'What the room caught',
  subheading: 'One bar per error type · anonymised',
  loading: 'Reading the room…',
  updated: 'Updated — a report arrived after this chart opened.',
  partial: (counted: number, total: number): string =>
    `${counted} of ${total} reports counted. The bars are out of ${counted}.`,
  outOf: (caught: number, outOf: number): string => `${caught}/${outOf}`,
  trapHeading: 'Flagged the claim that checks out',
  trapLine: (count: number): string =>
    count === 1 ? '1 group flagged a claim that was correct.' : `${count} groups flagged a claim that was correct.`,
  noTrap: 'No group flagged a claim that was correct.',
  comparisonHeading: 'Round 1 against round 2',
  // §14.3: Rimu is harder and shorter, so the two rounds' absolute scores do not measure
  // improvement. Only the error types every memo carries do, and the screen has to say so
  // rather than leave the room to infer a decline that is not there.
  //
  // It used to end 'and are not shown', which the board below now contradicts. The board
  // sums the rounds to rank groups against each other, which is fair because every group
  // sat the same round-2 memo; what the sum cannot do is show the room getting better or
  // worse. Both statements are true and the note has to make the difference legible,
  // because the two numbers are on the same screen.
  comparisonNote:
    'Only the three error types present in every memo are compared. Round 2 used a different, harder document, so the two rounds do not measure improvement against each other — the totals on the board rank the groups, they do not show the room getting better or worse.',
  round1: 'Round 1',
  round2: 'Round 2',
  // The comparison's row header. The error type moved out of the bar and into its own
  // column when the two rounds went side by side, so the column needs naming.
  errorTypeColumn: 'Error type',
  /**
   * Why there is nothing here, kept for whoever picks this up rather than for the wall:
   *
   * The chart is not built yet. Its bars are counts of which planted errors the room
   * caught, and those come from the audit reports, which Phase 9 produces. Nothing is
   * shown rather than something invented — this screen is projected, and a placeholder
   * would be read as the result.
   *
   * The 'Phase 9 (audit agent)' tag that used to accompany it has come off the projected
   * view for the same reason: a build phase means nothing to the room.
   */
  unavailable:
    "The room's results are not available on screen. Run the debrief from the reports each group is holding.",
  open: 'What the room caught',
  back: 'Back to the round',
} as const;

/**
 * §14.4, the leaderboard.
 *
 * This is the first thing on the console that names a group and puts a number beside it,
 * which the projection rule had to be narrowed to allow. The copy does the work that
 * narrowing leaves behind: it says what the number is, says what it is not, and marks the
 * cases where a score is not a result — a missing report, or an audit that failed.
 *
 * Written to be read aloud. The presenter announces a winner off this screen, and a board
 * that needs explaining is a board that stalls the moment it goes up.
 */
export const BOARD = {
  heading: 'The board',
  subheading: 'One row per group · +1 caught with evidence, −1 for flagging a claim that was correct',
  groupColumn: 'Group',
  totalColumn: 'Total',
  /** An em dash, not a zero: no report is not the same as nothing caught. */
  noScore: '—',
  noScoreNote: 'No report for that round.',
  degradedNote: 'The marking agent could not be reached for this round — this score is not a result.',
  caughtLabel: 'Caught',
  nothingCaught: 'Nothing caught',
  awaitingRound2: 'Totals appear when round 2 is released.',
  winner: 'Winner',
  winnerLine: (name: string): string => `${name} takes it.`,
  // A draw is announced as a draw. The alternative is a hidden tie-breaker deciding a
  // prize on a screen that cannot show why, in a seminar about not trusting numbers
  // whose working you cannot see.
  tiedLine: (names: string[]): string => `${names.join(' and ')} are tied — presenter's call.`,
  empty: 'No reports have been released yet.',
  // The board is the prize, not the debrief. If it cannot load, the bars above it still
  // carry the teaching and the scores are in the reports every group is holding.
  unavailable: 'The board could not be loaded. Every group still has its own report.',
} as const;
