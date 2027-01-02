const MAX_PNG_BYTES = 1024 * 1024; // 1 MB
const MAX_WIDTH_PX = 1920;
const WEBP_QUALITY = 0.85;

export interface WebpConversionResult {
  blob: Blob;
  filename: string;
  skipped: boolean;
  originalSize: number;
  newSize: number;
}

/**
 * Convert an image Blob/File to WebP using browser Canvas.
 * Preserves aspect ratio when `maxWidth` is set (> 0).
 * Marks `skipped: true` if the WebP result is not smaller than the original.
 */
export async function convertImageToWebp(
  source: Blob,
  filename: string,
  options: { quality?: number; maxWidth?: number } = {},
): Promise<WebpConversionResult> {
  const quality = Math.min(0.95, Math.max(0.5, options.quality ?? WEBP_QUALITY));
  const maxWidth = options.maxWidth ?? MAX_WIDTH_PX;
  const baseName = filename.replace(/\.(png|jpe?g)$/i, '') || 'image';
  const outName = `${baseName}.webp`;

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(source);
    const needsResize = maxWidth > 0 && bitmap.width > maxWidth;
    const scale = needsResize ? maxWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        blob: source,
        filename,
        skipped: true,
        originalSize: source.size,
        newSize: source.size,
      };
    }
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', quality),
    );
    if (!blob || blob.size >= source.size) {
      return {
        blob: source,
        filename,
        skipped: true,
        originalSize: source.size,
        newSize: blob ? blob.size : source.size,
      };
    }
    return {
      blob,
      filename: outName,
      skipped: false,
      originalSize: source.size,
      newSize: blob.size,
    };
  } catch {
    return {
      blob: source,
      filename,
      skipped: true,
      originalSize: source.size,
      newSize: source.size,
    };
  } finally {
    bitmap?.close?.();
  }
}

/**
 * Optionally compress/resize large PNG images to WebP (85% quality, max 1920px wide).
 * Returns the original file if not a PNG, small enough, or if canvas conversion fails.
 */
export async function maybeCompressImage(file: File, enabled: boolean): Promise<File> {
  if (!enabled) return file;
  const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
  if (!isPng) return file;

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const needsResize = bitmap.width > MAX_WIDTH_PX;
    const needsCompress = file.size > MAX_PNG_BYTES;
    if (!needsResize && !needsCompress) return file;
  } catch {
    return file;
  } finally {
    bitmap?.close?.();
  }

  const res = await convertImageToWebp(file, file.name, {
    quality: WEBP_QUALITY,
    maxWidth: MAX_WIDTH_PX,
  });
  if (res.skipped) return file;
  return new File([res.blob], res.filename, { type: 'image/webp' });
}
