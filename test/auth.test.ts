import { describe, expect, it } from "vitest";
import { createToken, hashPassword, passwordVersion, verifyPassword, verifyToken } from "@/lib/auth/crypto";
import { normalizePrivateKey } from "@/lib/sheets";

describe("password hashing", () => {
  it("verifies the right password and rejects wrong ones", () => {
    const h = hashPassword("correct horse battery");
    expect(verifyPassword("correct horse battery", h)).toBe(true);
    expect(verifyPassword("correct horse battery ", h)).toBe(false);
    expect(verifyPassword("", h)).toBe(false);
  });

  it("uses a random salt each time", () => {
    expect(hashPassword("same")).not.toBe(hashPassword("same"));
  });

  // Regression: Next.js expands $VAR in .env files, which blanked `$16384` out of the old format
  // and made the correct password fail locally. The hash must survive being pasted into an .env file.
  it("contains no characters that .env files treat specially", () => {
    for (let i = 0; i < 20; i++) expect(hashPassword("pw" + i)).toMatch(/^[A-Za-z0-9._-]+$/);
  });

  it("still accepts hashes made in the old $-separated format", () => {
    const h = hashPassword("legacy pw");
    const legacy = h.split(".").join("$");
    expect(legacy).toContain("$");
    expect(verifyPassword("legacy pw", legacy)).toBe(true);
  });

  it("rejects malformed stored values instead of throwing", () => {
    for (const bad of ["", "nope", "scrypt.1.2", "bcrypt.16384.8.1.aaaa.bbbb", "scrypt.99999999999.8.1.aaaa.bbbb"]) expect(verifyPassword("x", bad)).toBe(false);
  });
});

describe("session tokens", () => {
  const secret = "s".repeat(40);
  const now = 1_800_000_000_000;
  it("round-trips, expires, and rejects tampering or a different secret", () => {
    const t = createToken({ exp: now + 1000, v: "v1" }, secret);
    expect(verifyToken(t, secret, now)).toEqual({ exp: now + 1000, v: "v1" });
    expect(verifyToken(t, secret, now + 2000)).toBeNull();
    expect(verifyToken(t, "other".repeat(10), now)).toBeNull();
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ exp: now + 10 ** 12, v: "v1" })).toString("base64url");
    expect(verifyToken(`${forged}.${sig}`, secret, now)).toBeNull();
    expect(verifyToken(`${body}.${sig.slice(0, -2)}xx`, secret, now)).toBeNull();
    expect(verifyToken(undefined, secret, now)).toBeNull();
    expect(verifyToken("garbage", secret, now)).toBeNull();
  });
  it("changing the password invalidates old cookies (version differs)", () => {
    expect(passwordVersion(hashPassword("a"))).not.toBe(passwordVersion(hashPassword("b")));
  });
});

describe("GOOGLE_PRIVATE_KEY from env vars", () => {
  const pem = "-----BEGIN PRIVATE KEY-----\nAAAA\nBBBB\n-----END PRIVATE KEY-----\n";
  it("accepts literal \\n, wrapping quotes and real newlines", () => {
    const want = pem.trim(); // every form normalises to the same key
    expect(normalizePrivateKey(pem)).toBe(want);
    expect(normalizePrivateKey(pem.replace(/\n/g, "\\n"))).toBe(want);
    expect(normalizePrivateKey(`"${pem.replace(/\n/g, "\\n")}"`)).toBe(want);
    expect(normalizePrivateKey(`'${pem}'`)).toBe(want);
  });
});
