import { stitchSlices } from '../features/full-page/stitch';
import { ScreenshotItem } from '../types/screenshot';

async function toBlob(src: Blob | string): Promise<Blob> {
  if (typeof src !== 'string') return src;
  const res = await fetch(src);
  return await res.blob();
}

/**
 * Download an image (Blob or data URL) via a Blob URL: far more reliable than huge data URLs.
 */
export async function downloadScreenshot(
  src: Blob | string,
  filename = `screenshot-${new Date().toISOString().replace(/[:.]/g, '-')}.png`,
  subfolder = ''
): Promise<void> {
  const blob = await toBlob(src);
  const objectUrl = URL.createObjectURL(blob);

  const anchorDownload = () => {
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  try {
    if (typeof chrome !== 'undefined' && chrome.downloads) {
      try {
        await chrome.downloads.download({
          url: objectUrl,
          filename: subfolder ? `${subfolder}/${filename}` : filename,
          saveAs: false,
          conflictAction: 'uniquify'
        });
        return;
      } catch (err) {
        console.warn('chrome.downloads failed, falling back to anchor download:', err);
      }
    }
    anchorDownload();
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  }
}

/**
 * Copy an image (Blob or data URL) to the system clipboard
 */
export async function copyImageToClipboard(src: Blob | string): Promise<boolean> {
  try {
    let pngBlob = await toBlob(src);
    if (pngBlob.type !== 'image/png') {
      pngBlob = await convertBlobToPng(pngBlob);
    }

    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      return true;
    }
    return false;
  } catch (err) {
    console.error('Failed to copy image to clipboard:', err);
    return false;
  }
}



/**
 * Get a downloadable image for a history item. Full-page captures are stored as
 * slices until the editor stitches them, so stitch on demand here.
 */
export async function getItemImage(item: ScreenshotItem): Promise<string> {
  if (item.dataUrl) return item.dataUrl;
  if (item.slices && item.slices.length > 0 && item.pageDim) {
    return await stitchSlices(item.slices, item.pageDim);
  }
  throw new Error('This screenshot has no image data');
}

/** Convert any image blob into a PNG blob */
function convertBlobToPng(blob: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas 2D context not available'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      canvas.toBlob((b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to create PNG blob'));
      }, 'image/png');
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(blob);
  });
}
