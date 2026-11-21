import { ScrollStep, PageDimensions } from './scroll-controller';
import { SliceItem, PageDimensionsData } from '../../types/screenshot';

export interface SliceData {
  step: ScrollStep | { index: number; y: number; isLast: boolean; overlapY: number };
  dataUrl: string;
}

const MAX_CANVAS_DIMENSION = 32767;
const MAX_CANVAS_AREA = 268435456; // 16384 * 16384

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
interface Source {
  img: CanvasImageSource;
  w: number;
  h: number;
}

const hasDom = () => typeof document !== 'undefined' && typeof Image !== 'undefined';

function makeCanvas(w: number, h: number): AnyCanvas {
  if (hasDom()) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}

async function loadSource(dataUrl: string): Promise<Source> {
  if (hasDom()) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve({ img, w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => reject(new Error('Failed to load image slice'));
      img.src = dataUrl;
    });
  }
  const blob = await (await fetch(dataUrl)).blob();
  const bmp = await createImageBitmap(blob);
  return { img: bmp, w: bmp.width, h: bmp.height };
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

export async function canvasToBlob(c: AnyCanvas, type = 'image/png', quality = 0.92): Promise<Blob> {
  if ('convertToBlob' in c) return c.convertToBlob({ type, quality });
  return new Promise((resolve, reject) =>
    (c as HTMLCanvasElement).toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image is too large to encode'))),
      type,
      quality
    )
  );
}

export async function canvasToDataUrl(c: AnyCanvas): Promise<string> {
  const blob = await canvasToBlob(c, 'image/png');
  return `data:image/png;base64,${bytesToBase64(new Uint8Array(await blob.arrayBuffer()))}`;
}

/** Crop a rectangle (in image pixels) out of a data URL. Works in pages and in the service worker. */
export async function cropImageDataUrl(
  dataUrl: string,
  rect: { x: number; y: number; width: number; height: number }
): Promise<string> {
  const src = await loadSource(dataUrl);
  const sx = Math.max(0, Math.min(src.w - 1, Math.round(rect.x)));
  const sy = Math.max(0, Math.min(src.h - 1, Math.round(rect.y)));
  const sw = Math.max(1, Math.min(src.w - sx, Math.round(rect.width)));
  const sh = Math.max(1, Math.min(src.h - sy, Math.round(rect.height)));
  const c = makeCanvas(sw, sh);
  (c.getContext('2d') as AnyCtx).drawImage(src.img, sx, sy, sw, sh, 0, 0, sw, sh);
  return canvasToDataUrl(c);
}

interface Layout {
  scaleX: number;
  scaleY: number;
  physW: number;
  physH: number;
  downscale: number;
  first: Source;
}

async function computeLayout(
  slices: Array<SliceData | SliceItem>,
  pageDim: PageDimensions | PageDimensionsData
): Promise<Layout> {
  const first = await loadSource(slices[0].dataUrl);
  const scaleX = first.w / pageDim.viewportWidth;
  const scaleY = first.h / pageDim.viewportHeight;
  const physW = first.w;
  const physH = Math.round(pageDim.totalHeight * scaleY);

  let downscale = 1;
  if (physH > MAX_CANVAS_DIMENSION) downscale = MAX_CANVAS_DIMENSION / physH;
  if (physW * downscale * physH * downscale > MAX_CANVAS_AREA) {
    downscale = Math.min(downscale, Math.sqrt(MAX_CANVAS_AREA / (physW * physH)));
  }
  return { scaleX, scaleY, physW, physH, downscale, first };
}

/** Is this page too tall to fit on a single canvas at full resolution? */
export async function isOversized(
  slices: Array<SliceData | SliceItem>,
  pageDim: PageDimensions | PageDimensionsData
): Promise<boolean> {
  if (slices.length < 2) return false;
  return (await computeLayout(slices, pageDim)).downscale < 1;
}

