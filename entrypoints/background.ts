import { defineBackground } from 'wxt/sandbox';
import { captureVisibleViewport, isRestrictedUrl } from '../features/visible-capture/capture';
import { saveScreenshot, generateThumbnail } from '../services/db';
import { getSettings } from '../services/storage';
import { buildFilename, cleanSubfolder, FORMAT_INFO } from '../services/filename';
import { stitchSlices, isOversized, cropToClip, reencodeDataUrl, blobToDataUrl } from '../features/full-page/stitch';
import { ScreenshotItem, SliceItem, PageDimensionsData, RedactRect } from '../types/screenshot';
import { ExtensionMessage } from '../types/messages';

interface FullPageSession {
  sessionId: string;
  slices: SliceItem[];
  pageDim?: PageDimensionsData;
  title: string;
  url: string;
  hostname: string;
}

const activeSessions = new Map<string, FullPageSession>();

/** Pages bigger than this (in pixels) are stitched in the editor instead, to protect the worker's memory */
const MAX_WORKER_STITCH_PIXELS = 80_000_000;

export default defineBackground(() => {
  let lastCommandTime = 0;

  // --- KEYBOARD SHORTCUTS ---
  chrome.commands.onCommand.addListener(async (command) => {
    try {
      const now = Date.now();
      if (now - lastCommandTime < 800) return;
      lastCommandTime = now;

      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const activeTab = tabs[0];
      if (!activeTab || !activeTab.id) return;

      if (isRestrictedUrl(activeTab.url)) {
        console.warn('Cannot capture restricted page:', activeTab.url);
        flashBadge(activeTab.id, '!', '#f59e0b');
        return;
      }

      switch (command) {
        case 'visible-capture':
          await handleVisibleCapture(activeTab.id);
          break;
        case 'full-page-capture':
          await handleStartFullPageCapture(activeTab.id);
          break;
        case 'area-capture':
          await handleStartAreaCapture(activeTab.id);
          break;
      }
    } catch (err) {
      console.error('Command handling error:', err);
      flashBadge(undefined, 'ERR', '#dc2626');
    }
  });

  // --- MESSAGE DISPATCHER ---
  chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
    (async () => {
      try {
        switch (message.type) {
          case 'CAPTURE_VISIBLE': {
            const tabId = message.payload?.tabId || sender.tab?.id || (await activeTabId());
            if (!tabId) throw new Error('No active tab available for capture');

            const result = await handleVisibleCapture(tabId);
            sendResponse({ success: true, id: result.id });
            break;
          }

          case 'START_AREA_CAPTURE': {
            const tabId = message.payload?.tabId || sender.tab?.id || (await activeTabId());
            if (!tabId) throw new Error('No active tab available for area capture');

            await handleStartAreaCapture(tabId);
            sendResponse({ success: true });
            break;
          }

          case 'START_FULL_PAGE_CAPTURE': {
            const tabId = message.payload?.tabId || sender.tab?.id || (await activeTabId());
            if (!tabId) throw new Error('No active tab available for full page capture');

            await handleStartFullPageCapture(tabId);
            sendResponse({ success: true });
            break;
          }

          case 'CAPTURE_VIEWPORT_SLICE': {
            const sliceWindowId = sender.tab?.windowId;
            if (sender.tab?.url && isRestrictedUrl(sender.tab.url)) {
              throw new Error('Chrome security prevents extensions from capturing chrome:// or internal pages.');
            }
            const sliceDataUrl = await captureTabWithRetry(sliceWindowId);
            sendResponse({ dataUrl: sliceDataUrl });
            break;
          }

          case 'FULL_PAGE_RECORD_SLICE': {
            const { sessionId, index, y, isLast, overlapY, clip } = message.payload as any;
            const recordWindowId = sender.tab?.windowId;

            if (sender.tab?.url && isRestrictedUrl(sender.tab.url)) {
              throw new Error('Chrome security prevents extensions from capturing chrome:// or internal pages.');
            }

            let session = activeSessions.get(sessionId);
            if (!session) {
              session = {
                sessionId,
                slices: [],
                title: sender.tab?.title || 'Full Page Screenshot',
                url: sender.tab?.url || '',
                hostname: sender.tab?.url ? new URL(sender.tab.url).hostname : 'webpage'
              };
              activeSessions.set(sessionId, session);
            }

            // Capture the current viewport slice (cropped to the panel when an inner container scrolls)
            let recordDataUrl = await captureTabWithRetry(recordWindowId);
            if (clip) recordDataUrl = await cropToClip(recordDataUrl, clip);

            session.slices.push({ index, y, isLast, overlapY, dataUrl: recordDataUrl });

            sendResponse({ success: true, index });
            break;
          }

          case 'FULL_PAGE_COMPLETE': {
            const { sessionId, title, url, hostname, pageDim, redactRects, redactBaseWidth } = message.payload as any;
            const session = activeSessions.get(sessionId);
            if (!session || session.slices.length === 0) {
              throw new Error('No captured slices found for full page session');
            }

            session.pageDim = pageDim;
            session.title = title || session.title;
            session.url = url || session.url;
            session.hostname = hostname || session.hostname;

            const thumb = await generateThumbnail(session.slices[0].dataUrl, 320);

            // Stitch here so copy / auto-download work without opening the editor.
            // Very large pages are left to the editor.
            let dataUrl = '';
            let oversized = false;
            const pixels = pageDim.viewportWidth * pageDim.devicePixelRatio * pageDim.totalHeight * pageDim.devicePixelRatio;
            if (pixels <= MAX_WORKER_STITCH_PIXELS) {
              try {
                oversized = await isOversized(session.slices, pageDim);
                dataUrl = await stitchSlices(session.slices, pageDim);
              } catch (err) {
                console.warn('Background stitch failed, editor will stitch:', err);
                dataUrl = '';
              }
            }

            const item: ScreenshotItem = {
              id: sessionId,
              dataUrl,
              thumbnailUrl: thumb,
              title: session.title,
              url: session.url,
              hostname: session.hostname,
              width: Math.round(pageDim.totalWidth * pageDim.devicePixelRatio),
              height: Math.round(pageDim.totalHeight * pageDim.devicePixelRatio),
              devicePixelRatio: pageDim.devicePixelRatio,
              timestamp: Date.now(),
              mode: 'full-page',
              slices: dataUrl && !oversized ? undefined : session.slices,
              pageDim: session.pageDim,
              oversized: oversized || undefined,
              redactRects: cleanRects(redactRects),
              redactBaseWidth
            };

            activeSessions.delete(sessionId);
            await finalizeCapture(item, sender.tab?.id);

            sendResponse({ success: true, id: sessionId });
            break;
          }

          case 'SAVE_SCREENSHOT_AND_OPEN': {
            const payload = message.payload as any;
            if (!payload) throw new Error('No screenshot payload provided');

            const id = newId();
            const saveThumb = await generateThumbnail(payload.dataUrl, 320);

            const saveItem: ScreenshotItem = {
              id,
              dataUrl: payload.dataUrl,
              thumbnailUrl: saveThumb,
              title: payload.title || 'Screenshot',
              url: payload.url || '',
              hostname: payload.hostname || 'webpage',
              width: payload.width,
              height: payload.height,
              devicePixelRatio: payload.devicePixelRatio || 1,
              timestamp: Date.now(),
              mode: payload.mode,
              redactRects: cleanRects(payload.redactRects),
              redactBaseWidth: payload.redactBaseWidth
            };

            await finalizeCapture(saveItem, sender.tab?.id);

            sendResponse({ success: true, id });
            break;
          }

          case 'OPEN_EDITOR': {
            if (message.payload?.screenshotId) {
              const editorUrl = chrome.runtime.getURL(`/editor.html?id=${message.payload.screenshotId}`);
              await chrome.tabs.create({ url: editorUrl });
            }
            sendResponse({ success: true });
            break;
          }

          default:
            sendResponse({ unhandled: true });
        }
      } catch (err: any) {
        console.error('Background message error:', err);
        sendResponse({ success: false, error: err.message || 'Unknown error' });
      }
    })();

    return true; // Keep channel open for async responses
  });
});

