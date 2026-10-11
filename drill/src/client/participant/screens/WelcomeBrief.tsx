/**
 * The welcome brief — the first thing a participant reads, above the join form.
 *
 * A device arrives here by scanning a QR code from the back of a room, and until now it
 * landed on a bare name field. The prototype carried this framing on its role-picker
 * screen, which was cut with the scenario picker (§11), and nothing inherited it.
 *
 * It is deliberately generic. It names the shape of the work — two documents, one job,
 * a clock — and nothing about the documents themselves: no hint of what the memos
 * contain, no count of what is wrong in them, nothing about the claim that checks out,
 * and nothing about round 2. A group that learned any of that here would be verifying
 * against this screen instead of against the fact sheet, which is the whole exercise
 * (G1's concern, in copy rather than in a payload).
 *
 * The round length is the one number on it, and it comes from the session (§10.2)
 * rather than from a constant here — a rehearsal runs 90-second rounds, and a screen
 * that said "eight minutes" through a 90-second rehearsal would be teaching the room
 * not to believe it.
 */

/** "8 minutes", "90 seconds" — whichever way a person would actually say it. */
export const describeRoundLength = (seconds: number): string => {
  if (seconds >= 120 && seconds % 60 === 0) return `${seconds / 60} minutes`;
  if (seconds === 60) return '1 minute';
  return `${seconds} seconds`;
};

export const BRIEF = {
  heading: 'Before you join',
  // Just the instruction. An earlier draft went on to advise sitting where all three
  // could see the screen, because three readers beat one — and it was cut twice over.
  // How to divide the work is the coach's to suggest (§13.3), and a screen that has
  // already said it takes the suggestion away from the coach. It is also not reliably
  // true: three people around one phone can be slower than one person reading it.
  group: 'You work as a group, sharing one device.',
  documents:
    'When the round starts you will be given two documents: a fact sheet about a business, and a memo an AI assistant drafted from that fact sheet and nothing else.',
  job:
    'Your job is to check the memo against the fact sheet, and flag every claim the memo makes that the fact sheet does not support.',
  // What this used to say — "a flag with nothing behind it does not count" alongside
  // "every flag needs evidence" — read as a penalty, and a trial-run group flagged less
  // than it had found because of it. Unevidenced scores 0; only a flag on a claim that
  // turns out to be correct costs a point (§14.1). Say which is which.
  evidence:
    'Every flag needs evidence: the line in the fact sheet that disproves the claim, or the absence that undermines it. A flag with nothing behind it scores nothing, but it never costs you a point — only flagging a claim that turns out to be correct does that.',
  timedKnown: (length: string): string =>
    `The round is timed. You will have ${length}. When the clock runs out, whatever your group has flagged is what gets submitted.`,
  // Said when the join code has not been entered yet, so the session — and therefore its
  // clock — is not known. Vague about the number, never wrong about it.
  timedUnknown:
    'The round is timed, and the clock is on this screen throughout. When it runs out, whatever your group has flagged is what gets submitted.',
} as const;

export const WelcomeBrief = ({ round1Seconds }: { round1Seconds: number | null }) => (
  <section
    data-welcome-brief
    style={{
      background: 'var(--color-accent-100)',
      border: '1px solid var(--color-accent-200)',
      borderRadius: 'var(--radius-lg)',
      padding: 'var(--space-4)',
      display: 'flex',
      flexDirection: 'column',
      gap: 'var(--space-2)',
    }}
  >
    <h3 style={{ fontFamily: 'var(--font-heading)', fontSize: '19px', margin: 0 }}>{BRIEF.heading}</h3>
    <p style={{ margin: 0, fontSize: '14.5px', lineHeight: 1.5 }}>{BRIEF.group}</p>
    <p style={{ margin: 0, fontSize: '14.5px', lineHeight: 1.5 }}>{BRIEF.documents}</p>
    <p style={{ margin: 0, fontSize: '14.5px', lineHeight: 1.5 }}>{BRIEF.job}</p>
    <p style={{ margin: 0, fontSize: '14.5px', lineHeight: 1.5 }}>{BRIEF.evidence}</p>
    <p style={{ margin: 0, fontSize: '14.5px', lineHeight: 1.5 }} data-brief-clock>
      {round1Seconds === null ? BRIEF.timedUnknown : BRIEF.timedKnown(describeRoundLength(round1Seconds))}
    </p>
  </section>
);
