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

/** The display name for a scenario id, or null when the id is unknown. */
export const scenarioName = (id: string | null): string | null =>
  id === null ? null : (byId.get(id)?.name ?? null);

export * from './types';
export { validateScenario, assertValidScenario, ScenarioContentError } from './validate';
