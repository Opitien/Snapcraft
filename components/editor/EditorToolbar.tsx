import React, { useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Download,
  Check,
  Undo2,
  Redo2,
  Crop,
  Square,
  Circle,
  ArrowUpRight,
  Minus,
  Type,
  EyeOff,
  Pencil,
  Highlighter,
  ListOrdered,
  MousePointer,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCcw,
  Sparkles,
  Focus,
  ShieldCheck,
  FileText,
  Palette
} from 'lucide-react';
import { ToolType, BlurMode } from '../../features/editor/canvas-engine';
import { BeautifyOptions, BACKGROUNDS, backgroundCss } from '../../features/editor/beautify';

interface EditorToolbarProps {
  filename: string;
  onFilenameChange: (name: string) => void;
  dimensions: { width: number; height: number };
  mode?: string;
  activeTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  color: string;
  onChangeColor: (color: string) => void;
  strokeWidth: number;
  onChangeStrokeWidth: (width: number) => void;
  fontSize: number;
  onChangeFontSize: (size: number) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  isCropping: boolean;
  onApplyCrop: () => void;
  onCancelCrop: () => void;
  onCopy: () => Promise<boolean>;
  onDownload: () => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitScreen: () => void;
  onResetZoom: () => void;
  onBack: () => void;
  stepNumber?: number;
  onAutoRedact: () => void;
  redactCount: number;
  onDownloadPdf: () => void;
  format: 'png' | 'jpeg' | 'webp';
  onChangeFormat: (f: 'png' | 'jpeg' | 'webp') => void;
  blurMode: BlurMode;
  onChangeBlurMode: (m: BlurMode) => void;
  beautify: BeautifyOptions;
  onChangeBeautify: (b: BeautifyOptions) => void;
}

