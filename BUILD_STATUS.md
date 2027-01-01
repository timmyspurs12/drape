# DRAPE project status

**Last updated:** 1 January 2027  
**Production application:** https://drape-smoky.vercel.app/  
**Repository:** https://github.com/timmyspurs12/drape

## Delivered

- Editorial DRAPE landing page and responsive workbench.
- Person-photo and garment-photo upload flow.
- Server-side JPEG normalisation with orientation correction and metadata removal.
- Clothsy AI integration for direct image uploads, asynchronous try-on creation and status polling.
- Idempotency-key recovery for uncertain create requests.
- Genuine AI result display with zoom, pan and garment-region inspection.
- Consent wording covering adult-only use, image rights, Clothsy's 90-day retention and AI-improvement use, and the temporary result link.
- Vercel production deployment with `CLOTHSY_API_KEY` configured server-side.
- Vercel Firewall rate limit enabled for `POST /api/try-on`: 3 requests per IP per 600 seconds, HTTP 429 on exceedance.

## Live verification recorded

- `GET /api/status` returned `credentialsPresent: true`, `integrationReady: true`, and `state: "configured"` on the production deployment.
- A live Clothsy try-on completed successfully on 1 January 2027 and the genuine generated result was displayed in DRAPE.
- The owner reported successful local runs of `npm run typecheck`, `npm run lint`, and `npm run build` before the integration was merged.
- Vercel checks for the integration pull request completed successfully.

## Remaining submission tasks

- Add raw screenshots of the current production application for desktop and mobile; see `docs/screenshots/README.md`.
- Upload the 1:57 demo film publicly to YouTube or Vimeo and add the URL to the root README and Devpost.
- Confirm the source/usage rights for every image in `public/images/`; see `ASSET_CREDITS.md`.
- Complete the Devpost project description, attach screenshots, set the selected track and provide the public live link.
- Keep the deployed project available to judges throughout the judging period.

This file is a status record, not a substitute for the live application or independent verification. The `/api/status` endpoint confirms that an environment variable exists; it does not authenticate that key with Clothsy.
