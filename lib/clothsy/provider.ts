import type { ClothsyProvider as ClothsyProviderContract, TryOnInput, TryOnJob, TryOnStatus } from "./types";

const CLOTHSY_API_BASE = "https://api.clothsyai.fabricvton.com/api/v1";
const UPLOAD_TIMEOUT_MS = 30_000;
const CREATE_TIMEOUT_MS = 30_000;
const POLL_TIMEOUT_MS = 15_000;

export class ClothsyApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "ClothsyApiError";
    this.status = status;
    this.code = code;
  }
}

type ClothsyUploadResponse = {
  id?: unknown;
  expiresAt?: unknown;
};

type ClothsyCreateResponse = {
  id?: unknown;
  status?: unknown;
  pollUrl?: unknown;
};

type ClothsyPollResponse = {
  id?: unknown;
  status?: unknown;
  resultUrl?: unknown;
  message?: unknown;
};

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function parseJson(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function clothsyFetch(
  path: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const apiKey = process.env.CLOTHSY_API_KEY;
  if (!apiKey) throw new Error("CLOTHSY_API_KEY is not configured.");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${apiKey}`);
  try {
    return await fetch(`${CLOTHSY_API_BASE}${path}`, {
      ...init,
      headers,
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ClothsyApiError(
        "Clothsy did not respond before the request timed out. Retry safely; DRAPE will reuse the same idempotency key for try-on creation.",
        504,
        "CLOTHSY_TIMEOUT",
      );
    }
    if (error instanceof ClothsyApiError) throw error;
    throw new ClothsyApiError(
      "DRAPE could not reach Clothsy. Check the connection and retry.",
      503,
      "CLOTHSY_UNAVAILABLE",
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function parseApiError(response: Response): Promise<ClothsyApiError> {
  const body = parseJson(await response.text());
  const code = readString(body.code) ?? readString(body.error) ?? `HTTP_${response.status}`;
  const messages: Record<string, string> = {
    INVALID_API_KEY: "Clothsy rejected the configured API key. Check CLOTHSY_API_KEY in Vercel.",
    INSUFFICIENT_CREDITS: "The Clothsy account has no try-on credits remaining.",
    CONSENT_REQUIRED: "Clothsy requires valid photo-use consent before starting a try-on.",
    INVALID_IMAGE_ID: "Clothsy could not use one of the uploaded photos. Upload both photos again.",
    UNSUPPORTED_IMAGE: "Clothsy accepts JPEG or PNG images only.",
    IMAGE_TOO_LARGE: "One of the prepared photos exceeds Clothsy's 4 MB limit.",
    PERSON_PHOTO_REJECTED: "Clothsy could not verify that the photo shows one eligible adult. Try a clear, full-length photo of one adult person.",
    GARMENT_REJECTED: "Clothsy could not use this garment image. Try a clear image showing one garment.",
    IMAGE_REJECTED: "Clothsy rejected one of the images. Choose different photos.",
    RATE_LIMITED: "Clothsy is receiving too many requests. Wait briefly before trying again.",
    UNAVAILABLE: "Clothsy is temporarily unavailable. Please retry shortly.",
    START_FAILED: "Clothsy could not start this try-on. No credit was used; retry the same request.",
    INTERNAL_ERROR: "Clothsy encountered an internal error. Retry the request using the same idempotency key.",
  };
  return new ClothsyApiError(
    messages[code] ?? "Clothsy could not process this request. Please try again.",
    response.status,
    code,
  );
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw await parseApiError(response);
  try {
    return (await response.json()) as T;
  } catch {
    throw new ClothsyApiError(
      "Clothsy returned an unreadable response. No result has been confirmed.",
      502,
      "CLOTHSY_INVALID_RESPONSE",
    );
  }
}

async function uploadImage(bytes: Buffer, filename: string): Promise<string> {
  const form = new FormData();
  const jpegBytes = new Uint8Array(bytes);
  const image = new Blob([jpegBytes], { type: "image/jpeg" });
  form.set("file", image, filename);

  const response = await clothsyFetch(
    "/images",
    { method: "POST", body: form },
    UPLOAD_TIMEOUT_MS,
  );
  const payload = await readJson<ClothsyUploadResponse>(response);
  const imageId = readString(payload.id);
  if (!imageId?.startsWith("img_")) {
    throw new ClothsyApiError(
      "Clothsy accepted the upload but did not return a valid image ID.",
      502,
      "CLOTHSY_INVALID_UPLOAD_RESPONSE",
    );
  }
  return imageId;
}

function isTryOnStatus(value: unknown): value is TryOnStatus {
  return value === "pending" || value === "success" || value === "failed";
}

function safeResultUrl(value: unknown): string | undefined {
  const candidate = readString(value);
  if (!candidate) return undefined;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.hostname !== "api.clothsyai.fabricvton.com") return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export class ClothsyProviderClient implements ClothsyProviderContract {
  async createTryOn(input: TryOnInput): Promise<TryOnJob> {
    // Uploads are free. Clothsy accepts image IDs for both the person and garment,
    // so DRAPE does not need to expose either image through a public URL.
    const [personImageId, garmentImageId] = await Promise.all([
      uploadImage(input.personImage, "person.jpg"),
      uploadImage(input.garmentImage, "garment.jpg"),
    ]);

    const response = await clothsyFetch(
      "/tryons",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": input.idempotencyKey,
        },
        body: JSON.stringify({
          personImageId,
          garmentImageId,
          ...(input.garmentTitle ? { title: input.garmentTitle.slice(0, 120) } : {}),
          consent: input.consent,
        }),
      },
      CREATE_TIMEOUT_MS,
    );

    const payload = await readJson<ClothsyCreateResponse>(response);
    const id = readString(payload.id);
    if (!id || id.length > 128 || !/^[A-Za-z0-9_-]+$/.test(id)) {
      throw new ClothsyApiError(
        "Clothsy started a request but returned an invalid job ID.",
        502,
        "CLOTHSY_INVALID_JOB_RESPONSE",
      );
    }
    if (payload.status !== "pending") {
      throw new ClothsyApiError(
        "Clothsy returned an unexpected try-on state.",
        502,
        "CLOTHSY_INVALID_JOB_RESPONSE",
      );
    }

    return { id, status: "pending" };
  }

  async getTryOn(id: string): Promise<TryOnJob> {
    const response = await clothsyFetch(
      `/tryons/${encodeURIComponent(id)}`,
      { method: "GET" },
      POLL_TIMEOUT_MS,
    );
    const payload = await readJson<ClothsyPollResponse>(response);
    const returnedId = readString(payload.id);
    if (returnedId && returnedId !== id) {
      throw new ClothsyApiError(
        "Clothsy returned a different try-on than the one requested.",
        502,
        "CLOTHSY_JOB_MISMATCH",
      );
    }
    if (!isTryOnStatus(payload.status)) {
      throw new ClothsyApiError(
        "Clothsy returned an unknown try-on status.",
        502,
        "CLOTHSY_INVALID_JOB_RESPONSE",
      );
    }

    if (payload.status === "success") {
      const resultUrl = safeResultUrl(payload.resultUrl);
      if (!resultUrl) {
        throw new ClothsyApiError(
          "Clothsy marked the try-on successful but did not return a valid result image URL.",
          502,
          "CLOTHSY_INVALID_RESULT_URL",
        );
      }
      return { id, status: "success", resultUrl };
    }

    return {
      id,
      status: payload.status,
      resultUrl: null,
      ...(payload.status === "failed"
        ? { message: readString(payload.message) ?? "The try-on did not finish. Clothsy says the credit has been returned." }
        : {}),
    };
  }
}

export function getClothsyProvider(): ClothsyProviderContract {
  if (!process.env.CLOTHSY_API_KEY) {
    throw new Error("CLOTHSY_API_KEY is not configured.");
  }
  return new ClothsyProviderClient();
}