const newId = () => 'snap_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

function cleanRects(rects: unknown): RedactRect[] | undefined {
  if (!Array.isArray(rects) || rects.length === 0) return undefined;
  return rects
    .filter((r) => r && [r.x, r.y, r.width, r.height].every((n) => Number.isFinite(n)))
    .slice(0, 400)
    .map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height }));
}

async function activeTabId(): Promise<number | undefined> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0]?.id;
}

/**
 * Briefly show a badge on the toolbar icon so shortcut failures are not silent
 */
function flashBadge(tabId: number | undefined, text: string, color: string) {
  try {
    chrome.action.setBadgeBackgroundColor({ color });
    chrome.action.setBadgeText({ text, ...(tabId ? { tabId } : {}) });
    setTimeout(() => chrome.action.setBadgeText({ text: '', ...(tabId ? { tabId } : {}) }), 2500);
  } catch {
    // badge is best-effort
  }
}

/** Make sure our content script is running in the tab (it is missing on tabs opened before install/reload) */
async function ensureContentScript(tabId: number): Promise<void> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'PING' });
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content-scripts/content.js'] });
    await new Promise((r) => setTimeout(r, 150));
  }
}

async function tellTab<T = any>(tabId: number, message: ExtensionMessage): Promise<T | undefined> {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    return undefined;
  }
}

/** Show the on-page countdown if the user asked for a capture delay */
async function applyCaptureDelay(tabId: number): Promise<void> {
  const { captureDelay } = await getSettings();
  if (!captureDelay || captureDelay <= 0) return;
  await ensureContentScript(tabId);
  await tellTab(tabId, { type: 'COUNTDOWN', payload: { seconds: captureDelay } });
}

/**
 * Save a finished capture, then do whatever the settings ask for:
 * copy to clipboard, save a file to Downloads, open the editor, or just confirm with a toast.
 */
