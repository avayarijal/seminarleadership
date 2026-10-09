/**
 * The scenario ids a session is created with.
 *
 * Sent as data on POST /sessions, not chosen on screen. This list is the POOL, and the
 * pool is what /join's picker offers: each group chooses its own round-1 memo from it
 * (§11, D29). The presenter sets what is on offer; the groups choose from it. So the
 * setup screen still has no scenario control, and these four ids are what it sends.
 *
 * This comment used to say the pool was dealt across the groups at start and that a
 * choice would cost the aggregate chart its even spread. The deal is gone (D19 is
 * withdrawn), and the chart was rechecked rather than assumed: its denominator is per
 * error type, so an uneven spread shortens no bar.
 *
 * Nothing branches on them. They are the console's opening pack — the same list the
 * DEPLOY.md curl carries — and the server takes them as session data (D20), so swapping
 * a scenario is a change to this list and to /content, never to the Durable Object.
 */
export const ROUND_1_SCENARIO_IDS = ['korimako', 'kereru', 'kokako'] as const;

export const ROUND_2_SCENARIO_ID = 'rimu';