const COLORS = [
  { name: 'Red', hex: '#ef4444' },
  { name: 'Blue', hex: '#3b82f6' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Amber', hex: '#f59e0b' },
  { name: 'Purple', hex: '#8b5cf6' },
  { name: 'Pink', hex: '#ec4899' },
  { name: 'Dark Slate', hex: '#0f172a' },
  { name: 'White', hex: '#ffffff' }
];

const STROKE_WIDTHS = [2, 4, 8];
const FONT_SIZES = [14, 18, 24, 32];

export const EditorToolbar: React.FC<EditorToolbarProps> = ({
  filename,
  onFilenameChange,
  dimensions,
  mode,
  activeTool,
  onSelectTool,
  color,
  onChangeColor,
  strokeWidth,
  onChangeStrokeWidth,
  fontSize,
  onChangeFontSize,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onReset,
  isCropping,
  onApplyCrop,
  onCancelCrop,
  onCopy,
  onDownload,
  zoom,
  onZoomIn,
  onZoomOut,
  onFitScreen,
  onResetZoom,
  onBack,
  stepNumber = 1,
  onAutoRedact,
  redactCount,
  onDownloadPdf,
  format,
  onChangeFormat,
  blurMode,
  onChangeBlurMode,
  beautify,
  onChangeBeautify
}) => {
  const [copied, setCopied] = useState(false);
  const [showStyle, setShowStyle] = useState(false);

  const handleCopyClick = async () => {
    const success = await onCopy();
    if (success) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <header className="bg-white text-slate-900 select-none shadow-md sticky top-0 z-40 border-b border-slate-200">
      {/* Top Main Navigation & Tool Island */}
      <div className="flex items-center justify-between px-4 py-2.5 gap-2">
        {/* Left: Back & Filename & Dimensions */}
        <div className="flex items-center space-x-3 shrink-0">
          <button
            onClick={onBack}
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200 rounded-lg transition-colors flex items-center space-x-1"
            title="Back / Close"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="text-xs font-medium hidden md:inline">Back</span>
          </button>

          <div className="h-5 w-px bg-slate-100" />

          <div className="flex items-center space-x-2">
            <input
              type="text"
              value={filename}
              onChange={(e) => onFilenameChange(e.target.value)}
              className="text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 focus:border-blue-500 rounded-md px-2.5 py-1 max-w-[190px] truncate outline-none transition-all"
              placeholder="screenshot.png"
            />
            <span className="text-[11px] font-mono text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
              {dimensions.width} × {dimensions.height} px
            </span>
            {mode && (
              <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 border border-blue-200 hidden sm:inline-block">
                {mode}
              </span>
            )}
          </div>
        </div>

        {/* Center: Sleek Tool Island */}
        <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-inner overflow-x-auto">
          {/* Select / Hand */}
          <button
            onClick={() => onSelectTool('select')}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'select'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title="Select & Pan (V)"
          >
            <MousePointer className="w-3.5 h-3.5" />
          </button>

          {/* Crop */}
          <button
            onClick={() => onSelectTool('crop')}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'crop'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title="Crop Image (C)"
          >
            <Crop className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-slate-200 mx-0.5" />

          {/* Rectangle */}
          <button
            onClick={() => onSelectTool('rectangle')}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'rectangle'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title="Rectangle (R)"
          >
            <Square className="w-3.5 h-3.5" />
          </button>

          {/* Circle */}
          <button
            onClick={() => onSelectTool('circle')}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'circle'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title="Circle / Ellipse (O)"
          >
            <Circle className="w-3.5 h-3.5" />
          </button>

          {/* Arrow */}
          <button
            onClick={() => onSelectTool('arrow')}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'arrow'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title="Arrow (A)"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>

          {/* Line */}
          <button
            onClick={() => onSelectTool('line')}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'line'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title="Straight Line (L)"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-slate-200 mx-0.5" />

          {/* Pen */}
          <button
            onClick={() => onSelectTool('pen')}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'pen'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title="Freehand Pen (P)"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>

          {/* Highlighter */}
          <button
            onClick={() => onSelectTool('highlighter')}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'highlighter'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title="Highlighter (H)"
          >
            <Highlighter className="w-3.5 h-3.5" />
          </button>

          {/* Text */}
          <button
            onClick={() => onSelectTool('text')}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'text'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title="Text Label (T)"
          >
            <Type className="w-3.5 h-3.5" />
          </button>

          {/* Step Callout */}
          <button
            onClick={() => onSelectTool('callout')}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all flex items-center space-x-1 ${
              activeTool === 'callout'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title={`Numbered Step Callout (Next: #${stepNumber})`}
          >
            <ListOrdered className="w-3.5 h-3.5" />
            <span className="text-[10px] font-bold bg-white/20 px-1 rounded-full">{stepNumber}</span>
          </button>

          {/* Blur / Redact */}
          <button
            onClick={() => onSelectTool('blur')}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'blur'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title="Blur / Redact Sensitive Area (B)"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>

          {/* Spotlight */}
          <button
            onClick={() => onSelectTool('spotlight')}
            className={`p-1.5 rounded-lg text-xs font-medium transition-all ${
              activeTool === 'spotlight'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
            }`}
            title="Spotlight: dim everything except the area you drag (S)"
          >
            <Focus className="w-3.5 h-3.5" />
          </button>

          <div className="h-4 w-px bg-slate-200 mx-0.5" />

          {/* Undo */}
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          {/* Redo */}
          <button
            onClick={onRedo}
            disabled={!canRedo}
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            title="Redo (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          {/* Revert to Original */}
          <button
            onClick={onReset}
            className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-slate-200 rounded-lg transition-colors"
            title="Reset All Edits to Original"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center space-x-2 shrink-0">
          {isCropping && (
            <div className="flex items-center space-x-1.5 bg-blue-50 border border-blue-200 px-2 py-1 rounded-lg">
              <button
                onClick={onApplyCrop}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs px-2.5 py-1 rounded font-semibold flex items-center space-x-1 shadow-sm transition-all"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Apply Crop</span>
              </button>
              <button
                onClick={onCancelCrop}
                className="bg-slate-200 hover:bg-slate-200 text-slate-700 text-xs px-2 py-1 rounded font-medium transition-all"
              >
                Cancel
              </button>
            </div>
          )}

          <button
            onClick={onAutoRedact}
            disabled={redactCount === 0}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            title={
              redactCount > 0
                ? `Hide ${redactCount} email / card / phone / password area(s) found on the page`
                : 'No emails, card numbers, phone numbers or password fields were detected'
            }
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span className="hidden lg:inline">Auto-redact{redactCount > 0 ? ` (${redactCount})` : ''}</span>
          </button>

          <button
            onClick={() => setShowStyle((v) => !v)}
            className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all ${
              beautify.enabled || showStyle
                ? 'border-blue-300 bg-blue-50 text-blue-700'
                : 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700'
            }`}
            title="Style: background, padding, shadow, browser frame"
          >
            <Palette className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">Style</span>
          </button>

          <button
            onClick={handleCopyClick}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all active:scale-95 shadow-sm"
            title="Copy to Clipboard"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-600 font-semibold">Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-600" />
                <span>Copy</span>
              </>
            )}
          </button>

          <select
            value={format}
            onChange={(e) => onChangeFormat(e.target.value as 'png' | 'jpeg' | 'webp')}
            className="text-xs border border-slate-300 rounded-lg px-1.5 py-1.5 bg-white text-slate-700 font-semibold outline-none focus:border-blue-500"
            title="File format"
          >
            <option value="png">PNG</option>
            <option value="jpeg">JPG</option>
            <option value="webp">WebP</option>
          </select>

          <button
            onClick={onDownload}
            className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-all shadow-md active:scale-95"
            title="Download image (Ctrl+S)"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </button>

          <button
            onClick={onDownloadPdf}
            className="flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all"
            title="Download as PDF (tall pages are split across pages at full quality)"
          >
            <FileText className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">PDF</span>
          </button>
        </div>
      </div>

      {/* Sub-toolbar: Colors, Line thickness, Font size, and Screen Fitting Controls */}
      <div className="flex items-center justify-between px-4 py-1.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-500">
        {/* Left: Color Palette & Sizing */}
        <div className="flex items-center space-x-4">
          {/* Colors */}
          <div className="flex items-center space-x-1.5">
            <span className="text-[11px] font-medium text-slate-500">Color:</span>
            <div className="flex items-center space-x-1.5">
              {COLORS.map((c) => (
                <button
                  key={c.hex}
                  onClick={() => onChangeColor(c.hex)}
                  className={`w-4 h-4 rounded-full border border-slate-300 transition-all ${
                    color === c.hex ? 'scale-125 ring-2 ring-blue-500 ring-offset-1 ring-offset-white' : 'hover:scale-110'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  title={c.name}
                />
              ))}
            </div>
          </div>

          <div className="h-3 w-px bg-slate-100" />

          {/* Stroke Width */}
          <div className="flex items-center space-x-1.5">
            <span className="text-[11px] font-medium text-slate-500">Stroke:</span>
            <div className="flex items-center space-x-1">
              {STROKE_WIDTHS.map((sw) => (
                <button
                  key={sw}
                  onClick={() => onChangeStrokeWidth(sw)}
                  className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-all ${
                    strokeWidth === sw
                      ? 'bg-blue-600 text-white border-blue-500'
                      : 'bg-slate-100 text-slate-600 border-slate-300 hover:border-slate-300'
                  }`}
                >
                  {sw}px
                </button>
              ))}
            </div>
          </div>

          {activeTool === 'text' && (
            <>
              <div className="h-3 w-px bg-slate-100" />
              <div className="flex items-center space-x-1.5">
                <span className="text-[11px] font-medium text-slate-500">Font:</span>
                <div className="flex items-center space-x-1">
                  {FONT_SIZES.map((sz) => (
                    <button
                      key={sz}
                      onClick={() => onChangeFontSize(sz)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-all ${
                        fontSize === sz
                          ? 'bg-blue-600 text-white border-blue-500'
                          : 'bg-slate-100 text-slate-600 border-slate-300 hover:border-slate-300'
                      }`}
                    >
                      {sz}px
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {activeTool === 'blur' && (
          <div className="flex items-center space-x-1.5">
            <span className="text-[11px] font-medium text-slate-500">Hide with:</span>
            {(['pixelate', 'gaussian'] as BlurMode[]).map((m) => (
              <button
                key={m}
                onClick={() => onChangeBlurMode(m)}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold border transition-all ${
                  blurMode === m
                    ? 'bg-blue-600 text-white border-blue-500'
                    : 'bg-slate-100 text-slate-600 border-slate-300'
                }`}
              >
                {m === 'pixelate' ? 'Pixelate' : 'Blur'}
              </button>
            ))}
          </div>
        )}

        {/* Right: Screen Fitting & Zoom Controls */}
        <div className="flex items-center space-x-2">
          {/* Fit to Screen Button */}
          <button
            onClick={onFitScreen}
            className="flex items-center space-x-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition-all shadow-sm"
            title="Auto-Fit Screenshot to Screen"
          >
            <Maximize2 className="w-3.5 h-3.5 text-blue-600" />
            <span>Fit Screen</span>
          </button>

          {/* 100% Actual Size Button */}
          <button
            onClick={onResetZoom}
            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-300 rounded-lg text-xs font-medium transition-all"
            title="Reset to 100% Actual Size"
          >
            100%
          </button>

          <div className="h-3 w-px bg-slate-100" />

          {/* Zoom stepper */}
          <div className="flex items-center space-x-1 bg-slate-100 border border-slate-300 rounded-lg px-1.5 py-0.5">
            <button
              onClick={onZoomOut}
              className="p-1 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-200"
              title="Zoom Out (-)"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <span className="font-mono text-[11px] px-1 text-slate-700 min-w-[38px] text-center font-medium">
              {Math.round(zoom * 100)}%
            </span>
            <button
              onClick={onZoomIn}
              className="p-1 text-slate-600 hover:text-slate-900 rounded hover:bg-slate-200"
              title="Zoom In (+)"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Style panel: padding, gradient background, rounded corners, shadow, window frame */}
      {showStyle && (
        <div className="absolute right-4 top-full mt-1 z-50 w-72 bg-white border border-slate-200 rounded-xl shadow-xl p-4 text-xs text-slate-700">
          <div className="flex items-center justify-between mb-3">
            <span className="font-semibold text-slate-900">Style your screenshot</span>
            <label className="flex items-center space-x-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={beautify.enabled}
                onChange={(e) => onChangeBeautify({ ...beautify, enabled: e.target.checked })}
              />
              <span>On</span>
            </label>
          </div>
          <div className={beautify.enabled ? '' : 'opacity-50 pointer-events-none'}>
            <div className="mb-3">
              <div className="mb-1 text-[11px] text-slate-500">Background</div>
              <div className="flex flex-wrap gap-1.5">
                {BACKGROUNDS.map((b) => (
                  <button
                    key={b.id}
                    title={b.name}
                    onClick={() => onChangeBeautify({ ...beautify, background: b.id })}
                    className={`w-7 h-7 rounded-md border ${beautify.background === b.id ? 'ring-2 ring-blue-500 ring-offset-1' : 'border-slate-300'}`}
                    style={{ background: backgroundCss(b.id) }}
                  />
                ))}
              </div>
            </div>
            <label className="block mb-2">
              <span className="text-[11px] text-slate-500">Padding ({beautify.padding}px)</span>
              <input
                type="range" min={0} max={120} step={4} value={beautify.padding}
                onChange={(e) => onChangeBeautify({ ...beautify, padding: Number(e.target.value) })}
                className="w-full"
              />
            </label>
            <label className="block mb-2">
              <span className="text-[11px] text-slate-500">Corner radius ({beautify.radius}px)</span>
              <input
                type="range" min={0} max={40} step={2} value={beautify.radius}
                onChange={(e) => onChangeBeautify({ ...beautify, radius: Number(e.target.value) })}
                className="w-full"
              />
            </label>
            <div className="flex items-center space-x-4">
              <label className="flex items-center space-x-1.5 cursor-pointer">
                <input
                  type="checkbox" checked={beautify.shadow}
                  onChange={(e) => onChangeBeautify({ ...beautify, shadow: e.target.checked })}
                />
                <span>Shadow</span>
              </label>
              <label className="flex items-center space-x-1.5 cursor-pointer">
                <input
                  type="checkbox" checked={beautify.frame}
                  onChange={(e) => onChangeBeautify({ ...beautify, frame: e.target.checked })}
                />
                <span>Browser frame</span>
              </label>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
