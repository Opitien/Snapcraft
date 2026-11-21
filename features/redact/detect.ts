import { RedactRect } from '../../types/screenshot';

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const CARD = /(?:\d[ -]?){13,19}/g;
// International (+..) or US-style (415-555-0132, (415) 555 0132). Plain digit groups are not treated as phones.
const PHONE = /\+\d{1,3}[\s.-]?\(?\d{1,4}\)?(?:[\s.-]?\d{2,4}){2,4}|\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'OPTION', 'CODE-BLOCK']);

function luhn(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

/** Find the [start,end) ranges inside text that look like emails, card numbers or phone numbers */
export function findSensitiveSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (const m of text.matchAll(EMAIL)) spans.push([m.index!, m.index! + m[0].length]);
  for (const m of text.matchAll(CARD)) {
    const digits = m[0].replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) {
      const trimmed = m[0].trimEnd();
      spans.push([m.index!, m.index! + trimmed.length]);
    }
  }
  for (const m of text.matchAll(PHONE)) {
    const digits = m[0].replace(/\D/g, '');
    const s = m.index!;
    const e = s + m[0].length;
    const overlaps = spans.some(([a, b]) => s < b && e > a);
    if (!overlaps && digits.length >= 10 && digits.length <= 15) spans.push([s, e]);
  }
  return spans;
}

const pad = 2;
const toRect = (r: DOMRect | DOMRectReadOnly): RedactRect => ({
  x: r.left - pad,
  y: r.top - pad,
  width: r.width + pad * 2,
  height: r.height + pad * 2
});

/**
 * Find sensitive text currently visible in the viewport (emails, card numbers, phone numbers,
 * password fields). Rectangles are in viewport CSS pixels.
 */
export function findSensitiveRects(): RedactRect[] {
  const out: RedactRect[] = [];
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const inView = (r: DOMRect | DOMRectReadOnly) =>
    r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;

  if (!document.body) return out;

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      if (parent.closest('[id^="snapcraft-"]')) return NodeFilter.FILTER_REJECT;
      const t = node.nodeValue || '';
      return t.length >= 6 ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    }
  });

  const range = document.createRange();
  let count = 0;
  while (walker.nextNode() && count < 4000) {
    count++;
    const node = walker.currentNode as Text;
    const text = node.nodeValue || '';
    const spans = findSensitiveSpans(text);
    if (spans.length === 0) continue;
    const parent = node.parentElement!;
    if (!inView(parent.getBoundingClientRect())) continue;
    for (const [s, e] of spans) {
      try {
        range.setStart(node, s);
        range.setEnd(node, e);
        for (const r of Array.from(range.getClientRects())) {
          if (inView(r)) out.push(toRect(r));
        }
      } catch {
        // ignore detached ranges
      }
    }
  }

  document.querySelectorAll<HTMLInputElement>('input').forEach((input) => {
    const r = input.getBoundingClientRect();
    if (!inView(r)) return;
    const ac = (input.getAttribute('autocomplete') || '').toLowerCase();
    const sensitive =
      input.type === 'password' ||
      ac.startsWith('cc-') ||
      (input.value && findSensitiveSpans(input.value).length > 0);
    if (sensitive) out.push(toRect(r));
  });

  return out;
}
