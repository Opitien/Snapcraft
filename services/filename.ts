import { CaptureMode, ExtensionSettings } from '../types/screenshot';

export type ImageFormat = ExtensionSettings['imageFormat'];

export const FORMAT_INFO: Record<ImageFormat, { mime: string; ext: string }> = {
  png: { mime: 'image/png', ext: 'png' },
  jpeg: { mime: 'image/jpeg', ext: 'jpg' },
  webp: { mime: 'image/webp', ext: 'webp' }
};

const clean = (s: string) =>
  s
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .replace(/\s+/g, '-')
    .replace(/_{2,}/g, '_')
    .replace(/^[.\s_-]+|[.\s_-]+$/g, '');

export interface NameInfo {
  hostname?: string;
  title?: string;
  mode?: CaptureMode | string;
  timestamp?: number;
}

/** Build a safe file name (without extension) from a template like "{host}-{date}-{time}" */
export function buildFilename(template: string, info: NameInfo): string {
  const d = new Date(info.timestamp || Date.now());
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
  const values: Record<string, string> = {
    host: clean(info.hostname || '') || 'screenshot',
    title: clean((info.title || '').slice(0, 60)) || 'page',
    date,
    time,
    mode: clean(String(info.mode || 'capture'))
  };
  const out = clean((template || '{host}-{date}-{time}').replace(/\{(\w+)\}/g, (_, k) => values[k] ?? ''));
  return out || `screenshot-${date}-${time}`;
}

/** Make a relative, safe Downloads subfolder ("" if invalid) */
export function cleanSubfolder(sub: string): string {
  return (sub || '')
    .split(/[\\/]+/)
    .map((p) => clean(p))
    .filter((p) => p && p !== '.' && p !== '..')
    .join('/');
}
