import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { devMode, supabaseConfigured, supabaseKey, supabaseUrl } from "@/lib/supabase/env";

/** Every page and API route needs a signed-in Supabase user, except sign-in, the
 * auth callback, the privacy page and static PWA assets. Also refreshes the session cookie. */
export async function proxy(req: NextRequest) {
  if (devMode()) return NextResponse.next();
  if (!supabaseConfigured())
    return new NextResponse("Shelf isn't configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.", { status: 503 });

  let res = NextResponse.next({ request: req });
  const sb = createServerClient(supabaseUrl(), supabaseKey(), {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of list) res.cookies.set(name, value, options);
      },
    },
  });
  const { data } = await sb.auth.getClaims();
  if (data?.claims?.sub) return res;

  const { pathname, search } = req.nextUrl;
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Not signed in", code: "unauthorized" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!login|auth/|privacy|_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icons/|apple-icon|icon).*)",
  ],
};
