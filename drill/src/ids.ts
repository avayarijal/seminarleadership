/** Identifier and code generation. No ambiguous glyphs in anything read aloud or typed. */

const HUMAN_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1

const randomFrom = (alphabet: string, length: number): string => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const byte of bytes) out += alphabet[byte % alphabet.length];
  return out;
};

export const newId = (): string => crypto.randomUUID();

/** 5 characters, read aloud and typed on a phone (§8). */
export const newJoinCode = (): string => randomFrom(HUMAN_ALPHABET, 5);

/** 4 characters, typed to recover a group after a device dies (§8). */
export const newResumeCode = (): string => randomFrom(HUMAN_ALPHABET, 4);

/** 32 characters. Returned once, never retrievable (§10.1). */
export const newPresenterKey = (): string => randomFrom('abcdefghijklmnopqrstuvwxyz0123456789', 32);

/** HMAC key material for this session's tokens. */
export const newSigningSecret = (): string => {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};
