import sharp from "sharp";

/** Maximum browser-upload size accepted by DRAPE before server preparation. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGE_EDGE = 1600;
export const MAX_PROVIDER_IMAGE_BYTES = 4 * 1024 * 1024;

export type PreparedImage = {
  bytes: Buffer;
  width: number;
  height: number;
  format: "jpeg";
  sourceFormat: string | undefined;
};

/**
 * Decode, auto-orient and re-encode as JPEG without retaining EXIF metadata.
 * Clothsy accepts JPEG and PNG only; the provider boundary uses JPEG for both
 * uploaded photos. This function performs local processing only.
 */
export async function prepareImage(input: Buffer): Promise<PreparedImage> {
  const decoded = sharp(input, { failOn: "error", limitInputPixels: 40_000_000 });
  const source = await decoded.metadata();

  if (!source.width || !source.height) {
    throw new Error("The image has no readable dimensions.");
  }

  const bytes = await sharp(input, {
    failOn: "error",
    limitInputPixels: 40_000_000,
  })
    .rotate()
    .resize({
      width: MAX_IMAGE_EDGE,
      height: MAX_IMAGE_EDGE,
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 84, mozjpeg: true })
    .toBuffer();

  if (bytes.byteLength > MAX_PROVIDER_IMAGE_BYTES) {
    throw new Error("The prepared photo is larger than Clothsy's 4 MB upload limit. Choose a smaller or simpler image.");
  }

  const prepared = await sharp(bytes).metadata();
  if (!prepared.width || !prepared.height) {
    throw new Error("The image could not be normalised.");
  }

  return {
    bytes,
    width: prepared.width,
    height: prepared.height,
    format: "jpeg",
    sourceFormat: source.format,
  };
}
