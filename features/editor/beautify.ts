/** "Style" options: padding, gradient background, rounded corners, shadow and a browser-window frame */
export interface BeautifyOptions {
  enabled: boolean;
  background: string; // id from BACKGROUNDS
  padding: number;
  radius: number;
  shadow: boolean;
  frame: boolean; // fake browser window bar
}

export const DEFAULT_BEAUTIFY: BeautifyOptions = {
  enabled: false,
  background: 'ocean',
  padding: 48,
  radius: 12,
  shadow: true,
  frame: false
};

export const BACKGROUNDS: Array<{ id: string; name: string; stops: string[] }> = [
  { id: 'white', name: 'White', stops: ['#ffffff'] },
  { id: 'ocean', name: 'Ocean', stops: ['#38bdf8', '#6366f1'] },
  { id: 'sunset', name: 'Sunset', stops: ['#fb923c', '#ec4899'] },
  { id: 'mint', name: 'Mint', stops: ['#34d399', '#06b6d4'] },
  { id: 'grape', name: 'Grape', stops: ['#a78bfa', '#ec4899'] },
  { id: 'night', name: 'Night', stops: ['#334155', '#0f172a'] }
];

const bg = (id: string) => BACKGROUNDS.find((b) => b.id === id) || BACKGROUNDS[0];

export function backgroundCss(id: string): string {
  const { stops } = bg(id);
  return stops.length === 1 ? stops[0] : `linear-gradient(135deg, ${stops.join(', ')})`;
}

/** Keep padding/radius proportional on large (e.g. retina) screenshots */
export const styleScale = (imageWidth: number) => Math.max(1, Math.round(imageWidth / 1000));

export const FRAME_HEIGHT = 36;

/** Paint the screenshot onto a styled background and return the new canvas */
export function composeBeautified(
  source: HTMLCanvasElement,
  opts: BeautifyOptions,
  label = ''
): HTMLCanvasElement {
  const k = styleScale(source.width);
  const pad = opts.padding * k;
  const radius = opts.radius * k;
  const barH = opts.frame ? FRAME_HEIGHT * k : 0;
  const w = source.width;
  const h = source.height + barH;

  const out = document.createElement('canvas');
  out.width = w + pad * 2;
  out.height = h + pad * 2;
  const ctx = out.getContext('2d')!;

  // Background
  const { stops } = bg(opts.background);
  if (stops.length === 1) {
    ctx.fillStyle = stops[0];
  } else {
    const g = ctx.createLinearGradient(0, 0, out.width, out.height);
    stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, out.width, out.height);

  const rr = (c: CanvasRenderingContext2D) => {
    c.beginPath();
    if (c.roundRect) c.roundRect(pad, pad, w, h, radius);
    else c.rect(pad, pad, w, h);
  };

  // Shadow
  if (opts.shadow) {
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
    ctx.shadowBlur = 40 * k;
    ctx.shadowOffsetY = 14 * k;
    ctx.fillStyle = '#ffffff';
    rr(ctx);
    ctx.fill();
    ctx.restore();
  }

  // Window content (clipped to rounded corners)
  ctx.save();
  rr(ctx);
  ctx.clip();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(pad, pad, w, h);

  if (opts.frame) {
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(pad, pad, w, barH);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(pad, pad + barH - 1, w, 1);
    const dotR = 6 * k;
    ['#ef4444', '#f59e0b', '#22c55e'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(pad + (18 + i * 20) * k, pad + barH / 2, dotR, 0, Math.PI * 2);
      ctx.fill();
    });
    if (label) {
      const pillX = pad + 90 * k;
      const pillW = Math.max(120 * k, w - 90 * k - 24 * k);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(pillX, pad + 7 * k, pillW, barH - 14 * k, 8 * k);
      else ctx.rect(pillX, pad + 7 * k, pillW, barH - 14 * k);
      ctx.fill();
      ctx.fillStyle = '#64748b';
      ctx.font = `${12 * k}px -apple-system, "Segoe UI", Roboto, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pillX + 12 * k, pad + barH / 2 + 1, pillW - 24 * k);
    }
  }

  ctx.drawImage(source, pad, pad + barH);
  ctx.restore();
  return out;
}

export function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  let src = canvas;
  if (mime === 'image/jpeg') {
    // JPEG has no transparency: flatten onto white
    src = document.createElement('canvas');
    src.width = canvas.width;
    src.height = canvas.height;
    const c = src.getContext('2d')!;
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, src.width, src.height);
    c.drawImage(canvas, 0, 0);
  }
  return new Promise((resolve, reject) =>
    src.toBlob((b) => (b ? resolve(b) : reject(new Error('Image is too large to export'))), mime, quality)
  );
}
