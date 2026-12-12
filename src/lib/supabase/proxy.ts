import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/paths";
import { supabasePublicEnv } from "@/lib/supabase/env";

const PUBLIC_PREFIXES = ["/login", "/signup", "/auth"];

export async function updateSession(request: NextRequest) {
  const env = supabasePublicEnv();
  if (!env) return NextResponse.next({ request });

  const path = request.nextUrl.pathname;
  const code = request.nextUrl.searchParams.get("code");

  // Google sometimes returns the sign-in code to the site root or /login.
  // Finish it on the callback. Do not refresh the session on that request:
  // a refresh here overwrites the cookies the callback is about to set.
  if (code && path !== "/auth/callback") {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    return NextResponse.redirect(url);
  }
  if (path === "/auth/callback") return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isPublic = PUBLIC_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
  const isAsset = path.startsWith("/api/prayer-times");

  if (!user && !isPublic && !isAsset && !path.startsWith("/api")) {
    const url = request.nextUrl.clone();
    const next = safeNext(`${url.pathname}${url.search}`);
    url.pathname = "/login";
    url.search = "";
    if (next) url.searchParams.set("next", next);
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => {
      redirect.cookies.set(cookie);
    });
    return redirect;
  }

  if (user && (path === "/login" || path === "/signup")) {
    const url = request.nextUrl.clone();
    const next = safeNext(url.searchParams.get("next")) ?? "/";
    const dest = new URL(next, request.url);
    url.pathname = dest.pathname;
    url.search = dest.search;
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => {
      redirect.cookies.set(cookie);
    });
    return redirect;
  }

  return response;
}
