import { createHmac, timingSafeEqual } from 'node:crypto';

export interface SessionUser {
  id: string;
  role: number;
  status: number;
}

export interface SsoTokenPayload {
  iss: 'new-api';
  aud: 'model-service-test';
  sub: string;
  role: number;
  status: number;
  iat: number;
  exp: number;
}

interface SessionTokenPayload {
  aud: 'model-service-test-session';
  sub: string;
  role: number;
  status: number;
  iat: number;
  exp: number;
}

export const SESSION_COOKIE_NAME = 'mst_session';
export const SESSION_TTL_SECONDS = 8 * 60 * 60;

function encodePart(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

export function signHs256(payload: unknown, secret: string): string {
  const header = encodePart({ alg: 'HS256', typ: 'JWT' });
  const body = encodePart(payload);
  const signature = createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

export function verifyHs256(token: string, secret: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  const expected = createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, 'base64url');
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return null;
  }
  try {
    const decodedHeader = JSON.parse(Buffer.from(header, 'base64url').toString('utf8')) as Record<string, unknown>;
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (decodedHeader.alg !== 'HS256') return null;
    return decoded;
  } catch {
    return null;
  }
}

function nowSeconds(now: Date = new Date()): number {
  return Math.floor(now.getTime() / 1000);
}

export function issueSsoToken(
  user: SessionUser,
  secret: string,
  now: Date = new Date(),
  ttlSeconds = 120,
): string {
  const issued = nowSeconds(now);
  const payload: SsoTokenPayload = {
    iss: 'new-api',
    aud: 'model-service-test',
    sub: user.id,
    role: user.role,
    status: user.status,
    iat: issued,
    exp: issued + ttlSeconds,
  };
  return signHs256(payload, secret);
}

export function verifySsoToken(
  token: string,
  secret: string,
  now: Date = new Date(),
): SessionUser | null {
  const decoded = verifyHs256(token, secret);
  if (!decoded) return null;
  if (
    decoded.iss !== 'new-api' ||
    decoded.aud !== 'model-service-test' ||
    typeof decoded.sub !== 'string' ||
    !/^\d+$/.test(decoded.sub) ||
    typeof decoded.role !== 'number' ||
    decoded.status !== 1 ||
    typeof decoded.exp !== 'number' ||
    typeof decoded.iat !== 'number'
  ) {
    return null;
  }
  const nowEpoch = nowSeconds(now);
  if (decoded.exp <= nowEpoch || decoded.iat > nowEpoch + 60) return null;
  return { id: decoded.sub, role: decoded.role, status: decoded.status };
}

export function issueSessionToken(
  user: SessionUser,
  secret: string,
  now: Date = new Date(),
  ttlSeconds = SESSION_TTL_SECONDS,
): string {
  const issued = nowSeconds(now);
  const payload: SessionTokenPayload = {
    aud: 'model-service-test-session',
    sub: user.id,
    role: user.role,
    status: user.status,
    iat: issued,
    exp: issued + ttlSeconds,
  };
  return signHs256(payload, secret);
}

export function verifySessionToken(
  token: string,
  secret: string,
  now: Date = new Date(),
): SessionUser | null {
  const decoded = verifyHs256(token, secret);
  if (!decoded) return null;
  if (
    decoded.aud !== 'model-service-test-session' ||
    typeof decoded.sub !== 'string' ||
    typeof decoded.role !== 'number' ||
    decoded.status !== 1 ||
    typeof decoded.exp !== 'number'
  ) {
    return null;
  }
  if (decoded.exp <= nowSeconds(now)) return null;
  return { id: decoded.sub, role: decoded.role, status: decoded.status };
}

export function parseCookies(header: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const chunk of header.split(';')) {
    const separator = chunk.indexOf('=');
    if (separator === -1) continue;
    const key = chunk.slice(0, separator).trim();
    const value = chunk.slice(separator + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  }
  return cookies;
}

export function buildSessionCookie(token: string, secure: boolean): string {
  return [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

export function clearSessionCookie(secure: boolean): string {
  return [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

export function isAdmin(user: SessionUser | null): boolean {
  return user !== null && user.role >= 10;
}
