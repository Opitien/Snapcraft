import { defineContentScript } from 'wxt/sandbox';
import { AreaSelector } from '../features/area-capture/overlay';
import { cropViewportScreenshot } from '../features/area-capture/crop';
import { ScrollCaptureController } from '../features/full-page/scroll-controller';
import { findSensitiveRects } from '../features/redact/detect';
import { ExtensionMessage } from '../types/messages';
import { RedactRect } from '../types/screenshot';

const nextPaint = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 120)))
  );

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/** Small message at the bottom of the page ("Copied to clipboard") */
function showToast(text: string, kind: 'ok' | 'error' = 'ok') {
  document.getElementById('snapcraft-toast')?.remove();
  const el = document.createElement('div');
  el.id = 'snapcraft-toast';
  el.textContent = text;
  el.style.cssText = `
    position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%);
    background: ${kind === 'ok' ? '#0f172a' : '#b91c1c'}; color: #fff;
    padding: 10px 16px; border-radius: 10px; font: 600 13px ${FONT};
    box-shadow: 0 10px 30px rgba(0,0,0,.35); z-index: 2147483647; pointer-events: none;
  `;
  document.documentElement.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

/** Big centered countdown. Resolves once the overlay is gone and the page has repainted. */
async function runCountdown(seconds: number): Promise<void> {
  if (seconds <= 0) return;
  const el = document.createElement('div');
  el.id = 'snapcraft-countdown';
  el.style.cssText = `
    position: fixed; top: 24px; left: 50%; transform: translateX(-50%);
    background: rgba(15,23,42,.92); color: #fff; padding: 12px 20px; border-radius: 14px;
    font: 700 15px ${FONT}; z-index: 2147483647; box-shadow: 0 10px 30px rgba(0,0,0,.4);
    pointer-events: none; display: flex; align-items: center; gap: 12px;
  `;
  document.documentElement.appendChild(el);
  for (let s = seconds; s > 0; s--) {
    el.innerHTML = `<span style="font-size:26px;line-height:1;min-width:22px;text-align:center">${s}</span><span>Capturing in ${s}s - get your page ready</span>`;
    await new Promise((r) => setTimeout(r, 1000));
  }
  el.remove();
  await nextPaint();
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] || 'image/png';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

async function copyDataUrlToClipboard(dataUrl: string): Promise<boolean> {
  try {
    const blob = dataUrlToBlob(dataUrl);
    await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]);
    return true;
  } catch (err) {
    console.warn('Clipboard write failed:', err);
    return false;
  }
}

