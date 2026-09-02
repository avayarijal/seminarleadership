/**
 * Round-length presets for the lobby.
 *
 * The prototype had a demo/real toggle, which is a good affordance for a rehearsal: one
 * press to put the room on a fast clock. These are not defaults — a session is created
 * with explicit lengths (§10.1) and nothing here is applied unless a presenter presses
 * it. They exist only on the lobby, which is the only place lengths are editable.
 */
export interface RoundPreset {
  round1Seconds: number;
  round2Seconds: number;
}

export const REHEARSAL: RoundPreset = { round1Seconds: 90, round2Seconds: 60 };

/** The run sheet reads in minutes, so the label does too. */
export const SEMINAR: RoundPreset = { round1Seconds: 480, round2Seconds: 360 };