/** Draw the horizontal band [bandTop, bandTop+bandH) (in output pixels) of the stitched page */
async function renderBand(
  slices: Array<SliceData | SliceItem>,
  layout: Layout,
  bandTop: number,
  bandH: number,
  outW: number,
  downscale: number
): Promise<AnyCanvas> {
  const canvas = makeCanvas(outW, bandH);
  const ctx = canvas.getContext('2d') as AnyCtx;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const { scaleY } = layout;

  for (let i = 0; i < slices.length; i++) {
    const slice = slices[i];
    const isLast = 'step' in slice ? slice.step.isLast : slice.isLast;
    const y = 'step' in slice ? slice.step.y : slice.y;
    const overlapY = 'step' in slice ? slice.step.overlapY : slice.overlapY;

    // Work out where this slice lands before loading it, and skip it if it is outside the band
    const lastOverlap = isLast && overlapY > 0;
    const srcOffsetY = lastOverlap ? Math.round(overlapY * scaleY) : 0;
    const destTop = Math.round((lastOverlap ? y + overlapY : y) * scaleY * downscale);
    const approxH = Math.round((layout.first.h - srcOffsetY) * downscale);
    if (destTop + approxH + 2 < bandTop || destTop > bandTop + bandH) continue;

    const src = i === 0 ? layout.first : await loadSource(slice.dataUrl);
    const srcH = src.h - srcOffsetY;
    if (srcH <= 0) continue;

    ctx.drawImage(src.img, 0, srcOffsetY, src.w, srcH, 0, destTop - bandTop, outW, Math.round(srcH * downscale));
  }
  return canvas;
}

/**
 * Stitch captured viewport slices into one continuous screenshot (PNG data URL).
 * Pages taller than a canvas can hold are downscaled to fit.
 */
export async function stitchSlices(
  slices: Array<SliceData | SliceItem>,
  pageDim: PageDimensions | PageDimensionsData
): Promise<string> {
  if (slices.length === 0) throw new Error('No image slices provided for stitching');
  if (slices.length === 1) return slices[0].dataUrl;

  const layout = await computeLayout(slices, pageDim);
  const w = Math.floor(layout.physW * layout.downscale);
  const h = Math.floor(layout.physH * layout.downscale);
  const canvas = await renderBand(slices, layout, 0, h, w, layout.downscale);
  const url = await canvasToDataUrl(canvas);
  if (url.length < 64) throw new Error('Stitched image is too large for this browser');
  return url;
}

/**
 * Stitch at FULL resolution as several vertical parts (each at most maxPartHeight px tall), encoded as JPEG.
 * Used for PDF export of very tall pages.
 */
export async function stitchPartsAsJpeg(
  slices: Array<SliceData | SliceItem>,
  pageDim: PageDimensions | PageDimensionsData,
  maxPartHeight = 6000,
  quality = 0.9
): Promise<Array<{ bytes: Uint8Array; width: number; height: number }>> {
  const layout = await computeLayout(slices, pageDim);
  const parts: Array<{ bytes: Uint8Array; width: number; height: number }> = [];
  for (let top = 0; top < layout.physH; top += maxPartHeight) {
    const h = Math.min(maxPartHeight, layout.physH - top);
    const canvas = await renderBand(slices, layout, top, h, layout.physW, 1);
    // JPEG has no alpha: paint white behind it
    const flat = makeCanvas(layout.physW, h);
    const fctx = flat.getContext('2d') as AnyCtx;
    fctx.fillStyle = '#ffffff';
    fctx.fillRect(0, 0, layout.physW, h);
    fctx.drawImage(canvas as CanvasImageSource, 0, 0);
    const blob = await canvasToBlob(flat, 'image/jpeg', quality);
    parts.push({ bytes: new Uint8Array(await blob.arrayBuffer()), width: layout.physW, height: h });
  }
  return parts;
}

/** Crop a screenshot of the whole window down to a CSS-pixel rectangle (used for inner scroll containers) */
export async function cropToClip(
  dataUrl: string,
  clip: { x: number; y: number; width: number; height: number; windowWidth: number; windowHeight: number }
): Promise<string> {
  const src = await loadSource(dataUrl);
  const sx = src.w / clip.windowWidth;
  const sy = src.h / clip.windowHeight;
  const x = Math.max(0, Math.round(clip.x * sx));
  const y = Math.max(0, Math.round(clip.y * sy));
  const w = Math.max(1, Math.min(src.w - x, Math.round(clip.width * sx)));
  const h = Math.max(1, Math.min(src.h - y, Math.round(clip.height * sy)));
  const c = makeCanvas(w, h);
  (c.getContext('2d') as AnyCtx).drawImage(src.img, x, y, w, h, 0, 0, w, h);
  return canvasToDataUrl(c);
}

/** Re-encode a data URL as JPEG/WebP (or PNG) */
export async function reencodeDataUrl(dataUrl: string, mime: string, quality = 0.92): Promise<Blob> {
  const src = await loadSource(dataUrl);
  const c = makeCanvas(src.w, src.h);
  const ctx = c.getContext('2d') as AnyCtx;
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, src.w, src.h);
  }
  ctx.drawImage(src.img, 0, 0);
  return canvasToBlob(c, mime, quality);
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return `data:${blob.type || 'application/octet-stream'};base64,${bytesToBase64(new Uint8Array(await blob.arrayBuffer()))}`;
}
