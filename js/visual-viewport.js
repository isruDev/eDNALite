// js/visual-viewport.js
// Keeps the header on screen while the iOS keyboard is open.

/** Largest pinch-zoom factor still treated as "not zoomed". */
const UNZOOMED_SCALE = 1.01;

/**
 * Creates a hidden zero-size element pinned to bottom: 0 and returns a
 * function that reads where that line is.
 *
 * @param {Document} doc - Document that gets the probe element.
 * @returns {{ read: () => number, remove: () => void }} read() gives the
 *   probe's bottom edge in layout viewport px (0 when it cannot be measured);
 *   remove() takes the probe out of the page.
 * @remarks On iOS 26 (iPhone 17, installed app) documentElement.clientHeight
 * can be shorter than the line bottom-fixed elements sit on. Measuring the
 * line itself gives the value that matches where the "Update ready" banner is.
 * @example
 * const probe = createFixedBottomProbe(document);
 * probe.read(); // 874
 */
function createFixedBottomProbe(doc) {
  const el = doc.createElement('div');
  el.id = 'vv-fixed-probe';
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:0;visibility:hidden;pointer-events:none;';
  (doc.body || doc.documentElement).appendChild(el);
  return {
    read: () => el.getBoundingClientRect().bottom,
    remove: () => el.remove(),
  };
}

/**
 * Writes where the visible area sits inside the page's layout viewport into
 * two CSS properties, and keeps them current: --vv-top (layout top to visible
 * top) and --vv-bottom (visible bottom to the line bottom-fixed elements sit on).
 *
 * @param {{ visualViewport?: (EventTarget & { offsetTop: number, height: number, scale: number }) | null }} [win=window] -
 *   The window (a stand-in in tests).
 * @param {HTMLElement} [root=document.documentElement] - Element that gets the
 *   properties; its clientHeight is the layout viewport height.
 * @param {() => number} [fixedBottom] - Returns where bottom: 0 fixed elements
 *   sit, in layout viewport px; 0 means unknown. Defaults to a hidden probe.
 * @returns {() => void} Stops tracking. Does nothing when visualViewport is missing.
 * @remarks iOS does not shrink the layout viewport when the keyboard opens:
 * it pans the visible area down inside it. Sticky and fixed elements stay at
 * the layout viewport edges, so the header and Back scroll off the screen,
 * page content shows under the status bar, and a bottom-fixed element (the
 * "Update ready" banner) sits under the keyboard. The stylesheet moves top
 * elements down by --vv-top and bottom elements up by --vv-bottom. Android
 * resizes the layout viewport instead; there both values stay 0px. While the
 * user pinch-zooms both values are 0px, so fixed elements keep their normal
 * place in the zoomed page. --vv-bottom is measured from the larger of
 * clientHeight and the fixed line: on an iPhone 17 (iOS 26) clientHeight was
 * 812 px while the banner sat on 874 px, which left 62 px of the banner under
 * the keyboard toolbar. With no keyboard (the visible area is at least
 * clientHeight tall) --vv-bottom is 0px.
 * @example
 * trackVisualViewport();
 */
export function trackVisualViewport(win = window, root = document.documentElement, fixedBottom) {
  const vv = win.visualViewport;
  if (!vv) return () => {};
  const probe = fixedBottom ? null : createFixedBottomProbe(root.ownerDocument || document);
  const readFixedBottom = fixedBottom || probe.read;

  /**
   * Copies the visible area's position to --vv-top and --vv-bottom.
   *
   * @returns {void}
   */
  const update = () => {
    const unzoomed = vv.scale <= UNZOOMED_SCALE;
    const keyboardOpen = vv.height < root.clientHeight;
    const layoutBottom = Math.max(root.clientHeight, readFixedBottom() || 0);
    const top = unzoomed ? Math.max(0, vv.offsetTop) : 0;
    const bottom = unzoomed && keyboardOpen ? Math.max(0, layoutBottom - vv.offsetTop - vv.height) : 0;
    root.style.setProperty('--vv-top', `${top}px`);
    root.style.setProperty('--vv-bottom', `${bottom}px`);
  };

  vv.addEventListener('scroll', update);
  vv.addEventListener('resize', update);
  update();
  return () => {
    vv.removeEventListener('scroll', update);
    vv.removeEventListener('resize', update);
    if (probe) probe.remove();
  };
}
