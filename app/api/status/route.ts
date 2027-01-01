import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const hasKey = Boolean(process.env.CLOTHSY_API_KEY);
  return NextResponse.json(
    {
      provider: "clothsy",
      credentialsPresent: hasKey,
      integrationReady: hasKey,
      state: hasKey ? "configured" : "waiting-for-credentials",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
