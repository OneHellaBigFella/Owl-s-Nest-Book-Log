import { NextResponse } from "next/server";
import { z } from "zod";
import { COOKIE_NAME, SESSION_DAYS, authConfig, isProd } from "@/lib/auth/config";
import { createToken, passwordVersion, verifyPassword } from "@/lib/auth/crypto";

// Simple per-instance brute-force brake.
const failures: number[] = [];
const WINDOW = 15 * 60_000;

export async function POST(req: Request) {
  const cfg = authConfig();
  if (cfg.error) return NextResponse.json({ error: cfg.error }, { status: 500 });
  const now = Date.now();
  while (failures.length && now - failures[0] > WINDOW) failures.shift();
  if (failures.length >= 10)
    return NextResponse.json({ error: "Too many attempts. Wait a few minutes." }, { status: 429 });

  const body = z.object({ password: z.string().min(1).max(500) }).safeParse(await req.json().catch(() => ({})));
  if (!body.success || !verifyPassword(body.data.password, cfg.hash)) {
    failures.push(now);
    await new Promise((r) => setTimeout(r, 400 + failures.length * 150));
    return NextResponse.json({ error: "That's not the password." }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE_NAME, createToken({ exp: now + SESSION_DAYS * 86400_000, v: passwordVersion(cfg.hash) }, cfg.secret), {
    httpOnly: true,
    secure: isProd(),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  return res;
}
