// js/keep-in-view.js
// Scrolls the page so a field and the message under it are inside the part
// of the screen the user can see while the keyboard is open.

/**
 * Height (CSS px) kept free above the bottom of the visible area. Chrome on
 * Android draws its autofill bar (keys, cards, addresses) over the page just
 * above the keyboard, inside the visual viewport; it is 48 px plus a small gap.
 */
export const KEYBOARD_BAR_PX = 56;

/** Largest pinch-zoom factor still treated as "not zoomed" (as in js/visual-viewport.js). */
const UNZOOMED_SCALE = 1.01;

/**
 * Top and bottom of a box, in layout viewport coordinates (getBoundingClientRect).
 *
 * @typedef {{ top: number, bottom: number }} Span
 */

/**
 * The window properties read here, so tests can pass a stand-in.
 *
 * @typedef {{ visualViewport?: { offsetTop: number, height: number, scale: number }|null, innerHeight: number, scrollBy?: (options: ScrollToOptions) => void }} ViewWindow
 */

/**
 * Computes how far to scroll down so a span fits inside an area.
 *
 * @param {Span} span - The box to show.
 * @param {Span} area - The visible area.
 * @returns {number} Pixels to scroll down (negative: up); 0 when the span is inside.
 * @remarks When the span is taller than the area, its top wins: the field
 * stays visible and the message under it may stay partly hidden.
 * @example
 * scrollDeltaToShow({ top: 400, bottom: 520 }, { top: 60, bottom: 450 }); // 70
 */
export function scrollDeltaToShow(span, area) {
  if (span.top < area.top) return span.top - area.top;
  if (span.bottom <= area.bottom) return 0;
  return Math.min(span.bottom - area.bottom, span.top - area.top);
}

/**
 * Returns the part of the layout viewport the user can see and read.
 *
 * @param {ViewWindow} win - The window.
 * @param {Document} doc - The document (for the sticky header).
 * @returns {Span} Below the app header and the top of the visual viewport;
 *   above the bottom of the visual viewport minus KEYBOARD_BAR_PX.
 * @remarks With the keyboard open, Android Chrome shrinks only the visual
 * viewport and iOS pans it down; both show in visualViewport.
 * @example
 * const area = visibleArea(window, document);
 */
export function visibleArea(win, doc) {
  const vv = win.visualViewport;
  const top = vv ? vv.offsetTop : 0;
  const height = vv ? vv.height : win.innerHeight;
  const header = doc.getElementById('app-header');
  const headerBottom = header ? header.getBoundingClientRect().bottom : 0;
  return { top: Math.max(top, headerBottom), bottom: top + height - KEYBOARD_BAR_PX };
}

/**
 * Scrolls the page so the top of one element and the bottom of another are
 * both visible (a field and the message under it).
 *
 * @param {Element} first - Upper element; its top must stay visible.
 * @param {Element} last - Lower element; its bottom should be visible.
 * @param {ViewWindow} [win=window] - The window.
 * @param {Document} [doc=document] - The document.
 * @returns {void}
 * @remarks Does nothing while the user pinch-zooms: the zoomed page is the
 * user's choice. The scroll is instant, so the message is in place the
 * moment it is announced.
 * @example
 * keepInView(field, message);
 */
export function keepInView(first, last, win = window, doc = document) {
  if (win.visualViewport && win.visualViewport.scale > UNZOOMED_SCALE) return;
  const span = { top: first.getBoundingClientRect().top, bottom: last.getBoundingClientRect().bottom };
  const delta = scrollDeltaToShow(span, visibleArea(win, doc));
  if (delta !== 0 && typeof win.scrollBy === 'function') win.scrollBy({ top: delta, behavior: 'instant' });
}
