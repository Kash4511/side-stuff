import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { blankFreshAccount } from "@/lib/blank-account";
import { safeNext } from "@/lib/paths";
import { supabasePublicEnv } from "@/lib/supabase/env";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const fromQuery = url.searchParams.get("next");
  let fromCookie: string | null = null;
  const rawCookie = request.cookies.get("streaks-next")?.value;
  if (rawCookie) {
    try {
      fromCookie = decodeURIComponent(rawCookie);
    } catch {
      fromCookie = null;
    }
  }
  const next = safeNext(fromQuery ?? fromCookie) ?? "/";
  const env = supabasePublicEnv();

  if (code && env) {
    const success = NextResponse.redirect(new URL(next, url.origin));
    success.cookies.set("streaks-next", "", { path: "/", maxAge: 0 });
    const supabase = createServerClient(env.url, env.key, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            success.cookies.set(name, value, options);
          });
        },
      },
    });
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      if (request.cookies.get("streaks-blank")?.value === "1") {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) await blankFreshAccount(supabase, user.id);
        success.cookies.set("streaks-blank", "", { path: "/", maxAge: 0 });
      }
      return success;
    }
  }

  return NextResponse.redirect(new URL("/login?error=auth", url.origin));
}
