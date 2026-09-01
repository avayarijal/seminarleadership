import { describe, expect, it } from 'vitest';
import { expectErr, expectOk, freshObject, seedLobby, withObject } from './helpers';
import type { SessionObject } from '../src/session-object';

/**
 * Every lifecycle method must reject a call made in the wrong phase with a typed
 * error, never a throw and never a silent no-op that corrupts state.
 */

type PhaseName = 'lobby' | 'live' | 'auditing' | 'released' | 'round2live';

/** Drives a fresh object to the named phase and returns the enrolled trio ids. */
const driveTo = async (instance: SessionObject, phase: PhaseName): Promise<string[]> => {
  const trios = await seedLobby(instance, 3);
  if (phase === 'lobby') return trios;

  expectOk(await instance.startRound1());
  if (phase === 'live') return trios;

  await instance.onAlarm();
  if (phase === 'auditing') return trios;

  expectOk(await instance.releaseReports());
  if (phase === 'released') return trios;

  expectOk(await instance.startRound2());
  return trios;
};

const ALLOWED: Record<string, PhaseName[]> = {
  startRound1: ['lobby'],
  releaseReports: ['auditing'],
  startRound2: ['released'],
  submitTrioRound: ['live', 'round2live'],
  enrolTrio: ['lobby'], // 'live' only with lateJoinOpen, covered separately
};

const PHASES: PhaseName[] = ['lobby', 'live', 'auditing', 'released', 'round2live'];

describe('phase guards', () => {
  for (const method of Object.keys(ALLOWED)) {
    for (const phase of PHASES) {
      const allowed = ALLOWED[method]!.includes(phase);
      if (allowed) continue;

      it(`${method} is rejected in ${phase}`, async () => {
        await withObject(freshObject(), async (instance) => {
          const trios = await driveTo(instance, phase);

          const result =
            method === 'submitTrioRound'
              ? await instance.submitTrioRound({ trioId: trios[0]!, by: 'trio' })
              : method === 'enrolTrio'
                ? await instance.enrolTrio({ name: 'Newcomer' })
                : method === 'startRound1'
                  ? await instance.startRound1()
                  : method === 'releaseReports'
                    ? await instance.releaseReports()
                    : await instance.startRound2();

          const failure = expectErr(result);
          expect(['wrong_phase', 'enrolment_closed']).toContain(failure.code);
          expect(failure.status).toBe(409);
        });
      });
    }
  }

  it('rejects every lifecycle call before a session exists', async () => {
    await withObject(freshObject(), async (instance) => {
      for (const result of [
        await instance.startRound1(),
        await instance.releaseReports(),
        await instance.startRound2(),
        await instance.enrolTrio({ name: 'Nobody' }),
        await instance.resumeTrio({ resumeCode: 'ABCD' }),
        await instance.submitTrioRound({ trioId: 'nope', by: 'trio' }),
        await instance.getPublicState(),
        await instance.getPresenterState(),
      ]) {
        expect(expectErr(result).code).toBe('not_found');
      }
    });
  });

  it('rejects a submit for a trio with no round in progress', async () => {
    await withObject(freshObject(), async (instance) => {
      await seedLobby(instance, 2);
      expectOk(await instance.startRound1());
      expect(expectErr(await instance.submitTrioRound({ trioId: 'not-a-trio', by: 'trio' })).status).toBe(404);
    });
  });
});
