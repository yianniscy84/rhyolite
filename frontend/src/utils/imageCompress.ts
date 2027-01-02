const MAX_PNG_BYTES = 1024 * 1024; // 1 MB
const MAX_WIDTH_PX = 1920;
const WEBP_QUALITY = 0.85;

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

    const scale = needsResize ? MAX_WIDTH_PX / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', WEBP_QUALITY),
    );
    if (!blob || blob.size >= file.size) return file;

    const baseName = file.name.replace(/\.png$/i, '') || 'image';
    return new File([blob], `${baseName}.webp`, { type: 'image/webp' });
  } catch {
    return file;
  } finally {
    bitmap?.close?.();
  }
}
