import { NextResponse } from "next/server";

import { publicOnlyUnavailableResponse } from "@/lib/site-mode-guard";
/*
 * What refreshSessionThroughServer calls. The proxy refreshes the session
 * on the way here and says whether it could (`X-Auth-Session`); this
 * handler reads and writes nothing, so no second Supabase client can
 * refresh the same session or remove it during an Auth API outage.
 */
export function GET() {
  const unavailable = publicOnlyUnavailableResponse();
  if (unavailable) return unavailable;

  return new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}
