# DRAPE

**See the piece. Before it's yours.**

DRAPE is an AI-powered visual try-on experience for pre-loved fashion. A shopper supplies a photograph of one adult and a seller's photograph of one garment; DRAPE sends the images to Clothsy AI and displays one generated preview. The goal is to help people visualise second-hand clothing before deciding whether to pursue a listing.

> DRAPE provides an AI visual preview. It does not measure garments, recommend sizes, or predict physical fit.

## Project links

- **Live application:** https://drape-smoky.vercel.app/
- **Source repository:** https://github.com/timmyspurs12/drape
- **Demo video:** https://youtu.be/YZk2SZOOhSM (YouTube). The prepared film is 1 minute 57 seconds. Confirm the video's visibility is Public or Unlisted and that playback works when signed out before submitting.

## Hackathon submission

- **Event:** HackTheFashion Global '26
- **Selected track:** Fashion for Everyone — pre-loved fashion and resale
- **Problem:** Listing photographs often show garments on hangers or flat-lays, making it difficult for second-hand shoppers to picture an item on a person.
- **Solution:** A focused virtual try-on flow that combines a shopper photo and a listing image, then presents the real Clothsy-generated result for visual inspection.
- **Impact:** Supports more informed exploration of pre-loved clothing. It is a visual aid, not a fit guarantee or a substitute for garment measurements.

## What works

- Upload a person photo and a single-garment listing photo.
- Browser-side image compression followed by server-side JPEG preparation, orientation correction and metadata removal.
- Direct, server-side image uploads to Clothsy AI; no public bucket or public source-image URL is required.
- Asynchronous Clothsy try-on creation with an idempotency key and a DRAPE polling endpoint.
- Real generated-result display, with zoom, pan and garment-region inspection.
- Light and dark appearance modes.
- Explicit consent before images are sent to Clothsy.
- Clear messaging that generated imagery is not physical-fit advice.

Each successful Clothsy try-on consumes one credit. Image uploads are free. Clothsy reports that failed try-ons are refunded.

## How it works

1. The shopper selects a photo of one adult and a photo containing one garment.
2. The browser compresses the images. DRAPE's server re-encodes them as JPEG, strips camera metadata and limits the longest edge.
3. DRAPE uploads both images to Clothsy's `POST /api/v1/images` endpoint and receives temporary image IDs.
4. DRAPE starts a try-on through `POST /api/v1/tryons`, supplying both image IDs, the garment title (when provided), consent and an idempotency key.
5. The browser polls DRAPE's `GET /api/try-on/{id}` endpoint. DRAPE checks the Clothsy job and returns the genuine result when it is ready.
6. The result is displayed in the workbench for inspection.

See [docs/clothsy-integration.md](docs/clothsy-integration.md) for API, privacy, recovery and operational details.

## Screenshots

Current screenshots must be captured from the merged production version. The repository includes a capture checklist in [docs/screenshots/README.md](docs/screenshots/README.md), but the final desktop and mobile application screenshots still need to be added here before the Devpost submission. Do not reuse the earlier screenshots that showed the retired simulated two-variation interface.

## Technology

- Next.js 15 App Router
- React 19 and TypeScript
- Sharp for server-side image preparation
- Clothsy AI Virtual Try-On REST API
- Self-hosted Bodoni Moda and Source Sans 3 variable fonts
- Vercel for deployment and Firewall rate limiting

## Run locally

### Requirements

- Node.js 22
- npm

### Setup

```bash
git clone https://github.com/timmyspurs12/drape.git
cd drape
npm ci
cp .env.example .env.local
```

Add your Clothsy key to `.env.local`:

```dotenv
CLOTHSY_API_KEY=your_clothsy_api_key
```

Never commit `.env.local`, paste the key into issues, or expose it through a `NEXT_PUBLIC_` variable. The example file intentionally contains no credential.

Start the development server:

```bash
npm run dev
```

Open http://localhost:3000.

### Validation

```bash
npm run lint
npm run typecheck
npm run build
```

These commands also run in GitHub Actions for pushes and pull requests to `main`.

## API routes

| Route | Purpose |
|---|---|
| `GET /api/status` | Reports whether the server has a `CLOTHSY_API_KEY` configured. It does not validate the key against Clothsy. |
| `POST /api/try-on` | Accepts `personPhoto`, `garmentPhoto`, optional `garmentTitle`, consent and an `Idempotency-Key` header; returns a pending job reference. |
| `GET /api/try-on/{id}` | Retrieves the current state of a try-on through the server-side Clothsy adapter. |

## Privacy, consent and data handling

- DRAPE's launch flow is restricted to photographs of adults aged 18 or older.
- The person must agree to the try-on, and the user must have the right to use the garment image.
- The consent screen explains that both photos and the generated result are sent to Clothsy AI and retained for 90 days for quality checks and AI training/improvement.
- Clothsy image IDs are valid for 24 hours. Unused uploaded files are deleted automatically within two days; photos used in a try-on and its result are retained for 90 days under Clothsy's stated policy.
- A generated result URL is temporary and can be opened by anyone who has the link for 24 hours. DRAPE does not store generated result URLs in a permanent application database.
- Do not use photos of minors. Do not submit images without permission.

Read [Clothsy's photo policy](https://clothsyai.fabricvton.com/photos-and-ai) and the API terms before using the service.

## Deployment and credit protection

Deploy with Vercel using the Next.js preset and repository root as the project root. Add `CLOTHSY_API_KEY` as a server-side Production environment variable and redeploy after changing it. Preview credentials should only be added if preview deployments are intentionally allowed to call the paid API.

The production Vercel project has a Firewall rate-limit rule for `POST /api/try-on`: three requests per IP per 600 seconds, returning HTTP 429 when exceeded. Vercel's counters are regional rather than globally shared. This reduces abuse but is not a global credit budget. Before broad public access, add authentication and a durable global or per-user spending limit.

## Design

DRAPE uses Bodoni Moda for editorial display moments and Source Sans 3 for readable interface text. The visual system combines ink and graphite surfaces, cool neutral panels, restrained lime actions and original fashion imagery. The design is guided by the project's included [UNVIBE.md](UNVIBE.md), credited in [ASSET_CREDITS.md](ASSET_CREDITS.md).

## License

The original project source code is released under the MIT License; see [LICENSE](LICENSE). The MIT license does not grant rights to third-party fonts, photographs, generated media, logos or other separately licensed material. See [ASSET_CREDITS.md](ASSET_CREDITS.md) and verify all image rights before submission.
