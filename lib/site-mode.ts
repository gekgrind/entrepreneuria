/**
 * Site mode — which part of this app a build may serve.
 *
 *   NEXT_PUBLIC_SITE_MODE
 *     unset / anything else   (default) public-only: marketing pages, the
 *                             Library and the Websites showcase. No sign-in,
 *                             accounts, app pages, auth endpoints, AI
 *                             endpoints or server actions, and no Supabase
 *                             configuration needed.
 *     "full"                  the whole app, with its existing auth checks
 *
 * Fail-closed: only the exact string "full" opens the app. next.config.mjs
 * always gives the build an explicit value, set or not, so Next inlines it in
 * the proxy, the server and the browser alike. A release therefore keeps the
 * mode it was built with whatever its runtime environment says; changing it
 * takes a new build (scripts/check-site-build.mts proves this in CI).
 *
 * This only ever removes access. In full mode every existing check (proxy
 * session verification, layouts, route handlers, kill switches) is unchanged.
 */

export type SiteMode = "public" | "full";

export function getSiteMode(
  value: string | undefined = process.env.NEXT_PUBLIC_SITE_MODE,
): SiteMode {
  return value === "full" ? "full" : "public";
}

export function isPublicOnlySite(): boolean {
  return getSiteMode() === "public";
}

/** Where visitors to an unavailable part of the app are sent. */
export const COMING_SOON_PATH = "/coming-soon";

/**
 * Set by the proxy on a request for a page that is not public; the matching
 * rewrite in next.config.mjs turns it into a 404. Sent by a visitor it can
 * only 404 their own request.
 */
export const NOT_PUBLIC_HEADER = "x-site-not-public";

/**
 * Every page a public-only build serves. A page that is not listed is not
 * served, so a new route stays private until it is added here
 * (lib/site-mode.test.ts checks each page in app/ is accounted for).
 */
export const PUBLIC_PAGES: ReadonlySet<string> = new Set([
  "/",
  "/about",
  "/acceptable-use",
  "/ai-transparency",
  "/architecta",
  COMING_SOON_PATH,
  "/compliance",
  "/contact",
  "/cookies",
  "/data-deletion",
  "/directorium",
  "/library",
  "/pricing",
  "/privacy",
  "/prospra",
  "/security",
  "/services",
  "/services/templates",
  "/services/websites",
  "/status",
  "/subprocessors",
  "/synceri",
  "/terms",
  "/tools",
  "/trust",
  "/vulnerability-disclosure",
  "/waitlist",
  /* Metadata routes. */
  "/robots.txt",
  "/sitemap.xml",
]);

const PUBLIC_PAGE_PATTERNS = [/^\/services\/industries\/[a-z0-9-]+$/];

/** Unavailable pages a visitor may reach from an old link or bookmark. */
export const COMING_SOON_PREFIXES = [
  "/login",
  "/sign-up",
  "/sign-out",
  "/forgot-password",
  "/reset-password",
  "/dashboard",
  "/account",
  "/settings",
  "/command-center",
  "/onboarding",
  "/chat",
  "/tools",
] as const;

/**
 * The one endpoint left reachable. It has its own release gate
 * (lib/services/websites/gate.ts) and answers 404 unless intake is open.
 */
const PUBLIC_API_PATHS: ReadonlySet<string> = new Set([
  "/api/services/websites/inquiry",
]);

/* Downloads and images under public/. No app route ends in one of these. */
const STATIC_FILE = /\.(?:pdf|docx|xlsx|json|png|jpe?g|webp|svg|gif|ico|txt|webmanifest)$/;

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export type PublicOnlyDecision =
  | "allow"
  /** Known but unavailable page: send the visitor to COMING_SOON_PATH. */
  | "coming-soon"
  /** Endpoint of the private app. */
  | "unavailable"
  /** A write (server actions included) to a page. */
  | "read-only"
  /** Not a public page: answer 404 without rendering it. */
  | "not-found";

const isUnder = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

/** What a public-only build does with a request. Deny is the default. */
export function decidePublicOnlyAccess(
  pathname: string,
  method: string,
): PublicOnlyDecision {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;

  if (PUBLIC_API_PATHS.has(path)) return "allow";
  if (isUnder(path, "/api") || isUnder(path, "/auth")) return "unavailable";
  if (!READ_METHODS.has(method)) return "read-only";
  if (PUBLIC_PAGES.has(path)) return "allow";
  if (PUBLIC_PAGE_PATTERNS.some((pattern) => pattern.test(path))) return "allow";
  if (COMING_SOON_PREFIXES.some((prefix) => isUnder(path, prefix))) return "coming-soon";
  /* Framework assets the proxy matcher does not already skip. */
  if (isUnder(path, "/_next") || path.startsWith("/__nextjs")) return "allow";
  if (STATIC_FILE.test(path)) return "allow";
  return "not-found";
}
