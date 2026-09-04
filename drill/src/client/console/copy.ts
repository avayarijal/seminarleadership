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
    'Set the two round lengths and the two coach budgets, then create the session. The memos are dealt to trios at the start of each round — there is nothing to choose here.',
  round1Label: 'Round 1 (seconds)',
  round2Label: 'Round 2 (seconds)',
  round1CoachLabel: 'Round 1 coach messages per trio',
  round2CoachLabel: 'Round 2 coach messages per trio',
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
  subheading: 'Trios join from their own device. Start when the room is in.',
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
  // 'Projection-safe — no answers on this screen' used to sit here. It was a note to the
  // builders that ended up projected: G2 is enforced by the payload's shape and by a
  // test, not by a label, and to the room it read as an unexplained reassurance about a
  // risk nobody had raised.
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
  // The last thing projected. It hands the moment to the presenter rather than announcing
  // a completion — and a grander line would sit badly in a seminar arguing against
  // confident-sounding conclusions.
  sessionOver: 'Both rounds are released. Every trio has its reports — the room is yours.',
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
    count === 1 ? '1 trio flagged a claim that was correct.' : `${count} trios flagged a claim that was correct.`,
  noTrap: 'No trio flagged a claim that was correct.',
  comparisonHeading: 'Round 1 against round 2',
  // §14.3: Rimu is harder and shorter, so absolute scores are not comparable. Only the
  // error types every memo carries are, and the screen has to say so rather than leave
  // the room to infer a decline that is not there.
  comparisonNote:
    'Only the three error types present in every memo are compared. Round 2 used a different, harder document — total scores across the two rounds are not comparable, and are not shown.',
  round1: 'Round 1',
  round2: 'Round 2',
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
    "The room's results are not available on screen. Run the debrief from the reports each trio is holding.",
  open: 'What the room caught',
  back: 'Back to the round',
} as const;
