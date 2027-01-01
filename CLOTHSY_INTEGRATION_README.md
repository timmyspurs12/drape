# DRAPE — Clothsy API integration patch

This patch connects the current DRAPE workbench to the documented Clothsy REST API. It does not include or require the API key.

## What changes

- Re-encodes both source photos on the server as JPEG, auto-orients them, removes source metadata and caps the longest edge at 1,600 px.
- Uploads both JPEGs to `POST /api/v1/images` as multipart `file` fields. These uploads are free and return Clothsy image IDs.
- Starts one real try-on with `POST /api/v1/tryons`, using `personImageId`, `garmentImageId`, optional `title`, `consent: true`, and an idempotency key.
- Polls `GET /api/v1/tryons/{id}` through DRAPE's own `/api/try-on/[id]` route until the job succeeds or fails.
- Displays the one real AI-generated image. It does not fabricate a second size/volume render or claim fit prediction.
- Keeps the result URL as supplied by Clothsy. It is temporary (24 hours) and is not re-encoded, which helps preserve the provider's embedded AI provenance metadata.
- Updates the consent text to disclose the 90-day retention/training use, adult-only DRAPE launch policy, garment-image rights, and the 24-hour shareable result link.

## Files in this patch

- `app/api/status/route.ts`
- `app/api/try-on/route.ts`
- `app/api/try-on/[id]/route.ts` (new polling proxy)
- `lib/clothsy/provider.ts`
- `lib/clothsy/types.ts`
- `lib/images/prepare.ts`
- `components/drape-workbench.tsx`
- `components/comparison-inspector.tsx`

No new npm dependencies are required.

## Install locally

From the repository root, extract this archive with overwrite enabled, then run:

```bash
npm run typecheck
npm run lint
npm run build
```

Do not commit or deploy until all three checks pass in the actual project. The patch was syntax-checked and type-checked against temporary type stubs here, and the provider/routes were exercised with mocked Clothsy responses. No live Clothsy requests were made and no try-on credits were spent in those tests.

## Vercel environment variable

Set the real key in **Project → Settings → Environment Variables** as:

- Name: `CLOTHSY_API_KEY`
- Environment: Production (and Preview too, only if you want preview deployments to call Clothsy)

Never use `NEXT_PUBLIC_CLOTHSY_API_KEY`. Do not put the key in source code, `.env.example`, client JavaScript, GitHub or chat. Redeploy after changing the variable.

The `/api/status` response reports `state: "configured"` when the variable exists and the adapter code is installed. This confirms configuration is present; it is not a live credential-validation request.

## Product and privacy constraints

- One completed try-on image uses one credit. Failed jobs are reported as failed; Clothsy says the credit is returned.
- Uploads are free. Uploaded IDs are valid for 24 hours.
- Clothsy retains photos and result for 90 days for quality checks and AI training/improvement. DRAPE asks for explicit consent before uploading.
- DRAPE's launch UI accepts adult photos (18+) only, a stricter product rule than Clothsy's API minimum-age policy.
- The result link can be opened by anyone who has it for 24 hours. DRAPE does not persist the result URL beyond the current browser session, except that the active job ID is held in session storage to resume polling.
- The preview is labelled AI-generated. It is not a measurement, garment-accuracy score, size recommendation or physical-fit prediction.
- Clothsy's API does not expose a size or volume adjustment parameter. The old simulated two-variation controls have therefore been removed from the live try-on flow.

## Important public-endpoint protection

`POST /api/try-on` is a public endpoint and can spend the account's credits. Before sharing the live site broadly, configure a Vercel Firewall/WAF rate-limit rule for this route. A conservative starting rule is:

> Rate limit POST requests to `/api/try-on` to 3 requests per IP per 10 minutes and return HTTP 429 when the limit is exceeded.

Review and publish the rule in the Vercel project's **Firewall** settings. Vercel documents that rate-limit counters are per region, so this is abuse reduction rather than a global hard cap. See:

- https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting
- https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules

For stricter per-user quotas, add authentication and a durable shared rate-limit store before public launch.
