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
  /**
   * Carried so the setup screen can prefill all four of its fields from a preset
   * rather than from a constant of its own. The budgets do not vary between the two —
   * a rehearsal is a shorter round, not a stingier coach — but they live here because
   * setup has to fill the field with something and a value invented at the point of
   * use is exactly the baked-in default this system does not have (§18 Phase 1).
   *
   * The lobby ignores these. PATCH /sessions/:id takes round lengths only (§10.1);
   * a budget is fixed once the session exists.
   */
  round1CoachBudget: number;
  round2CoachBudget: number;
}

export const REHEARSAL: RoundPreset = {
  round1Seconds: 90,
  round2Seconds: 60,
  round1CoachBudget: 4,
  round2CoachBudget: 3,
};

/** The run sheet reads in minutes, so the label does too. */
export const SEMINAR: RoundPreset = {
  round1Seconds: 480,
  round2Seconds: 360,
  round1CoachBudget: 4,
  round2CoachBudget: 3,
};
