import { NextResponse } from "next/server";
import { ClothsyApiError, getClothsyProvider } from "@/lib/clothsy/provider";
import { MAX_IMAGE_BYTES, prepareImage } from "@/lib/images/prepare";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACCEPTED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

type ImageFormField = FormDataEntryValue | null;

function isFile(value: ImageFormField): value is File {
  return typeof File !== "undefined" && value instanceof File;
}

function response(message: string, code: string, status: number) {
  return NextResponse.json(
    { ok: false, code, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function providerStatus(error: ClothsyApiError): number {
  if (error.code === "INSUFFICIENT_CREDITS") return 402;
  if (error.code === "RATE_LIMITED") return 429;
  if (error.status === 413) return 413;
  if (error.status === 422) return 422;
  if (error.status === 504) return 504;
  if (error.status === 401 || error.status >= 500) return 503;
  return 502;
}

export async function POST(request: Request) {
  if (!process.env.CLOTHSY_API_KEY) {
    return response(
      "Clothsy is not configured yet. Your photos were not sent and no credit was used.",
      "CLOTHSY_KEY_MISSING",
      503,
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return response("The upload could not be read. Please choose the images again.", "INVALID_FORM", 400);
  }

  const person = form.get("personPhoto");
  const garment = form.get("garmentPhoto");
  const consent = form.get("consent") === "true";
  const garmentTitle = String(form.get("garmentTitle") ?? "").trim().slice(0, 120);
  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim();

  if (!isFile(person) || !isFile(garment)) {
    return response("Add both a person photo and a garment photo.", "MISSING_IMAGE", 400);
  }
  if (!consent) {
    return response(
      "Confirm the adult photo, image rights and Clothsy's 90-day data use before uploading.",
      "CONSENT_REQUIRED",
      400,
    );
  }
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{8,128}$/.test(idempotencyKey)) {
    return response("The request could not be identified safely. Please try again.", "INVALID_IDEMPOTENCY_KEY", 400);
  }

  for (const file of [person, garment]) {
    if (!ACCEPTED_TYPES.has(file.type)) {
      return response("Use a JPEG, PNG, WebP or AVIF image.", "UNSUPPORTED_IMAGE_TYPE", 415);
    }
    if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
      return response("Each source image must be 2 MB or smaller after browser compression.", "IMAGE_SIZE_LIMIT", 413);
    }
  }

  try {
    const [personPrepared, garmentPrepared] = await Promise.all([
      prepareImage(Buffer.from(await person.arrayBuffer())),
      prepareImage(Buffer.from(await garment.arrayBuffer())),
    ]);

    const provider = getClothsyProvider();
    const job = await provider.createTryOn({
      personImage: personPrepared.bytes,
      garmentImage: garmentPrepared.bytes,
      garmentTitle: garmentTitle || undefined,
      consent: true,
      idempotencyKey,
    });

    return NextResponse.json(
      { ok: true, jobId: job.id, status: job.status },
      { status: 202, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof ClothsyApiError) {
      return response(error.message, error.code, providerStatus(error));
    }
    if (error instanceof Error && error.message === "CLOTHSY_API_KEY is not configured.") {
      return response("Clothsy is not configured yet. Your photos were not sent and no credit was used.", "CLOTHSY_KEY_MISSING", 503);
    }
    const message = error instanceof Error ? error.message : "An image could not be prepared.";
    return response(message, "IMAGE_PREPARATION_FAILED", 422);
  }
}
