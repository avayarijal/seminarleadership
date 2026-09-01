import { describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';

describe('Durable Object addressing', () => {
  it('round-trips an idFromName id through toString and idFromString', () => {
    const original = env.SESSION.idFromName('ABCDE');
    const recovered = env.SESSION.idFromString(original.toString());

    expect(recovered.toString()).toBe(original.toString());
    expect(original.toString()).toMatch(/^[0-9a-f]{64}$/);
  });

  it('resolves to the same object instance through either path', async () => {
    const byName = env.SESSION.get(env.SESSION.idFromName('ZZZZZ'));
    const id = env.SESSION.idFromName('ZZZZZ').toString();
    const byString = env.SESSION.get(env.SESSION.idFromString(id));

    expect(byString.id.toString()).toBe(byName.id.toString());
  });

  it('rejects a malformed id string', () => {
    expect(() => env.SESSION.idFromString('not-an-id')).toThrow();
  });
});
