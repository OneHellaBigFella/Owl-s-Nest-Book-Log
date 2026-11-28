import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_NAME, isValidSession } from "@/lib/auth/config";

/** Every page and API route requires a valid signed session cookie, except
 * the login page/endpoint and static PWA assets. */
export function proxy(req: NextRequest) {
  if (isValidSession(req.cookies.get(COOKIE_NAME)?.value)) return NextResponse.next();
  const { pathname, search } = req.nextUrl;
  if (pathname.startsWith("/api/"))
    return NextResponse.json({ error: "Not signed in", code: "unauthorized" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!login|api/login|_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/|apple-icon|icon).*)",
  ],
};
