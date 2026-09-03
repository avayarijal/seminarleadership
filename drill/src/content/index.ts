/**
 * The scenario registry: id → Scenario.
 *
 * Every scenario is validated as this module loads. Invalid content throws here, at
 * startup, rather than surfacing as a wrong report an hour into the seminar.
 *
 * Content is data, not code (D20): the four scenarios are transcribed from
 * SCENARIO_CONTENT_SOURCE.md into typed modules, and nothing anywhere branches on a
 * scenario id.
 */
import type { Scenario } from './types';
import { assertValidScenario } from './validate';
import { korimako } from './korimako';
import { kereru } from './kereru';
import { kokako } from './kokako';
import { rimu } from './rimu';

const REGISTERED: Scenario[] = [korimako, kereru, kokako, rimu].map(assertValidScenario);

const byId = new Map<string, Scenario>(REGISTERED.map((scenario) => [scenario.id, scenario]));

export const getScenario = (id: string): Scenario | undefined => byId.get(id);

export const scenarioIds = (): string[] => [...byId.keys()];

export const allScenarios = (): Scenario[] => [...byId.values()];

/** The error types a scenario's key actually contains. */
export const errorTypesIn = (scenario: Scenario): string[] => [
  ...new Set(scenario.claims.filter((claim) => claim.status === 'ERROR').map((claim) => String(claim.errorType))),
];

/**
 * The error types present in EVERY loaded scenario — §14.3's comparable three.
 *
 * Derived, never hardcoded. §14.3 names arithmetic_error, manufactured_causation and
 * unsourced_claim, and that is what this returns today; deriving it means a content
 * change that drops one from a pack shows up as a shorter comparison rather than as a
 * chart quietly comparing something two scenarios do not share.
 */
export const sharedErrorTypes = (): string[] => {
  const scenarios = allScenarios();
  if (scenarios.length === 0) return [];
  const [first, ...rest] = scenarios;
  return errorTypesIn(first as Scenario)
    .filter((type) => rest.every((scenario) => errorTypesIn(scenario).includes(type)))
    .sort();
};

/** The display name for a scenario id, or null when the id is unknown. */
export const scenarioName = (id: string | null): string | null =>
  id === null ? null : (byId.get(id)?.name ?? null);

export * from './types';
export { validateScenario, assertValidScenario, ScenarioContentError } from './validate';
