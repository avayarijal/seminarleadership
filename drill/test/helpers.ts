import { env, runInDurableObject } from 'cloudflare:test';
import type { SessionObject, CreateSessionInput } from '../src/session-object';

export const SCENARIOS = ['korimako', 'kereru', 'kokako'];

export const defaultInput: CreateSessionInput = {
  joinCode: 'ABCDE',
  round1Seconds: 480,
  round2Seconds: 360,
  round1ScenarioIds: SCENARIOS,
  round2ScenarioId: 'rimu',
  round1CoachBudget: 4,
  round2CoachBudget: 3,
};

let counter = 0;

/** A fresh Durable Object per test, so no test can observe another's state. */
export const freshObject = (): DurableObjectStub<SessionObject> => {
  counter += 1;
  return env.SESSION.get(env.SESSION.idFromName(`test-${counter}-${crypto.randomUUID()}`));
};

export const withObject = <T>(
  stub: DurableObjectStub<SessionObject>,
  fn: (instance: SessionObject, state: DurableObjectState) => Promise<T>,
): Promise<T> => runInDurableObject(stub, fn);

/** Unwraps a Result, failing loudly if it is an error. */
export const expectOk = <T>(result: { ok: true; value: T } | { ok: false; error: { code: string; message: string } }): T => {
  if (!result.ok) throw new Error(`expected ok, got ${result.error.code}: ${result.error.message}`);
  return result.value;
};

export const expectErr = (
  result: { ok: true; value: unknown } | { ok: false; error: { code: string; message: string; status: number } },
): { code: string; message: string; status: number } => {
  if (result.ok) throw new Error('expected an error, got ok');
  return result.error;
};

/** Creates a session with N enrolled groups, still in the lobby, none having picked. */
export const seedLobby = async (
  instance: SessionObject,
  trioCount: number,
  input: Partial<CreateSessionInput> = {},
): Promise<string[]> => {
  expectOk(await instance.createSession({ ...defaultInput, ...input }));
  const ids: string[] = [];
  for (let i = 0; i < trioCount; i++) {
    ids.push(expectOk(await instance.enrolTrio({ name: `Group ${i + 1}` })).trioId);
  }
  return ids;
};

export const scenarioCounts = (state: DurableObjectState, round: 1 | 2): Record<string, number> => {
  const rows = state.storage.sql
    .exec('SELECT scenarioId, count(*) AS n FROM trio_rounds WHERE round = ? GROUP BY scenarioId', round)
    .toArray();
  const counts: Record<string, number> = {};
  for (const row of rows) counts[String(row['scenarioId'])] = Number(row['n']);
  return counts;
};
