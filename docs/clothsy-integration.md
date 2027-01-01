# Clothsy integration and operations

This document describes the live DRAPE-to-Clothsy request path. It contains no API credentials.

## Request flow

1. The browser requires the user to confirm the consent statement before submission.
2. The browser compresses the selected images. The server validates the multipart form and prepares both images as JPEG using Sharp.
3. DRAPE uploads the person image and garment image to Clothsy's `POST /api/v1/images` endpoint using multipart `file` fields.
4. Clothsy returns an image ID for each upload. Uploaded IDs are account-scoped and valid for 24 hours.
5. DRAPE submits `personImageId`, `garmentImageId`, optional `title`, and `consent: true` to `POST /api/v1/tryons`, with an `Idempotency-Key` header.
6. Clothsy returns HTTP 202 and a pending job ID.
7. The browser polls DRAPE's `GET /api/try-on/{id}` endpoint. The server calls Clothsy's `GET /api/v1/tryons/{id}` endpoint and returns the state.
8. On success, DRAPE displays the provider's result URL. The URL is temporary and publicly accessible to anyone who has it for 24 hours.

## Image handling

- Clothsy accepts JPEG or PNG images up to 4 MB per file.
- DRAPE's provider pipeline sends JPEG.
- The server auto-orients, resizes to a maximum 1,600 px longest edge, and re-encodes to strip source metadata.
- The provider-bound image is uploaded as bytes; DRAPE does not require a public CDN URL or object-storage bucket.
- Clothsy image uploads are free and can be reused for try-ons during their 24-hour validity period. DRAPE currently uploads both selected images for each new submission.

## Credits and idempotency

- A successful try-on uses one credit.
- Clothsy states that failed or unstartable try-ons have their credit returned.
- Reuse the same idempotency key when retrying an ambiguous create request. Do not generate a new key until the previous request's outcome is known.
- The browser stores only the request fingerprint, request key and garment title in tab-scoped session storage while the create outcome is uncertain. It does not store source photo bytes or the API key.
- The production Vercel Firewall limits POST requests to `/api/try-on` to three per IP per 600 seconds. Rate-limit counters are regional, so this is not a global quota or hard credit budget.

## Consent and retention

DRAPE's current product flow only accepts adult (18+) photos. It requires the pictured person to agree to the try-on and the submitter to have rights to the garment image. The consent text discloses that the photos and output are sent to Clothsy AI and retained for 90 days for quality checks and AI training/improvement.

Clothsy states that unused uploads are deleted automatically within two days. When used in a try-on, the person photo, garment image and generated result are retained for 90 days. The result link can be opened by anyone who has it for 24 hours. Do not submit photos without the required permission.

## Environment

Set `CLOTHSY_API_KEY` only on the server:

- Local: `.env.local` (ignored by Git).
- Vercel: Project Settings → Environment Variables → Production.

Do not use `NEXT_PUBLIC_CLOTHSY_API_KEY`. Do not commit credentials.

`GET /api/status` reports whether the environment variable is non-empty. It does not make a request to Clothsy and does not prove that the key is valid.

## Error handling

The provider maps documented Clothsy responses into user-facing messages for invalid credentials, insufficient credits, image rejection, unsupported files, rate limits, unavailable service and timeouts. If the create request times out after Clothsy may have accepted it, retry with the original idempotency key.

## API contract references

- [Clothsy image upload](https://clothsyai.fabricvton.com/docs/api/endpoints/upload-image)
- [Clothsy create try-on](https://clothsyai.fabricvton.com/docs/api/endpoints/create-tryon)
- [Clothsy get try-on](https://clothsyai.fabricvton.com/docs/api/endpoints/get-try-on)
- [Clothsy photos and AI](https://clothsyai.fabricvton.com/photos-and-ai)
- [Clothsy API terms](https://clothsyai.fabricvton.com/tos)
