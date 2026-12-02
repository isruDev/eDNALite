// js/visual-viewport.js
// Keeps the header on screen while the iOS keyboard is open.

/** Largest pinch-zoom factor still treated as "not zoomed". */
const UNZOOMED_SCALE = 1.01;

/**
 * Writes the distance from the page's layout viewport top to the top of the
 * visible area into the --vv-top CSS property, and keeps it current.
 *
 * @param {{ visualViewport?: (EventTarget & { offsetTop: number, scale: number }) | null }} [win=window] -
 *   The window (a stand-in in tests).
 * @param {HTMLElement} [root=document.documentElement] - Element that gets --vv-top.
 * @returns {() => void} Stops tracking. Does nothing when visualViewport is missing.
 * @remarks iOS does not shrink the layout viewport when the keyboard opens:
 * it pans the visible area down inside it. Sticky and fixed elements stay at
 * the layout viewport top, so the header and Back scroll off the screen and
 * page content shows under the status bar. The stylesheet moves them down by
 * --vv-top. Android resizes the layout viewport instead; there the value stays
 * 0px. While the user pinch-zooms the value is 0px, so the header keeps its
 * normal place in the zoomed page.
 * @example
 * trackVisualViewport();
 */
export function trackVisualViewport(win = window, root = document.documentElement) {
  const vv = win.visualViewport;
  if (!vv) return () => {};

  /**
   * Copies the visible area's offset to --vv-top.
   *
   * @returns {void}
   */
  const update = () => {
    const top = vv.scale <= UNZOOMED_SCALE ? Math.max(0, vv.offsetTop) : 0;
    root.style.setProperty('--vv-top', `${top}px`);
  };

  vv.addEventListener('scroll', update);
  vv.addEventListener('resize', update);
  update();
  return () => {
    vv.removeEventListener('scroll', update);
    vv.removeEventListener('resize', update);
  };
}
