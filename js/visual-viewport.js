// js/visual-viewport.js
// Keeps the header on screen while the iOS keyboard is open.

/** Largest pinch-zoom factor still treated as "not zoomed". */
const UNZOOMED_SCALE = 1.01;

/**
 * Writes where the visible area sits inside the page's layout viewport into
 * two CSS properties, and keeps them current: --vv-top (layout top to visible
 * top) and --vv-bottom (visible bottom to layout bottom).
 *
 * @param {{ visualViewport?: (EventTarget & { offsetTop: number, height: number, scale: number }) | null }} [win=window] -
 *   The window (a stand-in in tests).
 * @param {HTMLElement} [root=document.documentElement] - Element that gets the
 *   properties; its clientHeight is the layout viewport height.
 * @returns {() => void} Stops tracking. Does nothing when visualViewport is missing.
 * @remarks iOS does not shrink the layout viewport when the keyboard opens:
 * it pans the visible area down inside it. Sticky and fixed elements stay at
 * the layout viewport edges, so the header and Back scroll off the screen,
 * page content shows under the status bar, and a bottom-fixed element (the
 * "Update ready" banner) sits under the keyboard. The stylesheet moves top
 * elements down by --vv-top and bottom elements up by --vv-bottom. Android
 * resizes the layout viewport instead; there both values stay 0px. While the
 * user pinch-zooms both values are 0px, so fixed elements keep their normal
 * place in the zoomed page.
 * @example
 * trackVisualViewport();
 */
export function trackVisualViewport(win = window, root = document.documentElement) {
  const vv = win.visualViewport;
  if (!vv) return () => {};

  /**
   * Copies the visible area's position to --vv-top and --vv-bottom.
   *
   * @returns {void}
   */
  const update = () => {
    const unzoomed = vv.scale <= UNZOOMED_SCALE;
    const top = unzoomed ? Math.max(0, vv.offsetTop) : 0;
    const bottom = unzoomed ? Math.max(0, root.clientHeight - vv.offsetTop - vv.height) : 0;
    root.style.setProperty('--vv-top', `${top}px`);
    root.style.setProperty('--vv-bottom', `${bottom}px`);
  };

  vv.addEventListener('scroll', update);
  vv.addEventListener('resize', update);
  update();
  return () => {
    vv.removeEventListener('scroll', update);
    vv.removeEventListener('resize', update);
  };
}
