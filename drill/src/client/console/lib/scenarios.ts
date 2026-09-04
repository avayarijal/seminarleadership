/**
 * The scenario ids a session is created with.
 *
 * Sent as data on POST /sessions, not chosen on screen. §11 deals
 * `round1ScenarioIds` across the enrolled trios at start; a presenter picking which
 * memo a trio gets would replace that deal with a choice, and the even spread the
 * aggregate chart depends on (§14.2) would go with it. So the setup screen has no
 * scenario control, and these four ids are what it sends.
 *
 * Nothing branches on them. They are the console's opening pack — the same list the
 * DEPLOY.md curl carries — and the server takes them as session data (D20), so swapping
 * a scenario is a change to this list and to /content, never to the Durable Object.
 */
export const ROUND_1_SCENARIO_IDS = ['korimako', 'kereru', 'kokako'] as const;

export const ROUND_2_SCENARIO_ID = 'rimu';
