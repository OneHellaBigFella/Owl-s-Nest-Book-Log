import { passwordVersion, verifyToken } from "./crypto";

export const COOKIE_NAME = "shelf_session";
export const SESSION_DAYS = 90;

const DEV_SECRET = "dev-only-insecure-secret-change-me-0123456789";
/** Hash of the password "shelf", used ONLY when running locally without APP_PASSWORD_HASH. */
const DEV_HASH = "scrypt$16384$8$1$A7FdA8gGm3F-ovDuFaQskw$rVZRDHBhUFqghsgSBraQ055lPQ0b-vpmEuq-Bt9ELk0";

export const isProd = () => process.env.NODE_ENV === "production";

export function authConfig(): { secret: string; hash: string; usingDevDefaults: boolean; error?: string } {
  const secret = process.env.SESSION_SECRET ?? "";
  const hash = process.env.APP_PASSWORD_HASH ?? "";
  if (secret && hash) {
    if (secret.length < 32) return { secret, hash, usingDevDefaults: false, error: "SESSION_SECRET must be at least 32 characters." };
    return { secret, hash, usingDevDefaults: false };
  }
  if (isProd())
    return { secret: "", hash: "", usingDevDefaults: false, error: "APP_PASSWORD_HASH and SESSION_SECRET must be set." };
  return { secret: secret || DEV_SECRET, hash: hash || DEV_HASH, usingDevDefaults: !hash };
}

export function isValidSession(token: string | undefined): boolean {
  const cfg = authConfig();
  if (cfg.error) return false;
  const p = verifyToken(token, cfg.secret);
  return !!p && p.v === passwordVersion(cfg.hash);
}
