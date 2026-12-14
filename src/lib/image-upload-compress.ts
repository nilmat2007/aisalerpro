export interface CompressedUploadResult {
  blob: Blob;
  ext: string;
  contentType: string;
  preservedAlpha: boolean;
}

/**
 * Determine output format & extension safely:
 * - Transparent-capable types (PNG / WebP) MUST NEVER be converted to JPEG (which turns transparency black).
 * - GIF & SVG are passed through untouched.
 */
export function resolveUploadOutputFormat(mimeType: string, fallbackExt = 'png'): {
  skip: boolean;
  outputMime: string;
  outputExt: string;
  preservesAlpha: boolean;
} {
  const lower = (mimeType || '').toLowerCase();
  if (!lower.startsWith('image/') || lower === 'image/gif' || lower === 'image/svg+xml') {
    return {
      skip: true,
      outputMime: mimeType || 'application/octet-stream',
      outputExt: fallbackExt,
      preservesAlpha: true,
    };
  }
  // WebP natively supports alpha transparency (RGBA) with much smaller size than PNG
  return {
    skip: false,
    outputMime: 'image/webp',
    outputExt: 'webp',
    preservesAlpha: true,
  };
}

/**
 * Client-side image compression for admin poster/logo uploads:
 * - Preserves EXIF orientation via createImageBitmap({ imageOrientation: 'from-image' }) when supported.
 * - Preserves alpha transparency (outputs WebP; falls back to original PNG/WebP if WebP isn't smaller or unsupported).
 * - Never converts transparent PNG logos to JPEG.
 */
export async function compressImageForUpload(
  file: File,
  maxDim: number
): Promise<CompressedUploadResult> {
  const origExt = file.name.split('.').pop()?.toLowerCase() || 'png';
  const format = resolveUploadOutputFormat(file.type, origExt);

  if (format.skip || typeof document === 'undefined') {
    return {
      blob: file,
      ext: format.outputExt,
      contentType: format.outputMime,
      preservedAlpha: format.preservesAlpha,
    };
  }

  let bitmap: ImageBitmap | null = null;
  let objectUrl: string | null = null;

  try {
    let source: CanvasImageSource;
    let width: number;
    let height: number;

    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch {
        bitmap = await createImageBitmap(file);
      }
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
    } else {
      objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image load failed'));
        el.src = objectUrl!;
      });
      source = img;
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
    }

    if (width > maxDim || height > maxDim) {
      if (width >= height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { blob: file, ext: origExt, contentType: file.type, preservedAlpha: true };
    }

    // Keep transparent background (do NOT fillRect with opaque white/black!)
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);

    const compressedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), format.outputMime, 0.82);
    });

    if (
      compressedBlob &&
      compressedBlob.type === format.outputMime &&
      compressedBlob.size < file.size
    ) {
      return {
        blob: compressedBlob,
        ext: format.outputExt,
        contentType: format.outputMime,
        preservedAlpha: true,
      };
    }

    return {
      blob: file,
      ext: origExt,
      contentType: file.type || 'image/png',
      preservedAlpha: true,
    };
  } catch {
    return {
      blob: file,
      ext: origExt,
      contentType: file.type || 'image/png',
      preservedAlpha: true,
    };
  } finally {
    bitmap?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}