async function finalizeCapture(item: ScreenshotItem, tabId?: number): Promise<void> {
  await saveScreenshot(item);
  const settings = await getSettings();
  const done: string[] = ['Saved'];

  if (item.dataUrl) {
    if (settings.autoCopyAfterCapture && tabId) {
      await ensureContentScript(tabId).catch(() => undefined);
      const res = await tellTab<{ ok: boolean }>(tabId, { type: 'COPY_IMAGE', payload: { dataUrl: item.dataUrl } });
      if (res?.ok) done.push('copied to clipboard');
    }

    if (settings.autoDownload) {
      try {
        const fmt = FORMAT_INFO[settings.imageFormat] || FORMAT_INFO.png;
        const url =
          fmt.mime === 'image/png'
            ? item.dataUrl
            : await blobToDataUrl(await reencodeDataUrl(item.dataUrl, fmt.mime, settings.jpegQuality));
        const name = `${buildFilename(settings.filenameTemplate, item)}.${fmt.ext}`;
        const sub = cleanSubfolder(settings.downloadSubfolder);
        await chrome.downloads.download({
          url,
          filename: sub ? `${sub}/${name}` : name,
          saveAs: false,
          conflictAction: 'uniquify'
        });
        done.push('downloaded');
      } catch (err) {
        console.warn('Auto-download failed:', err);
      }
    }
  } else if (settings.autoCopyAfterCapture || settings.autoDownload) {
    done.push('open the editor to export (page is very large)');
  }

  if (settings.openEditorAfterCapture) {
    await chrome.tabs.create({ url: chrome.runtime.getURL(`/editor.html?id=${item.id}`) });
  } else if (tabId) {
    await tellTab(tabId, { type: 'SHOW_TOAST', payload: { text: `SnapCraft: ${done.join(', ')}` } });
  }
}

/**
 * Capture visible tab with automatic retry to prevent rate limit exceptions
 */
async function captureTabWithRetry(windowId?: number, retries = 3): Promise<string> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const capturedData = await new Promise<string>((resolve, reject) => {
        const callback = (data?: string) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else if (!data) {
            reject(new Error('captureVisibleTab returned empty data'));
          } else {
            resolve(data);
          }
        };

        if (typeof windowId === 'number') {
          chrome.tabs.captureVisibleTab(windowId, { format: 'png' }, callback);
        } else {
          chrome.tabs.captureVisibleTab({ format: 'png' }, callback);
        }
      });
      return capturedData;
    } catch (err) {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 550));
      } else {
        throw err;
      }
    }
  }
  throw new Error('Capture failed after retries');
}

/**
 * Handle Visible Viewport Screenshot
 */
async function handleVisibleCapture(tabId: number): Promise<{ id: string }> {
  const targetTab = await chrome.tabs.get(tabId);
  if (!targetTab) throw new Error('Tab not found');

  if (isRestrictedUrl(targetTab.url)) {
    throw new Error('Chrome does not allow extensions to capture internal browser or Web Store pages.');
  }

  await applyCaptureDelay(tabId);

  // Where sensitive text sits in the viewport (best-effort, needs the content script)
  let redactRects: RedactRect[] | undefined;
  let redactBaseWidth: number | undefined;
  try {
    await ensureContentScript(tabId);
    const found = await tellTab<{ rects: RedactRect[]; baseWidth: number }>(tabId, { type: 'GET_SENSITIVE_RECTS' });
    redactRects = cleanRects(found?.rects);
    redactBaseWidth = found?.baseWidth;
  } catch {
    // ignore
  }

  const result = await captureVisibleViewport(tabId);
  const id = newId();
  const thumb = await generateThumbnail(result.dataUrl, 320);

  const item: ScreenshotItem = {
    id,
    dataUrl: result.dataUrl,
    thumbnailUrl: thumb,
    title: result.title,
    url: result.url,
    hostname: result.hostname,
    width: result.width,
    height: result.height,
    devicePixelRatio: result.devicePixelRatio,
    timestamp: Date.now(),
    mode: 'visible',
    redactRects,
    redactBaseWidth
  };

  await finalizeCapture(item, tabId);
  return { id };
}

/**
 * Handle Custom Area Capture Initiation
 */
async function handleStartAreaCapture(tabId: number): Promise<void> {
  const targetTab = await chrome.tabs.get(tabId);
  if (!targetTab) throw new Error('Tab not found');

  if (isRestrictedUrl(targetTab.url)) {
    throw new Error('Chrome does not allow extensions to interact with internal browser or Web Store pages.');
  }

  await ensureContentScript(tabId);
  await chrome.tabs.sendMessage(tabId, { type: 'START_AREA_CAPTURE' });
}

/**
 * Handle Full Page Capture Initiation
 */
async function handleStartFullPageCapture(tabId: number): Promise<void> {
  const targetTab = await chrome.tabs.get(tabId);
  if (!targetTab) throw new Error('Tab not found');

  if (isRestrictedUrl(targetTab.url)) {
    throw new Error('Chrome does not allow extensions to interact with internal browser or Web Store pages.');
  }

  await ensureContentScript(tabId);
  await applyCaptureDelay(tabId);
  await chrome.tabs.sendMessage(tabId, { type: 'START_FULL_PAGE_CAPTURE' });
}
