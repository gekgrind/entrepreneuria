import { notFound } from "next/navigation";

import { isPublicOnlySite } from "./site-mode";

/*
 * Second line of defence behind proxy.ts. The proxy is routing, not an
 * authorization boundary, so the private routes and actions also refuse on
 * their own in a public-only build (lib/site-mode.ts).
 */

/** For the top of a private route handler: a 503 to return, or null to continue. */
export function publicOnlyUnavailableResponse(): Response | null {
  if (!isPublicOnlySite()) return null;
  return Response.json(
    { error: "This service is not available." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}

/** For the top of a private layout or page: renders the 404 page. */
export function requireFullSite(): void {
  if (isPublicOnlySite()) notFound();
}

/** For the top of a server action, before it reads anything. */
export function assertFullSiteAction(): void {
  if (isPublicOnlySite()) throw new Error("This action is not available.");
}
