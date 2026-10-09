import { describe, expect, it } from 'vitest';
import { defaultInput, expectErr, expectOk, freshObject, scenarioCounts, seedLobby, withObject } from './helpers';
import { SessionObject } from '../src/session-object';

describe('createSession', () => {
  it('starts in the lobby, round 1, with no trios and late joining closed', async () => {
    await withObject(freshObject(), async (instance) => {
      const created = expectOk(await instance.createSession(defaultInput));
      expect(created.joinCode).toHaveLength(5);
      expect(created.presenterKey).toHaveLength(32);
      expect(created.presenterToken).toContain('.');

      const state = expectOk(await instance.getPublicState());
      expect(state).toMatchObject({ phase: 'lobby', round: 1, expectedTrioCount: 0, lateJoinOpen: false });
      expect(state.endsAt).toBeNull();
    });
  });

  it('refuses a second session in the same object', async () => {
    await withObject(freshObject(), async (instance) => {
      expectOk(await instance.createSession(defaultInput));
      expect(expectErr(await instance.createSession(defaultInput)).code).toBe('already_exists');
    });
  });
});

describe('enrolTrio', () => {
  it('rejects a duplicate name, ignoring case and surrounding space', async () => {
    await withObject(freshObject(), async (instance) => {
      expectOk(await instance.createSession(defaultInput));
      expectOk(await instance.enrolTrio({ name: 'Kōwhai' }));
      expect(expectErr(await instance.enrolTrio({ name: '  kōwhai ' })).code).toBe('duplicate_name');
      expect(expectErr(await instance.enrolTrio({ name: '   ' })).code).toBe('invalid_name');
    });
  });

  it('does not create a TrioRound while still in the lobby', async () => {
    await withObject(freshObject(), async (instance, state) => {
      await seedLobby(instance, 3);
      expect(scenarioCounts(state, 1)).toEqual({});
      expect(expectOk(await instance.getPublicState()).expectedTrioCount).toBe(3);
    });
  });
});

describe('resumeTrio', () => {
  it('returns the trio for a known code and a typed error for an unknown one', async () => {
    await withObject(freshObject(), async (instance) => {
      expectOk(await instance.createSession(defaultInput));
      const enrolled = expectOk(await instance.enrolTrio({ name: 'Miro' }));

      const resumed = expectOk(await instance.resumeTrio({ resumeCode: enrolled.resumeCode.toLowerCase() }));
      expect(resumed.trioId).toBe(enrolled.trioId);
      expect(resumed.name).toBe('Miro');

      const failure = expectErr(await instance.resumeTrio({ resumeCode: 'ZZZZ' }));
      expect(failure.code).toBe('not_found');
      expect(failure.status).toBe(404);
    });
  });
});

