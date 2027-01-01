import { NextResponse } from "next/server";
import { ClothsyApiError, getClothsyProvider } from "@/lib/clothsy/provider";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

function providerStatus(error: ClothsyApiError): number {
  if (error.code === "RATE_LIMITED") return 429;
  if (error.status === 504) return 504;
  if (error.status === 404) return 404;
  if (error.status === 401 || error.status >= 500) return 503;
  return 502;
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  if (!id || id.length > 128 || !/^[A-Za-z0-9_-]+$/.test(id)) {
    return NextResponse.json(
      { ok: false, code: "INVALID_JOB_ID", message: "The try-on reference is invalid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const job = await getClothsyProvider().getTryOn(id);
    return NextResponse.json(
      { ok: true, ...job },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof ClothsyApiError) {
      return NextResponse.json(
        { ok: false, code: error.code, message: error.message },
        { status: providerStatus(error), headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { ok: false, code: "CLOTHSY_POLL_FAILED", message: "DRAPE could not check the try-on status. Please retry." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
