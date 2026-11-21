export type CaptureMode = 'visible' | 'full-page' | 'area';

export interface ScreenshotDimensions {
  width: number;
  height: number;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SliceItem {
  index: number;
  y: number;
  isLast: boolean;
  overlapY: number;
  dataUrl: string;
}

export interface PageDimensionsData {
  totalWidth: number;
  totalHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
}

/** A region (CSS pixels, relative to the captured area) that likely holds sensitive text */
export interface RedactRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ScreenshotItem {
  id: string;
  dataUrl: string;
  thumbnailUrl: string;
  title: string;
  url: string;
  hostname: string;
  width: number;
  height: number;
  devicePixelRatio: number;
  timestamp: number;
  mode: CaptureMode;
  slices?: SliceItem[];
  pageDim?: PageDimensionsData;
  /** True when the page was too tall for one canvas: the image is downscaled and slices are kept for full-quality export */
  oversized?: boolean;
  /** Sensitive text regions found in the page (CSS px, relative to the captured area) */
  redactRects?: RedactRect[];
  /** CSS width of the captured area, used to scale redactRects onto the image */
  redactBaseWidth?: number;
}

export interface ScreenshotMetadata {
  id: string;
  title: string;
  url: string;
  hostname: string;
  width: number;
  height: number;
  timestamp: number;
  mode: CaptureMode;
  thumbnailUrl: string;
}

export interface ExtensionSettings {
  imageFormat: 'png' | 'jpeg' | 'webp';
  /** Quality for JPEG/WebP exports, 0.1 - 1 */
  jpegQuality: number;
  /** Seconds to count down before capturing visible / full-page (0 = off) */
  captureDelay: number;
  /** Save a file to Downloads right after every capture */
  autoDownload: boolean;
  /** Optional subfolder inside Downloads, e.g. "Screenshots" */
  downloadSubfolder: string;
  /** File name template. Tokens: {host} {title} {date} {time} {mode} */
  filenameTemplate: string;
  saveHistory: boolean;
  maxHistoryItems: number;
  openEditorAfterCapture: boolean;
  autoCopyAfterCapture: boolean;
  theme: 'light' | 'dark' | 'system';
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  imageFormat: 'png',
  jpegQuality: 0.92,
  captureDelay: 0,
  autoDownload: false,
  downloadSubfolder: '',
  filenameTemplate: '{host}-{date}-{time}',
  saveHistory: true,
  maxHistoryItems: 10,
  openEditorAfterCapture: true,
  autoCopyAfterCapture: false,
  theme: 'system'
};