describe('startRound1', () => {
  it('refuses when no trios are enrolled', async () => {
    await withObject(freshObject(), async (instance) => {
      expectOk(await instance.createSession(defaultInput));
      expect(expectErr(await instance.startRound1()).code).toBe('no_trios');
    });
  });

  it('goes live, sets an absolute end time, and schedules the alarm for it', async () => {
    await withObject(freshObject(), async (instance, state) => {
      await seedLobby(instance, 3);
      const started = expectOk(await instance.startRound1());

      expect(started.phase).toBe('live');
      expect(started.round).toBe(1);
      expect(started.endsAt - started.startedAt).toBe(480 * 1000);
      expect(started.expectedTrioCount).toBe(3);
      expect(await state.storage.getAlarm()).toBe(started.endsAt);
    });
  });

  /**
   * §11. Groups pick their own memo now, so the thing under test here is the FALLBACK:
   * seedLobby enrols nobody with a pick, which is what a room of devices that all failed
   * their lookup would look like. thinnestScenario counts the rows this loop has already
   * written, so the result is still an even spread and nobody lands on an empty screen.
   *
   * These two used to assert D19's shuffled deal. D19 is withdrawn; an even spread is no
   * longer promised when groups choose, and is only still asserted on the path where
   * nobody did.
   */
  it('spreads groups that never picked evenly across the pool', async () => {
    await withObject(freshObject(), async (instance, state) => {
      await seedLobby(instance, 9);
      expectOk(await instance.startRound1());
      expect(Object.values(scenarioCounts(state, 1)).sort()).toEqual([3, 3, 3]);
    });
  });

  it('spreads 10 unpicked groups as evenly as 3 scenarios allow', async () => {
    await withObject(freshObject(), async (instance, state) => {
      await seedLobby(instance, 10);
      expectOk(await instance.startRound1());
      expect(Object.values(scenarioCounts(state, 1)).sort()).toEqual([3, 3, 4]);
    });
  });

  it("gives every group the memo it picked, however lopsided the room's choices", async () => {
    await withObject(freshObject(), async (instance, state) => {
      expectOk(await instance.createSession(defaultInput));
      for (const name of ['A', 'B', 'C', 'D']) {
        expectOk(await instance.enrolTrio({ name, scenarioId: 'kokako' }));
      }
      expectOk(await instance.enrolTrio({ name: 'E', scenarioId: 'kereru' }));
      expectOk(await instance.startRound1());

      // No balancing, no cap: four groups wanted the banking memo and four got it.
      expect(scenarioCounts(state, 1)).toEqual({ kokako: 4, kereru: 1 });
    });
  });

  it('fills the thinnest gap for a group that did not pick, counting the picks', async () => {
    await withObject(freshObject(), async (instance, state) => {
      expectOk(await instance.createSession(defaultInput));
      expectOk(await instance.enrolTrio({ name: 'Picked', scenarioId: 'kokako' }));
      expectOk(await instance.enrolTrio({ name: 'Picked too', scenarioId: 'kokako' }));
      expectOk(await instance.enrolTrio({ name: 'Did not pick' }));
      expectOk(await instance.startRound1());

      const counts = scenarioCounts(state, 1);
      expect(counts['kokako']).toBe(2);
      // The unpicked group went to one of the two nobody had taken, not onto the pile.
      expect(Object.keys(counts)).toHaveLength(2);
    });
  });

  it("refuses a pick that is not in the session's pool", async () => {
    await withObject(freshObject(), async (instance) => {
      expectOk(await instance.createSession({ ...defaultInput, round1ScenarioIds: ['korimako'] }));
      // 'rimu' is real content and is this session's round-2 memo — it is still not a
      // round-1 choice, and the pool is what decides that (D20).
      expect(expectErr(await instance.enrolTrio({ name: 'A', scenarioId: 'rimu' })).code).toBe('unknown_scenario');
      expect(expectErr(await instance.enrolTrio({ name: 'A', scenarioId: 'nonsense' })).code).toBe('unknown_scenario');
    });
  });

  it('honours a pick made by a group admitted late into a running round', async () => {
    await withObject(freshObject(), async (instance, state) => {
      await seedLobby(instance, 3);
      expectOk(await instance.startRound1());
      expectOk(await instance.setLateJoin({ open: true }));

      const late = expectOk(await instance.enrolTrio({ name: 'Late', scenarioId: 'kereru' }));
      expect(late.scenarioId).toBe('kereru');
      const row = state.storage.sql
        .exec('SELECT scenarioId FROM trio_rounds WHERE trioId = ? AND round = 1', late.trioId)
        .one();
      expect(String(row['scenarioId'])).toBe('kereru');
    });
  });

  it('gives every trio exactly one round-1 TrioRound', async () => {
    await withObject(freshObject(), async (instance, state) => {
      await seedLobby(instance, 7);
      const started = expectOk(await instance.startRound1());
      expect(started.assignments).toHaveLength(7);
      const rows = state.storage.sql.exec('SELECT count(*) AS n FROM trio_rounds WHERE round = 1').one();
      expect(Number(rows['n'])).toBe(7);
    });
  });
});

describe('trio ordering', () => {
  it('keeps enrolment order even when many trios enrol in the same millisecond', async () => {
    await withObject(freshObject(), async (instance) => {
      const expected = Array.from({ length: 12 }, (_, i) => `Trio ${i + 1}`);
      expectOk(await instance.createSession(defaultInput));
      for (const name of expected) expectOk(await instance.enrolTrio({ name }));

      const started = expectOk(await instance.startRound1());
      expect(started.assignments.map((a) => a.trioName)).toEqual(expected);
      expect(expectOk(await instance.getPresenterState()).trioNames).toEqual(expected);
    });
  });
});

