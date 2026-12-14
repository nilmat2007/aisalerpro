import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  resolveUploadOutputFormat,
  compressImageForUpload,
} from '@/lib/image-upload-compress';

describe('Admin Client-Side Image Upload Compression (Alpha & EXIF Safety)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('1. Never converts PNG/WebP to JPEG (always selects alpha-capable WebP or preserves original)', () => {
    const pngFmt = resolveUploadOutputFormat('image/png', 'png');
    expect(pngFmt.skip).toBe(false);
    expect(pngFmt.outputMime).toBe('image/webp');
    expect(pngFmt.outputMime).not.toBe('image/jpeg');
    expect(pngFmt.preservesAlpha).toBe(true);

    const svgFmt = resolveUploadOutputFormat('image/svg+xml', 'svg');
    expect(svgFmt.skip).toBe(true);
    expect(svgFmt.outputMime).toBe('image/svg+xml');
  });

  it('2. Transparent PNG logo stays transparent (calls clearRect, never fills opaque background, outputs alpha-capable WebP)', async () => {
    const clearRect = vi.fn();
    const fillRect = vi.fn();
    const drawImage = vi.fn();
    const closeBitmap = vi.fn();

    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({
        clearRect,
        fillRect,
        drawImage,
      })),
      toBlob: vi.fn((cb: (b: Blob | null) => void, mime: string) => {
        // Simulate compressed alpha-preserving WebP smaller than original
        cb(new Blob(['RIFF....WEBPVP8X_ALPHA'], { type: mime }));
      }),
    };

    const createImageBitmapMock = vi.fn(async () => ({
      width: 1024,
      height: 1024,
      close: closeBitmap,
    }));

    vi.stubGlobal('document', {
      createElement: vi.fn((tag: string) => (tag === 'canvas' ? fakeCanvas : {})),
    });
    vi.stubGlobal('createImageBitmap', createImageBitmapMock);

    // 1x1 transparent PNG padded to simulate a larger PNG file
    const transparentPngBytes = new Uint8Array(4096);
    const pngFile = new File([transparentPngBytes], 'brand-logo-transparent.png', {
      type: 'image/png',
    });

    const result = await compressImageForUpload(pngFile, 512);

    // Verifies EXIF orientation flag was requested
    expect(createImageBitmapMock).toHaveBeenCalledWith(pngFile, {
      imageOrientation: 'from-image',
    });
    // Verifies resized to maxDim 512x512
    expect(fakeCanvas.width).toBe(512);
    expect(fakeCanvas.height).toBe(512);
    // Verifies transparent canvas was cleared and NEVER filled with opaque black/white
    expect(clearRect).toHaveBeenCalledWith(0, 0, 512, 512);
    expect(fillRect).not.toHaveBeenCalled();
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(closeBitmap).toHaveBeenCalledTimes(1);
    // Verifies output is alpha-preserving WebP (not JPEG)
    expect(result.contentType).toBe('image/webp');
    expect(result.ext).toBe('webp');
    expect(result.preservedAlpha).toBe(true);
  });
});
