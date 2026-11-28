/**
 * Password hashing (scrypt) and signed session tokens (HMAC-SHA256).
 * Uses only node:crypto, which both route handlers and proxy.ts (Node runtime) support.
 */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

/**
 * Format: scrypt.N.r.p.salt.hash (base64url parts).
 * Deliberately free of `$`: Next.js expands `$VAR` inside .env files, which silently mangled the
 * old `scrypt$16384$...` form. The old form is still accepted when verifying.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ["scrypt", SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString("base64url"), hash.toString("base64url")].join(".");
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.trim().split(/[$.]/); // base64url never contains "." or "$"
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, "base64url");
  let actual: Buffer;
  try {
    actual = scryptSync(password, Buffer.from(saltB64, "base64url"), expected.length, {
      N: Number(N),
      r: Number(r),
      p: Number(p),
      maxmem: 64 * 1024 * 1024,
    });
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const sign = (data: string, secret: string) => createHmac("sha256", secret).update(data).digest("base64url");

export interface SessionPayload {
  /** Expiry, ms since epoch. */
  exp: number;
  /** Changes when the password hash changes, so rotating the password logs out old cookies. */
  v: string;
}

export function passwordVersion(hash: string): string {
  return createHmac("sha256", "shelf-pw-version").update(hash).digest("base64url").slice(0, 10);
}

export function createToken(payload: SessionPayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body, secret)}`;
}

export function verifyToken(token: string | undefined, secret: string, now = Date.now()): SessionPayload | null {
  if (!token || !secret) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = Buffer.from(sign(body, secret));
  const got = Buffer.from(sig);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString()) as SessionPayload;
    if (typeof p.exp !== "number" || p.exp < now) return null;
    return p;
  } catch {
    return null;
  }
}