describe('late joining', () => {
  it('is closed during live unless lateJoinOpen is set', async () => {
    await withObject(freshObject(), async (instance, state) => {
      await seedLobby(instance, 3);
      expectOk(await instance.startRound1());

      const closed = expectErr(await instance.enrolTrio({ name: 'Latecomer' }));
      expect(closed.code).toBe('enrolment_closed');
      expect(closed.status).toBe(409);

      state.storage.sql.exec('UPDATE sessions SET lateJoinOpen = 1');
      const late = expectOk(await instance.enrolTrio({ name: 'Latecomer' }));
      expect(late.scenarioId).not.toBeNull();
    });
  });

  it('deals a late trio the scenario currently held by the fewest trios', async () => {
    await withObject(freshObject(), async (instance, state) => {
      await seedLobby(instance, 9);
      expectOk(await instance.startRound1());
      state.storage.sql.exec('UPDATE sessions SET lateJoinOpen = 1');

      // Thin one scenario out to two trios, leaving the other two on three.
      const victim = state.storage.sql
        .exec("SELECT id, scenarioId FROM trio_rounds WHERE round = 1 AND scenarioId = 'kereru' LIMIT 1")
        .one();
      state.storage.sql.exec('DELETE FROM trio_rounds WHERE id = ?', String(victim['id']));
      expect(scenarioCounts(state, 1)['kereru']).toBe(2);

      const late = expectOk(await instance.enrolTrio({ name: 'Late trio' }));
      expect(late.scenarioId).toBe('kereru');
      expect(scenarioCounts(state, 1)['kereru']).toBe(3);
    });
  });

  it('counts a late trio in expectedTrioCount', async () => {
    await withObject(freshObject(), async (instance, state) => {
      await seedLobby(instance, 3);
      expectOk(await instance.startRound1());
      state.storage.sql.exec('UPDATE sessions SET lateJoinOpen = 1');
      expectOk(await instance.enrolTrio({ name: 'Late trio' }));

      expect(expectOk(await instance.getPresenterState()).expectedTrioCount).toBe(4);
    });
  });
});

describe('submitTrioRound', () => {
  it('is idempotent: a second submit keeps the first time and author', async () => {
    await withObject(freshObject(), async (instance) => {
      const trios = await seedLobby(instance, 2);
      expectOk(await instance.startRound1());

      const first = expectOk(await instance.submitTrioRound({ trioId: trios[0]!, by: 'trio' }));
      expect(first.alreadySubmitted).toBe(false);

      const second = expectOk(await instance.submitTrioRound({ trioId: trios[0]!, by: 'timer' }));
      expect(second.alreadySubmitted).toBe(true);
      expect(second.submittedAt).toBe(first.submittedAt);
      expect(second.submittedBy).toBe('trio');
    });
  });

  it('moves to auditing and cancels the alarm once every trio has submitted', async () => {
    await withObject(freshObject(), async (instance, state) => {
      const trios = await seedLobby(instance, 3);
      expectOk(await instance.startRound1());

      for (const trioId of trios.slice(0, 2)) {
        const partial = expectOk(await instance.submitTrioRound({ trioId, by: 'trio' }));
        expect(partial.phase).toBe('live');
      }
      expect(await state.storage.getAlarm()).not.toBeNull();

      const last = expectOk(await instance.submitTrioRound({ trioId: trios[2]!, by: 'trio' }));
      expect(last.phase).toBe('auditing');
      expect(last.submittedCount).toBe(3);
      expect(await state.storage.getAlarm()).toBeNull();
    });
  });
});

describe('the submitted gate ignores expectedTrioCount', () => {
  it('still closes the round when the counter is inflated', async () => {
    await withObject(freshObject(), async (instance, state) => {
      const trios = await seedLobby(instance, 3);
      expectOk(await instance.startRound1());

      // The counter disagrees with the rows. The rows are the work.
      state.storage.sql.exec('UPDATE sessions SET expectedTrioCount = 99');

      for (const trioId of trios.slice(0, 2)) {
        expect(expectOk(await instance.submitTrioRound({ trioId, by: 'trio' })).phase).toBe('live');
      }
      const last = expectOk(await instance.submitTrioRound({ trioId: trios[2]!, by: 'trio' }));

      expect(last.phase).toBe('auditing');
      expect(last.expectedTrioCount).toBe(99);
      expect(await state.storage.getAlarm()).toBeNull();
    });
  });

  it('does not close the round early when the counter is deflated', async () => {
    await withObject(freshObject(), async (instance, state) => {
      const trios = await seedLobby(instance, 3);
      expectOk(await instance.startRound1());

      state.storage.sql.exec('UPDATE sessions SET expectedTrioCount = 1');

      const first = expectOk(await instance.submitTrioRound({ trioId: trios[0]!, by: 'trio' }));
      expect(first.phase).toBe('live');
      expect(first.submittedCount).toBe(1);
      expect(await state.storage.getAlarm()).not.toBeNull();

      expectOk(await instance.submitTrioRound({ trioId: trios[1]!, by: 'trio' }));
      expect(expectOk(await instance.getPublicState()).phase).toBe('live');

      expect(expectOk(await instance.submitTrioRound({ trioId: trios[2]!, by: 'trio' })).phase).toBe('auditing');
    });
  });

  it('counts a late trio as outstanding even though it enrolled mid-round', async () => {
    await withObject(freshObject(), async (instance, state) => {
      const trios = await seedLobby(instance, 2);
      expectOk(await instance.startRound1());
      state.storage.sql.exec('UPDATE sessions SET lateJoinOpen = 1');
      const late = expectOk(await instance.enrolTrio({ name: 'Late trio' }));

      for (const trioId of trios) {
        expect(expectOk(await instance.submitTrioRound({ trioId, by: 'trio' })).phase).toBe('live');
      }
      expect(expectOk(await instance.submitTrioRound({ trioId: late.trioId, by: 'trio' })).phase).toBe('auditing');
    });
  });
});

