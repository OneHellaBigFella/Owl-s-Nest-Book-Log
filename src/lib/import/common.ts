import { createHash } from "node:crypto";

/** Lowercase, accent-free, letters and digits only: for comparing titles and names. */
export const norm = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Deterministic UUID (v5-style) from a natural key, so re-running an import finds its own rows. */
export function stableId(key: string): string {
  const h = createHash("sha1").update(key).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

export const lastNameToken = (author: string) => {
  const parts = author.trim().split(/\s+/);
  return norm(parts[parts.length - 1] ?? "");
};

export interface Flag {
  code: string;
  detail: string;
}