const rectKey = (r: RedactRect) => `${Math.round(r.x / 3)}:${Math.round(r.y / 3)}:${Math.round(r.width / 3)}`;

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  main() {
    let areaSelector: AreaSelector | null = null;
    let scrollController: ScrollCaptureController | null = null;
    let isCapturingFullPage = false;
    let lastInPageShortcut = 0;

    const triggerAreaCapture = () => {
      if (!areaSelector) {
        areaSelector = new AreaSelector();
      }

      areaSelector.start(
        async (result) => {
          try {
            // Let the browser repaint without the selection overlay before grabbing pixels
            await nextPaint();

            // Sensitive text inside the selection (so the editor can redact it in one click)
            const sel = result.rect;
            const redactRects: RedactRect[] = findSensitiveRects()
              .filter(
                (r) => r.x < sel.x + sel.width && r.x + r.width > sel.x && r.y < sel.y + sel.height && r.y + r.height > sel.y
              )
              .map((r) => ({ x: r.x - sel.x, y: r.y - sel.y, width: r.width, height: r.height }));

            const res = await chrome.runtime.sendMessage({ type: 'CAPTURE_VIEWPORT_SLICE' });
            if (!res || !res.dataUrl) {
              throw new Error(res?.error || 'Failed to capture viewport for area crop');
            }

            const croppedDataUrl = await cropViewportScreenshot({
              dataUrl: res.dataUrl,
              rect: result.rect,
              windowWidth: result.windowWidth,
              windowHeight: result.windowHeight,
              devicePixelRatio: result.devicePixelRatio
            });

            await chrome.runtime.sendMessage({
              type: 'SAVE_SCREENSHOT_AND_OPEN',
              payload: {
                mode: 'area',
                dataUrl: croppedDataUrl,
                width: Math.round(result.rect.width * result.devicePixelRatio),
                height: Math.round(result.rect.height * result.devicePixelRatio),
                title: document.title || 'Selected Area',
                url: window.location.href,
                hostname: window.location.hostname,
                devicePixelRatio: result.devicePixelRatio,
                redactRects,
                redactBaseWidth: sel.width
              }
            });
          } catch (err: any) {
            console.error('Area capture error:', err);
            showToast(`Area capture failed: ${err.message || 'Unknown error'}`, 'error');
          }
        },
        () => {
          chrome.runtime.sendMessage({ type: 'AREA_CANCELLED' });
        }
      );
    };

    const triggerFullPageCapture = async () => {
      if (isCapturingFullPage) return;

      isCapturingFullPage = true;
      scrollController = new ScrollCaptureController();

      scrollController.initialize(() => {
        isCapturingFullPage = false;
        chrome.runtime.sendMessage({ type: 'FULL_PAGE_CANCEL' });
      });

      try {
        const sessionId = 'fullpage_' + Date.now();

        // Web apps often scroll an inner panel instead of the page
        const container = ScrollCaptureController.findScrollableContainer();
        if (container) scrollController.setTarget(container);

        const dims = scrollController.getPageDimensions();
        const plan = scrollController.calculateScrollPlan(dims);
        const redactSeen = new Set<string>();
        const redactRects: RedactRect[] = [];

        for (let i = 0; i < plan.length; i++) {
          if (scrollController.cancelled) break;

          const step = plan[i];

          // Scroll to target offset
          await scrollController.scrollToPosition(step.y, 350);

          // Hide sticky/fixed headers on subsequent slices
          if (i > 0) {
            scrollController.hideStickyAndFixedElements();
          }

          scrollController.updateProgress(i + 1, plan.length);

          // Hide our own progress widget so it is not baked into the screenshot
          scrollController.setWidgetVisible(false);
          await nextPaint();

          // Record where sensitive text sits, in page (or container) coordinates
          try {
            const clip = scrollController.getClip();
            const scrollTop = clip && container ? container.scrollTop : window.scrollY;
            for (const r of findSensitiveRects()) {
              let rr: RedactRect;
              if (clip) {
                if (r.x + r.width < clip.x || r.x > clip.x + clip.width || r.y + r.height < clip.y || r.y > clip.y + clip.height) continue;
                rr = { x: r.x - clip.x, y: r.y - clip.y + scrollTop, width: r.width, height: r.height };
              } else {
                rr = { x: r.x + window.scrollX, y: r.y + scrollTop, width: r.width, height: r.height };
              }
              const key = rectKey(rr);
              if (!redactSeen.has(key) && redactRects.length < 400) {
                redactSeen.add(key);
                redactRects.push(rr);
              }
            }
          } catch {
            // redaction hints are best-effort
          }

          // Tell background to record slice into session
          const recRes = await chrome.runtime.sendMessage({
            type: 'FULL_PAGE_RECORD_SLICE',
            payload: {
              sessionId,
              index: step.index,
              y: step.y,
              isLast: step.isLast,
              overlapY: step.overlapY,
              clip: scrollController.getClip()
            }
          });

          scrollController.setWidgetVisible(true);

          if (!recRes || !recRes.success) {
            throw new Error(recRes?.error || `Failed to record slice ${i + 1}`);
          }

          // Throttle pause between slices to respect Chrome limits (max 2 captures/second)
          await new Promise((r) => setTimeout(r, 600));
        }

        if (scrollController.cancelled) {
          return;
        }

        scrollController.updateProgress(plan.length, plan.length);

        // Clean up styles and scroll position immediately
        scrollController.cleanup();

        // Tell background that all slices are captured
        await chrome.runtime.sendMessage({
          type: 'FULL_PAGE_COMPLETE',
          payload: {
            sessionId,
            title: document.title || 'Full Page Screenshot',
            url: window.location.href,
            hostname: window.location.hostname,
            pageDim: dims,
            redactRects,
            redactBaseWidth: dims.viewportWidth
          }
        });
      } catch (err: any) {
        console.error('Full page capture error:', err);
        if (scrollController) {
          scrollController.cleanup();
        }
        showToast(`Full-page capture failed: ${err.message || 'Unknown error'}`, 'error');
      } finally {
        isCapturingFullPage = false;
      }
    };

    // --- DIRECT IN-PAGE KEYBOARD SHORTCUTS LISTENER ---
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey) {
        // Use the physical key (e.code): Alt/Shift change e.key on many layouts and on macOS
        const key = e.code.replace(/^Key/, '');
        const now = Date.now();
        if (now - lastInPageShortcut < 900) return; // 900ms debounce

        if (key === 'V') {
          e.preventDefault();
          e.stopPropagation();
          lastInPageShortcut = now;
          chrome.runtime.sendMessage({ type: 'CAPTURE_VISIBLE' });
        } else if (key === 'A') {
          e.preventDefault();
          e.stopPropagation();
          lastInPageShortcut = now;
          triggerAreaCapture();
        } else if (key === 'F') {
          e.preventDefault();
          e.stopPropagation();
          lastInPageShortcut = now;
          chrome.runtime.sendMessage({ type: 'START_FULL_PAGE_CAPTURE' });
        }
      }
    }, true);

    // --- EXTENSION MESSAGES LISTENER ---
    chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
      switch (message.type) {
        case 'PING':
          sendResponse({ ready: true });
          return true;

        case 'START_AREA_CAPTURE': {
          triggerAreaCapture();
          sendResponse({ started: true });
          return true;
        }

        case 'START_FULL_PAGE_CAPTURE': {
          if (isCapturingFullPage) {
            sendResponse({ started: false, error: 'Capture already in progress' });
            return true;
          }
          triggerFullPageCapture();
          sendResponse({ started: true });
          return true;
        }

        case 'FULL_PAGE_CANCEL': {
          if (scrollController) {
            scrollController.cancel();
          }
          isCapturingFullPage = false;
          sendResponse({ cancelled: true });
          return true;
        }

        case 'COUNTDOWN': {
          const seconds = Number((message.payload as any)?.seconds) || 0;
          runCountdown(seconds).then(() => sendResponse({ done: true }));
          return true;
        }

        case 'GET_SENSITIVE_RECTS': {
          let rects: RedactRect[] = [];
          try {
            rects = findSensitiveRects();
          } catch {
            // best-effort
          }
          sendResponse({ rects, baseWidth: window.innerWidth });
          return true;
        }

        case 'COPY_IMAGE': {
          const dataUrl = (message.payload as any)?.dataUrl as string;
          copyDataUrlToClipboard(dataUrl).then((ok) => sendResponse({ ok }));
          return true;
        }

        case 'SHOW_TOAST': {
          const p = message.payload as any;
          showToast(String(p?.text || ''), p?.kind === 'error' ? 'error' : 'ok');
          sendResponse({ ok: true });
          return true;
        }
      }
    });
  }
});