describe('onAlarm', () => {
  it('auto-submits everyone outstanding and moves to auditing', async () => {
    await withObject(freshObject(), async (instance, state) => {
      const trios = await seedLobby(instance, 3);
      expectOk(await instance.startRound1());
      expectOk(await instance.submitTrioRound({ trioId: trios[0]!, by: 'trio' }));

      const outcome = await instance.onAlarm();
      expect(outcome.phase).toBe('auditing');
      expect(outcome.autoSubmitted).toBe(2);

      const byTimer = state.storage.sql
        .exec("SELECT count(*) AS n FROM trio_rounds WHERE round = 1 AND submittedBy = 'timer'")
        .one();
      expect(Number(byTimer['n'])).toBe(2);
    });
  });

  it('does nothing when every trio already submitted and the phase has moved on', async () => {
    await withObject(freshObject(), async (instance, state) => {
      const trios = await seedLobby(instance, 2);
      expectOk(await instance.startRound1());
      for (const trioId of trios) expectOk(await instance.submitTrioRound({ trioId, by: 'trio' }));

      const before = state.storage.sql.exec('SELECT id, submittedAt, submittedBy FROM trio_rounds ORDER BY id').toArray();

      const outcome = await instance.onAlarm();
      expect(outcome.autoSubmitted).toBe(0);
      expect(outcome.phase).toBe('auditing');

      const after = state.storage.sql.exec('SELECT id, submittedAt, submittedBy FROM trio_rounds ORDER BY id').toArray();
      expect(after).toEqual(before);
    });
  });

  it('is safe to fire twice', async () => {
    await withObject(freshObject(), async (instance) => {
      await seedLobby(instance, 2);
      expectOk(await instance.startRound1());

      expect((await instance.onAlarm()).autoSubmitted).toBe(2);
      expect((await instance.onAlarm()).autoSubmitted).toBe(0);
      expect(expectOk(await instance.getPublicState()).phase).toBe('auditing');
    });
  });
});

describe('the alarm has one write path', () => {
  it('holds no write to trio_rounds of its own', () => {
    const source = SessionObject.prototype.onAlarm.toString();

    // Guards against the assertion passing on an empty or elided source.
    expect(source.length).toBeGreaterThan(200);
    expect(source).toContain('submitTrioRound');

    expect(source).not.toMatch(/UPDATE\s+trio_rounds/i);
    expect(source).not.toMatch(/INSERT\s+INTO\s+trio_rounds/i);
    expect(source).not.toMatch(/DELETE\s+FROM\s+trio_rounds/i);
  });

  it('respects a rule that lives in submitTrioRound', async () => {
    await withObject(freshObject(), async (instance, state) => {
      const trios = await seedLobby(instance, 2);
      expectOk(await instance.startRound1());
      expectOk(
        await instance.createFlag({ trioId: trios[0]!, claim: 'still typing', evidence: '', source: 'typed' }),
      );

      // The evidence rule is enforced inside submitTrioRound: a deliberate submit is
      // refused while that flag is blank.
      expect(expectErr(await instance.submitTrioRound({ trioId: trios[0]!, by: 'trio' })).code).toBe(
        'flags_missing_evidence',
      );

      // The timer goes through the same method and is exempt (D9), so the alarm
      // submits it anyway. If that branch ever stops being timer-only, this fails.
      const outcome = await instance.onAlarm();
      expect(outcome.autoSubmitted).toBe(2);
      expect(outcome.phase).toBe('auditing');

      const rows = state.storage.sql
        .exec('SELECT submittedBy FROM trio_rounds WHERE round = 1')
        .toArray()
        .map((row) => String(row['submittedBy']));
      expect(rows).toEqual(['timer', 'timer']);
    });
  });

  it('moves the phase exactly once, not once per trio', async () => {
    await withObject(freshObject(), async (instance, state) => {
      await seedLobby(instance, 5);
      expectOk(await instance.startRound1());

      const outcome = await instance.onAlarm();
      expect(outcome.autoSubmitted).toBe(5);
      expect(outcome.phase).toBe('auditing');

      // One phase value, one cleared alarm, five submitted rows.
      const phase = String(state.storage.sql.exec('SELECT phase FROM sessions').one()['phase']);
      expect(phase).toBe('auditing');
      expect(await state.storage.getAlarm()).toBeNull();
      const submitted = state.storage.sql
        .exec("SELECT count(*) AS n FROM trio_rounds WHERE round = 1 AND submittedBy = 'timer'")
        .one();
      expect(Number(submitted['n'])).toBe(5);
    });
  });
});

