import React, { useEffect, useState, useRef, useCallback } from 'react';
import { EditorToolbar } from '../../components/editor/EditorToolbar';
import { EditorCanvas } from '../../components/editor/EditorCanvas';
import { ToolType, ScreenshotEditorEngine, EditorState } from '../../features/editor/canvas-engine';
import { getScreenshot, getRecentScreenshots, saveScreenshot } from '../../services/db';
import { downloadScreenshot, copyImageToClipboard } from '../../services/downloads';
import { getSettings } from '../../services/storage';
import { buildFilename, cleanSubfolder, FORMAT_INFO, ImageFormat } from '../../services/filename';
import { buildPdf, PdfPage } from '../../services/pdf';
import { stitchPartsAsJpeg, isOversized } from '../../features/full-page/stitch';
import { generateThumbnail } from '../../services/db';
import { BlurMode } from '../../features/editor/canvas-engine';
import { BeautifyOptions, DEFAULT_BEAUTIFY, composeBeautified, canvasToBlob as canvasBlob } from '../../features/editor/beautify';
import { ScreenshotItem, SliceItem, PageDimensionsData } from '../../types/screenshot';
import { Loader2, AlertCircle, ArrowLeft } from 'lucide-react';

export const App: React.FC = () => {
  const [screenshotItem, setScreenshotItem] = useState<ScreenshotItem | null>(null);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [slices, setSlices] = useState<SliceItem[] | undefined>(undefined);
  const [pageDim, setPageDim] = useState<PageDimensionsData | undefined>(undefined);

  const [filename, setFilename] = useState('screenshot');
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTool, setActiveTool] = useState<ToolType>('select');
  const [color, setColor] = useState('#ef4444');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [fontSize, setFontSize] = useState(20);
  const [zoom, setZoom] = useState(1);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [isCropping, setIsCropping] = useState(false);
  const [stepNumber, setStepNumber] = useState(1);
  const [format, setFormat] = useState<ImageFormat>('png');
  const [blurMode, setBlurMode] = useState<BlurMode>('pixelate');
  const [beautify, setBeautify] = useState<BeautifyOptions>(DEFAULT_BEAUTIFY);
  const [notice, setNotice] = useState<string | null>(null);
  const settingsRef = useRef({ quality: 0.92, template: '{host}-{date}-{time}', subfolder: '' });

  const showNotice = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice((n) => (n === text ? null : n)), 3200);
  };

  const engineRef = useRef<ScreenshotEditorEngine | null>(null);

  useEffect(() => {
    loadScreenshotData();
  }, []);

  const loadScreenshotData = async () => {
    setLoading(true);
    setError(null);

    try {
      const settings = await getSettings();
      setFormat(settings.imageFormat);
      settingsRef.current = {
        quality: settings.jpegQuality,
        template: settings.filenameTemplate,
        subfolder: cleanSubfolder(settings.downloadSubfolder)
      };

      const params = new URLSearchParams(window.location.search);
      const id = params.get('id');

      let item = id ? await getScreenshot(id) : undefined;

      // Fallback to most recent screenshot if id not found or omitted
      if (!item) {
        const recent = await getRecentScreenshots(1);
        if (recent.length > 0) {
          item = recent[0];
        }
      }

      if (!item) {
        setError('No screenshot found to edit. Please capture a screen first.');
        setLoading(false);
        return;
      }

      setScreenshotItem(item);
      setFilename(buildFilename(settingsRef.current.template, item));
      setDimensions({ width: item.width, height: item.height });

      if (item.slices && item.slices.length > 0 && item.pageDim && !item.dataUrl) {
        setSlices(item.slices);
        setPageDim(item.pageDim);
      } else {
        setDataUrl(item.dataUrl);
      }
    } catch (err: any) {
      console.error('Failed to load screenshot data:', err);
      setError(err.message || 'Failed to load screenshot');
    } finally {
      setLoading(false);
    }
  };

  const handleEngineReady = (engine: ScreenshotEditorEngine) => {
    engineRef.current = engine;
    engine.onStateChange = (state: EditorState) => {
      setCanUndo(state.canUndo);
      setCanRedo(state.canRedo);
      setIsCropping(engine.isCropping);
      setStepNumber(state.stepNumber);
      if (engine.cropRect) {
        setDimensions({ width: engine.cropRect.width, height: engine.cropRect.height });
      }
    };
  };

  const handleDimensionsLoaded = (dims: { width: number; height: number }) => {
    setDimensions(dims);
  };

  const handleStitchComplete = async (stitchedDataUrl: string) => {
    const keep = screenshotItem?.slices ?? slices;
    let oversized = false;
    try {
      if (keep && pageDim) oversized = await isOversized(keep, pageDim);
    } catch {
      // keep going with the stitched image
    }
    setDataUrl(stitchedDataUrl);
    setSlices(undefined);
    if (screenshotItem) {
      const updated: ScreenshotItem = {
        ...screenshotItem,
        dataUrl: stitchedDataUrl,
        slices: oversized ? keep : undefined,
        oversized: oversized || undefined
      };
      await saveScreenshot(updated);
      setScreenshotItem(updated);
    }
  };

  const handleSelectTool = (tool: ToolType) => {
    setActiveTool(tool);
    if (engineRef.current) {
      engineRef.current.tool = tool;
      if (tool !== 'crop' && engineRef.current.isCropping) {
        engineRef.current.cancelCrop();
        setIsCropping(false);
      }
    }
  };

  const handleUndo = () => engineRef.current?.undo();
  const handleRedo = () => engineRef.current?.redo();
  const handleReset = () => {
    if (confirm('Revert all annotations and reset to original screenshot?')) {
      engineRef.current?.resetToOriginal();
      handleFitScreen();
    }
  };

  const handleApplyCrop = () => {
    if (engineRef.current) {
      engineRef.current.applyCrop();
      setIsCropping(false);
      setActiveTool('select');
      handleFitScreen();
    }
  };

  const handleCancelCrop = () => {
    if (engineRef.current) {
      engineRef.current.cancelCrop();
      setIsCropping(false);
      setActiveTool('select');
    }
  };

  /** Current canvas, with the Style options (background, padding, frame) applied when enabled */
  const getExportCanvas = (): HTMLCanvasElement | null => {
    const engine = engineRef.current;
    if (!engine) return null;
    const base = engine.getBaseCanvas();
    return beautify.enabled ? composeBeautified(base, beautify, screenshotItem?.hostname || '') : base;
  };

  const handleCopy = async (): Promise<boolean> => {
    const canvas = getExportCanvas();
    if (!canvas) return false;
    const blob = await canvasBlob(canvas, 'image/png', 1);
    return await copyImageToClipboard(blob);
  };

  const safeName = () => (filename.trim() || 'screenshot').replace(/\.(png|jpe?g|webp|pdf)$/i, '').replace(/[\\/:*?"<>|]+/g, '_');

  const handleDownloadPdf = async () => {
    const engine = engineRef.current;
    if (!engine) return;
    try {
      showNotice('Building PDF...');
      const q = settingsRef.current.quality;
      let pages: PdfPage[] = [];

      if (screenshotItem?.oversized && screenshotItem.slices && screenshotItem.pageDim && !canUndo && !beautify.enabled) {
        // Untouched huge page: rebuild from the original slices at full quality
        const parts = await stitchPartsAsJpeg(screenshotItem.slices, screenshotItem.pageDim, 6000, q);
        pages = parts.map((p) => ({ jpeg: p.bytes, width: p.width, height: p.height }));
      } else {
        const canvas = getExportCanvas()!;
        const MAX_H = 6000;
        for (let top = 0; top < canvas.height; top += MAX_H) {
          const h = Math.min(MAX_H, canvas.height - top);
          const part = document.createElement('canvas');
          part.width = canvas.width;
          part.height = h;
          part.getContext('2d')!.drawImage(canvas, 0, top, canvas.width, h, 0, 0, canvas.width, h);
          const blob = await canvasBlob(part, 'image/jpeg', q);
          pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: h });
        }
      }

      await downloadScreenshot(buildPdf(pages), `${safeName()}.pdf`, settingsRef.current.subfolder);
      showNotice(pages.length > 1 ? `PDF saved (${pages.length} pages)` : 'PDF saved');
    } catch (err: any) {
      console.error('PDF export failed:', err);
      alert(`PDF export failed: ${err?.message || 'unknown error'}`);
    }
  };

  const handleAutoRedact = () => {
    const engine = engineRef.current;
    const rects = screenshotItem?.redactRects;
    const base = screenshotItem?.redactBaseWidth;
    if (!engine || !rects || !rects.length || !base) return;
    const f = engine.originalWidth / base;
    const n = engine.redactRegions(
      rects.map((r) => ({ x: r.x * f, y: r.y * f, width: r.width * f, height: r.height * f }))
    );
    showNotice(n > 0 ? `Hid ${n} sensitive area${n === 1 ? '' : 's'}` : 'Nothing sensitive in the current view');
  };

  /** Open an image that was pasted or dropped into the editor */
  const loadExternalImage = async (file: Blob) => {
    try {
      const url = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result));
        fr.onerror = () => reject(fr.error);
        fr.readAsDataURL(file);
      });
      const dims = await new Promise<{ width: number; height: number }>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => reject(new Error('That file is not a readable image'));
        img.src = url;
      });
      const item: ScreenshotItem = {
        id: 'pasted_' + Date.now(),
        dataUrl: url,
        thumbnailUrl: await generateThumbnail(url, 320),
        title: 'Imported image',
        url: '',
        hostname: 'image',
        width: dims.width,
        height: dims.height,
        devicePixelRatio: 1,
        timestamp: Date.now(),
        mode: 'area'
      };
      try {
        await saveScreenshot(item);
      } catch {
        // history is optional
      }
      setError(null);
      setSlices(undefined);
      setPageDim(undefined);
      setScreenshotItem(item);
      setDimensions({ width: dims.width, height: dims.height });
      setFilename(buildFilename(settingsRef.current.template, item));
      setDataUrl(url);
      setLoading(false);
      showNotice('Image loaded');
    } catch (err: any) {
      showNotice(err?.message || 'Could not open that image');
    }
  };

  // Paste (Ctrl+V) or drag & drop an image into the editor
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const file = Array.from(e.clipboardData?.files || []).find((f) => f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        loadExternalImage(file);
      }
    };
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types?.includes('Files')) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      const file = Array.from(e.dataTransfer?.files || []).find((f) => f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        loadExternalImage(file);
      }
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [filename]);

  const handleDownload = async () => {
    const canvas = getExportCanvas();
    if (!canvas) return;
    try {
      const fmt = FORMAT_INFO[format];
      const blob = await canvasBlob(canvas, fmt.mime, settingsRef.current.quality);
      await downloadScreenshot(blob, `${safeName()}.${fmt.ext}`, settingsRef.current.subfolder);
    } catch (err: any) {
      console.error('Download failed:', err);
      alert(`Download failed: ${err?.message || 'unknown error'}`);
    }
  };

  const handleFitScreen = useCallback(() => {
    if (!dimensions.width || !dimensions.height) return;
    const pad = 64;
    const availW = Math.max(200, window.innerWidth - pad);
    const availH = Math.max(200, window.innerHeight - 120 - pad); // subtracting header heights

    const fitW = availW / dimensions.width;
    const fitH = availH / dimensions.height;
    const fitFactor = Math.min(fitW, fitH, 1);

    const newZoom = Math.max(0.05, +fitFactor.toFixed(2));
    setZoom(newZoom);
  }, [dimensions]);

  const handleZoomIn = () => setZoom((z) => Math.min(3, +(z + 0.15).toFixed(2)));
  const handleZoomOut = () => setZoom((z) => Math.max(0.08, +(z - 0.15).toFixed(2)));
  const handleResetZoom = () => setZoom(1);

  const handleBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.close();
    }
  };

  // Keyboard Shortcuts in Editor
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing in an input
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') {
        return;
      }

      const ctrlOrCmd = e.ctrlKey || e.metaKey;

      if (ctrlOrCmd && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (ctrlOrCmd && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (ctrlOrCmd && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleCopy();
      } else if (ctrlOrCmd && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleDownload();
      } else if (e.key === 'Escape') {
        if (isCropping) handleCancelCrop();
      } else if (e.key === 'Enter') {
        if (isCropping) handleApplyCrop();
      } else if (e.key.toLowerCase() === 'v') {
        handleSelectTool('select');
      } else if (e.key.toLowerCase() === 'c') {
        handleSelectTool('crop');
      } else if (e.key.toLowerCase() === 'r') {
        handleSelectTool('rectangle');
      } else if (e.key.toLowerCase() === 'a') {
        handleSelectTool('arrow');
      } else if (e.key.toLowerCase() === 't') {
        handleSelectTool('text');
      } else if (e.key.toLowerCase() === 'b') {
        handleSelectTool('blur');
      } else if (e.key.toLowerCase() === 'p') {
        handleSelectTool('pen');
      } else if (e.key.toLowerCase() === 's') {
        handleSelectTool('spotlight');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCropping, canUndo, canRedo, format, beautify, screenshotItem, filename]);

  if (loading) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-slate-100 text-slate-500">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500 mb-3" />
        <span className="text-sm font-medium">Loading screenshot editor...</span>
      </div>
    );
  }

  if (error || (!dataUrl && !slices)) {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center bg-slate-100 p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-center shadow-xl">
          <AlertCircle className="w-10 h-10 text-amber-400 mx-auto mb-3" />
          <h2 className="text-base font-semibold text-slate-900 mb-1">Screenshot Not Found</h2>
          <p className="text-xs text-slate-500 mb-3 leading-relaxed">{error}</p>
          <p className="text-xs text-slate-500 mb-5 leading-relaxed">
            You can also <b>paste</b> (Ctrl+V) or <b>drop</b> any image here to edit it.
          </p>
          <button
            onClick={handleBack}
            className="inline-flex items-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Go Back</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-100 overflow-hidden font-sans">
      <EditorToolbar
        filename={filename}
        onFilenameChange={setFilename}
        dimensions={dimensions}
        mode={screenshotItem?.mode}
        activeTool={activeTool}
        onSelectTool={handleSelectTool}
        color={color}
        onChangeColor={setColor}
        strokeWidth={strokeWidth}
        onChangeStrokeWidth={setStrokeWidth}
        fontSize={fontSize}
        onChangeFontSize={setFontSize}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onReset={handleReset}
        isCropping={isCropping}
        onApplyCrop={handleApplyCrop}
        onCancelCrop={handleCancelCrop}
        onCopy={handleCopy}
        onDownload={handleDownload}
        zoom={zoom}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onFitScreen={handleFitScreen}
        onResetZoom={handleResetZoom}
        onBack={handleBack}
        stepNumber={stepNumber}
        onAutoRedact={handleAutoRedact}
        redactCount={screenshotItem?.redactBaseWidth ? screenshotItem.redactRects?.length || 0 : 0}
        onDownloadPdf={handleDownloadPdf}
        format={format}
        onChangeFormat={setFormat}
        blurMode={blurMode}
        onChangeBlurMode={setBlurMode}
        beautify={beautify}
        onChangeBeautify={setBeautify}
      />

      <EditorCanvas
        dataUrl={dataUrl || undefined}
        slices={slices}
        pageDim={pageDim}
        activeTool={activeTool}
        color={color}
        strokeWidth={strokeWidth}
        fontSize={fontSize}
        zoom={zoom}
        onZoomChange={setZoom}
        onEngineReady={handleEngineReady}
        onDimensionsLoaded={handleDimensionsLoaded}
        onApplyCrop={handleApplyCrop}
        onCancelCrop={handleCancelCrop}
        isCropping={isCropping}
        onStitchComplete={handleStitchComplete}
        beautify={beautify}
        frameLabel={screenshotItem?.hostname}
        blurMode={blurMode}
      />

      {notice && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-xl">
          {notice}
        </div>
      )}
    </div>
  );
};
export default App;
