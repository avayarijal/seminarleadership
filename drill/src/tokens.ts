/**
 * Bearer tokens (§10, G7).
 *
 * Tokens are HMAC-SHA256 signed, not stored: there is no tokens table and nothing to
 * leak from storage. The signature covers the whole claim set, so a group token cannot
 * be edited into a presenter token without the session's signingSecret.
 *
 * Format: base64url(claimsJSON) '.' base64url(signature)
 */

export interface PresenterClaims {
  readonly sessionId: string;
  readonly role: 'presenter';
}

export interface TrioClaims {
  readonly sessionId: string;
  readonly trioId: string;
  readonly role: 'trio';
}

export type TokenClaims = PresenterClaims | TrioClaims;

const encoder = new TextEncoder();

const toBase64Url = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (text: string): Uint8Array => {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=');
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

const importKey = (secret: string): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);

/** Canonical JSON: key order is fixed so the same claims always sign identically. */
const canonicalise = (claims: TokenClaims): string =>
  claims.role === 'presenter'
    ? JSON.stringify({ role: claims.role, sessionId: claims.sessionId })
    : JSON.stringify({ role: claims.role, sessionId: claims.sessionId, trioId: claims.trioId });

/**
 * Reads the sessionId out of a token WITHOUT verifying its signature.
 *
 * Group routes carry no session in the URL, so the Worker has to pick a Durable Object
 * before anyone has checked the signature — and the Worker cannot check it, because the
 * signing secret never leaves the object (§8.5). This is a routing hint and nothing
 * more: it decides which object gets to reject the token. The object's verifyTrio is
 * the only authority on whether the token is real. Never grant anything on this value.
 */
export const peekSessionId = (token: string): string | null => {
  const [encodedPayload] = token.split('.');
  if (!encodedPayload) return null;
  try {
    const claims: unknown = JSON.parse(new TextDecoder().decode(fromBase64Url(encodedPayload)));
    if (typeof claims !== 'object' || claims === null) return null;
    const sessionId = (claims as Record<string, unknown>)['sessionId'];
    return typeof sessionId === 'string' ? sessionId : null;
  } catch {
    return null;
  }
};

export const mintToken = async (secret: string, claims: TokenClaims): Promise<string> => {
  const payload = canonicalise(claims);
  const key = await importKey(secret);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return `${toBase64Url(encoder.encode(payload))}.${toBase64Url(new Uint8Array(signature))}`;
};

/**
 * Returns the claims only if the signature is valid for this secret, otherwise null.
 * Verification is constant-time via crypto.subtle.verify; the caller never compares
 * strings itself.
 */
export const verifyToken = async (secret: string, token: string): Promise<TokenClaims | null> => {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSignature] = parts as [string, string];

  let payloadBytes: Uint8Array;
  let signatureBytes: Uint8Array;
  try {
    payloadBytes = fromBase64Url(encodedPayload);
    signatureBytes = fromBase64Url(encodedSignature);
  } catch {
    return null;
  }

  const key = await importKey(secret);
  const valid = await crypto.subtle.verify('HMAC', key, signatureBytes, payloadBytes);
  if (!valid) return null;

  let claims: unknown;
  try {
    claims = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return null;
  }

  if (typeof claims !== 'object' || claims === null) return null;
  const candidate = claims as Record<string, unknown>;
  if (typeof candidate['sessionId'] !== 'string') return null;

  if (candidate['role'] === 'presenter') {
    return { role: 'presenter', sessionId: candidate['sessionId'] };
  }
  if (candidate['role'] === 'trio' && typeof candidate['trioId'] === 'string') {
    return { role: 'trio', sessionId: candidate['sessionId'], trioId: candidate['trioId'] };
  }
  return null;
};