describe('releaseReports', () => {
  it('records the release time and moves to released', async () => {
    await withObject(freshObject(), async (instance) => {
      await seedLobby(instance, 2);
      expectOk(await instance.startRound1());
      await instance.onAlarm();

      const released = expectOk(await instance.releaseReports());
      expect(released.round).toBe(1);
      expect(released.reportsReleasedAt).toBeGreaterThan(0);
      expect(expectOk(await instance.getPublicState()).phase).toBe('released');
    });
  });
});

describe('startRound2', () => {
  it('clears reportsReleasedAt, re-arms the clock, and gives every trio a fresh round', async () => {
    await withObject(freshObject(), async (instance, state) => {
      await seedLobby(instance, 4);
      expectOk(await instance.startRound1());
      await instance.onAlarm();
      const released = expectOk(await instance.releaseReports());
      expect(expectOk(await instance.getPublicState()).reportsReleasedAt).toBe(released.reportsReleasedAt);

      const round2 = expectOk(await instance.startRound2());
      expect(round2.round).toBe(2);
      expect(round2.endsAt - round2.startedAt).toBe(360 * 1000);

      const state2 = expectOk(await instance.getPublicState());
      expect(state2.reportsReleasedAt).toBeNull();
      expect(state2.phase).toBe('live');
      expect(state2.submittedCount).toBe(0);
      expect(await state.storage.getAlarm()).toBe(round2.endsAt);

      expect(scenarioCounts(state, 2)).toEqual({ rimu: 4 });
    });
  });

  it('issues a fresh coach budget rather than carrying round 1 over (G4)', async () => {
    await withObject(freshObject(), async (instance, state) => {
      const trios = await seedLobby(instance, 2);
      expectOk(await instance.startRound1());
      state.storage.sql.exec('UPDATE trio_rounds SET coachRemaining = 0 WHERE round = 1');
      await instance.onAlarm();
      expectOk(await instance.releaseReports());
      expectOk(await instance.startRound2());

      const budgets = state.storage.sql
        .exec('SELECT coachRemaining FROM trio_rounds WHERE round = 2')
        .toArray()
        .map((row) => Number(row['coachRemaining']));
      expect(budgets).toEqual([3, 3]);
      expect(trios).toHaveLength(2);
    });
  });

  it('includes a trio that never submitted in round 1', async () => {
    await withObject(freshObject(), async (instance, state) => {
      const trios = await seedLobby(instance, 3);
      expectOk(await instance.startRound1());
      expectOk(await instance.submitTrioRound({ trioId: trios[0]!, by: 'trio' }));
      await instance.onAlarm();
      expectOk(await instance.releaseReports());
      expectOk(await instance.startRound2());

      const rows = state.storage.sql.exec('SELECT trioId FROM trio_rounds WHERE round = 2').toArray();
      expect(rows.map((row) => String(row['trioId'])).sort()).toEqual([...trios].sort());
    });
  });

  it('refuses a second call', async () => {
    await withObject(freshObject(), async (instance) => {
      await seedLobby(instance, 2);
      expectOk(await instance.startRound1());
      await instance.onAlarm();
      expectOk(await instance.releaseReports());
      expectOk(await instance.startRound2());
      expect(expectErr(await instance.startRound2()).status).toBe(409);
    });
  });
});
