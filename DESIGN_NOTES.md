# DRAPE design notes

## Quality definition

DRAPE should feel like a considered fashion-editorial tool: a distinctive, calm presentation wrapped around a trustworthy, straightforward try-on workflow.

## Visual system

- **Display type:** Bodoni Moda, selected for its fashion-editorial contrast and expressive forms.
- **Interface type:** Source Sans 3, selected for legibility in compact controls and longer consent text.
- **Surfaces:** ink and near-black hero surfaces, cool slate workbench panels and light neutral content sections.
- **Accent:** restrained lime for the primary action and meaningful interaction states.
- **Imagery:** fashion-focused garment studies and model photography, kept separate from genuine provider-generated results.
- **Composition:** asymmetrical editorial hero, garment imagery, a clear workbench split between source inputs and output inspection, and a compact integrity statement.

## Interaction principles

- Keep source upload, consent and generation states explicit.
- Make it clear when images are sent to Clothsy.
- Distinguish a pending job from a completed result.
- Display only the real provider-generated image; do not fabricate alternate outputs.
- Keep zoom, pan and manual garment-region inspection available for visual exploration.
- Never describe a visual result as a size recommendation or physical-fit prediction.

## Design references

- `UNVIBE.md` is included as a design-quality reference and credits its author in the source file.
- The landing-page composition was informed by an uploaded Carty reference; DRAPE uses its own name, copy, colours and fashion product assets.

## Retired concept

An earlier prototype used two simulated volume variations. That concept was removed when the real Clothsy API contract was implemented: the API returns one genuine try-on image per request and does not expose a size or volume-adjustment parameter. Old screenshots and wording that refer to two sizes or simulated volume should not be used in the submission.
