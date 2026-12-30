import { publicOnlyUnavailableResponse } from "@/lib/site-mode-guard";
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";

import {
  DEFAULT_AUTHENTICATED_PATH,
  getSafeAuthRedirect,
} from "@/lib/auth/trusted-redirect";
import {
  getPublicRequestOrigin,
  resolveAuthDestination,
} from "@/lib/auth/public-origin";
import {
  applyAuthResponseHeaders,
  isSharedSessionCookieName,
  readAuthCookieInventory,
  retireSupersededAuthCookies,
} from "@/lib/supabase/auth-cookie-cleanup";
import {
  getSupabaseCookieHostname,
  getSupabaseCookieOptions,
  mergeSupabaseCookieOptions,
} from "@/lib/supabase/cookie-options";

/**
 * Email-confirmation landing pad.
 *
 * When a visitor clicks the verification link in their confirmation
 * email, Supabase redirects here with `token_hash` and `type` in the
 * query string. This route verifies the OTP, mints the session cookie,
 * and sends the visitor to the authenticated area — the same pattern
 * the OAuth callback uses, but for email verification instead of a
 * PKCE code exchange.
 */
export async function GET(request: NextRequest) {
  const unavailable = publicOnlyUnavailableResponse();
  if (unavailable) return unavailable;

  const { searchParams } = request.nextUrl;
  const origin = getPublicRequestOrigin(request);

  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = getSafeAuthRedirect(
    searchParams.get("next"),
    DEFAULT_AUTHENTICATED_PATH,
  );

  if (!tokenHash || !type) {
    return redirectToLogin(origin, "confirm");
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error("[EMAIL_CONFIRM_ERROR]", "Missing Supabase environment");
    return redirectToLogin(origin, "unknown");
  }

  const response = NextResponse.redirect(
    resolveAuthDestination(origin, next),
  );
  const hostname = getSupabaseCookieHostname(request.headers);

  try {
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookieOptions: getSupabaseCookieOptions(hostname),
      cookies: {
        /* Only what the exchange needs (the PKCE verifier and the like):
           no stored session, which it never reads but auth-js would load,
           and which may be any shape at all. Every copy of it is retired
           below once the new session is written. */
        getAll() {
          return request.cookies
            .getAll()
            .filter(({ name }) => !isSharedSessionCookieName(name));
        },
        setAll(cookiesToSet, headersToSet) {
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(
              name,
              value,
              mergeSupabaseCookieOptions(hostname, options),
            );
          }

          /* Supabase's anti-cache headers: this redirect carries the
             visitor's session in Set-Cookie. */
          applyAuthResponseHeaders(response, headersToSet);
        },
      },
    });

    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });

    if (error) {
      console.error("[EMAIL_CONFIRM_VERIFY_ERROR]", error.message);
      return redirectToLogin(origin, "confirm");
    }

    /* The Auth API's own answer decides. A second round-trip here could
       fail transiently after the link was consumed and the session
       written onto `response`, and the login redirect returned instead
       would throw that session away. */
    if (!data.session || !data.user) {
      return redirectToLogin(origin, "session");
    }
  } catch (err) {
    console.error("[EMAIL_CONFIRM_ERROR]", err);
    return redirectToLogin(origin, "unknown");
  }

  /* The session was just written in the canonical scope. Every other
     copy of every session name the browser sent is now stale, in both
     scopes: the proxy passed this route the browser's whole inventory,
     so none is missed. The response's own writes stand. */
  retireSupersededAuthCookies(readAuthCookieInventory(request), response);

  return response;
}

function redirectToLogin(origin: string, code: string) {
  const loginUrl = new URL("/login", origin);
  loginUrl.searchParams.set("auth_error", code);
  return NextResponse.redirect(loginUrl);
}
