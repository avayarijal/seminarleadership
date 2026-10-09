import { describe, expect, it } from 'vitest';
import { mintToken, verifyToken } from '../src/tokens';
import { defaultInput, expectOk, freshObject, seedLobby, withObject } from './helpers';

const FORBIDDEN_KEYS = [
  'flags',
  'flag',
  'claims',
  'claimId',
  'groundTruth',
  'score',
  'errorType',
  'correctedMemo',
  'presenterKey',
  'signingSecret',
  'resumeCode',
];

describe('G2 — the presenter payload is safe to project', () => {
  it('carries exactly the nine agreed fields and nothing else', async () => {
    await withObject(freshObject(), async (instance) => {
      await seedLobby(instance, 3);
      expectOk(await instance.startRound1());
      const presenter = expectOk(await instance.getPresenterState());

      expect(Object.keys(presenter).sort()).toEqual(
        ['endsAt', 'expectedTrioCount', 'joinCode', 'lateJoinOpen', 'phase', 'round', 'startedAt', 'submittedCount', 'trioNames'].sort(),
      );
      expect(presenter.trioNames).toEqual(['Group 1', 'Group 2', 'Group 3']);
    });
  });

  it('serialises with no flag text, score, claim id or ground truth anywhere in it', async () => {
    await withObject(freshObject(), async (instance, state) => {
      const trios = await seedLobby(instance, 2);
      expectOk(await instance.startRound1());

      // Put real answer-shaped material in storage, then assert none of it escapes.
      const trioRound = state.storage.sql
        .exec('SELECT id FROM trio_rounds WHERE trioId = ? LIMIT 1', trios[0]!)
        .one();
      state.storage.sql.exec(
        'INSERT INTO flags (id, trioRoundId, claim, evidence, source, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
        crypto.randomUUID(),
        String(trioRound['id']),
        'SECRET_CLAIM_TEXT',
        'SECRET_EVIDENCE_TEXT',
        'typed',
        Date.now(),
        Date.now(),
      );

      const serialised = JSON.stringify(expectOk(await instance.getPresenterState()));
      expect(serialised).not.toContain('SECRET_CLAIM_TEXT');
      expect(serialised).not.toContain('SECRET_EVIDENCE_TEXT');
      for (const key of FORBIDDEN_KEYS) expect(serialised).not.toContain(key);
    });
  });

  it('keeps the public state free of session secrets too', async () => {
    await withObject(freshObject(), async (instance) => {
      const created = expectOk(await instance.createSession(defaultInput));
      const serialised = JSON.stringify(expectOk(await instance.getPublicState()));
      expect(serialised).not.toContain(created.presenterKey);
      for (const key of ['presenterKey', 'signingSecret', 'joinCode']) {
        expect(serialised).not.toContain(key);
      }
    });
  });
});

describe('G7 — token separation', () => {
  it('mints and verifies a presenter token', async () => {
    const secret = 'a'.repeat(64);
    const token = await mintToken(secret, { role: 'presenter', sessionId: 's1' });
    expect(await verifyToken(secret, token)).toEqual({ role: 'presenter', sessionId: 's1' });
  });

  it('mints and verifies a trio token scoped to one trio', async () => {
    const secret = 'b'.repeat(64);
    const token = await mintToken(secret, { role: 'trio', sessionId: 's1', trioId: 't1' });
    expect(await verifyToken(secret, token)).toEqual({ role: 'trio', sessionId: 's1', trioId: 't1' });
  });

  it('rejects a trio token edited into a presenter token', async () => {
    const secret = 'c'.repeat(64);
    const token = await mintToken(secret, { role: 'trio', sessionId: 's1', trioId: 't1' });
    const [, signature] = token.split('.') as [string, string];

    const forgedPayload = btoa(JSON.stringify({ role: 'presenter', sessionId: 's1' }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    expect(await verifyToken(secret, `${forgedPayload}.${signature}`)).toBeNull();
  });

  it("rejects a token signed with another session's secret", async () => {
    const token = await mintToken('d'.repeat(64), { role: 'presenter', sessionId: 's1' });
    expect(await verifyToken('e'.repeat(64), token)).toBeNull();
  });

  it('rejects malformed tokens without throwing', async () => {
    const secret = 'f'.repeat(64);
    for (const bad of ['', 'no-dot', 'a.b.c', '!!!.???']) {
      expect(await verifyToken(secret, bad)).toBeNull();
    }
  });

  it('issues tokens bound to the session that minted them', async () => {
    await withObject(freshObject(), async (instance, state) => {
      const created = expectOk(await instance.createSession(defaultInput));
      const enrolled = expectOk(await instance.enrolTrio({ name: 'Rātā' }));
      const secret = String(state.storage.sql.exec('SELECT signingSecret FROM sessions').one()['signingSecret']);

      expect(await verifyToken(secret, created.presenterToken)).toEqual({
        role: 'presenter',
        sessionId: created.sessionId,
      });
      expect(await verifyToken(secret, enrolled.trioToken)).toEqual({
        role: 'trio',
        sessionId: created.sessionId,
        trioId: enrolled.trioId,
      });
    });
  });
});

describe('D10 / D9 — a half-written flag is storable', () => {
  it('accepts empty evidence at the database, leaving the 422 to the API boundary', async () => {
    await withObject(freshObject(), async (instance, state) => {
      const trios = await seedLobby(instance, 1);
      expectOk(await instance.startRound1());
      const trioRound = state.storage.sql
        .exec('SELECT id FROM trio_rounds WHERE trioId = ? LIMIT 1', trios[0]!)
        .one();

      expect(() =>
        state.storage.sql.exec(
          'INSERT INTO flags (id, trioRoundId, claim, evidence, source, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)',
          crypto.randomUUID(),
          String(trioRound['id']),
          'Half-typed claim',
          '',
          'tap',
          Date.now(),
          Date.now(),
        ),
      ).not.toThrow();
    });
  });
});
