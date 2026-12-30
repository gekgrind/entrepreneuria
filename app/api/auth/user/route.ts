import { NextResponse } from "next/server";

import { getUser } from "@/lib/auth/get-user";
import { publicOnlyUnavailableResponse } from "@/lib/site-mode-guard";

export async function GET() {
  const unavailable = publicOnlyUnavailableResponse();
  if (unavailable) return unavailable;

  const user = await getUser();

  return NextResponse.json(
    { user },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
