import { describe, it, expect, beforeEach } from 'vitest';
import { trackVisualViewport } from '../js/visual-viewport.js';

/**
 * A stand-in for window.visualViewport that the test moves by hand.
 *
 * @typedef {EventTarget & { offsetTop: number, scale: number }} FakeViewport
 */

/**
 * Builds a fake visual viewport at the top of the page, not zoomed.
 *
 * @returns {FakeViewport} The fake viewport.
 */
function fakeViewport() {
  const vv = new EventTarget();
  vv.offsetTop = 0;
  vv.scale = 1;
  return vv;
}

/**
 * Moves the fake viewport and fires the event iOS fires.
 *
 * @param {FakeViewport} vv - The fake viewport.
 * @param {number} offsetTop - New distance from the layout viewport top, in CSS px.
 * @param {'scroll'|'resize'} [type='scroll'] - Event to fire.
 * @returns {void}
 */
function move(vv, offsetTop, type = 'scroll') {
  vv.offsetTop = offsetTop;
  vv.dispatchEvent(new Event(type));
}

let root;
beforeEach(() => {
  root = document.createElement('html');
});

describe('trackVisualViewport', () => {
  it('starts at 0px', () => {
    trackVisualViewport({ visualViewport: fakeViewport() }, root);
    expect(root.style.getPropertyValue('--vv-top')).toBe('0px');
  });

  it('follows the visible area when the iOS keyboard pans it down (scroll and resize)', () => {
    const vv = fakeViewport();
    trackVisualViewport({ visualViewport: vv }, root);
    move(vv, 312.5);
    expect(root.style.getPropertyValue('--vv-top')).toBe('312.5px');
    move(vv, 120, 'resize');
    expect(root.style.getPropertyValue('--vv-top')).toBe('120px');
    move(vv, 0, 'resize');
    expect(root.style.getPropertyValue('--vv-top')).toBe('0px');
  });

  it('never moves the header above the page top', () => {
    const vv = fakeViewport();
    trackVisualViewport({ visualViewport: vv }, root);
    move(vv, -40);
    expect(root.style.getPropertyValue('--vv-top')).toBe('0px');
  });

  it('leaves the header in place while the user pinch-zooms', () => {
    const vv = fakeViewport();
    trackVisualViewport({ visualViewport: vv }, root);
    vv.scale = 2;
    move(vv, 200);
    expect(root.style.getPropertyValue('--vv-top')).toBe('0px');
  });

  it('stops following after the returned function is called', () => {
    const vv = fakeViewport();
    const stop = trackVisualViewport({ visualViewport: vv }, root);
    stop();
    move(vv, 200);
    expect(root.style.getPropertyValue('--vv-top')).toBe('0px');
  });

  it('does nothing in a browser without visualViewport', () => {
    const stop = trackVisualViewport({}, root);
    expect(root.style.getPropertyValue('--vv-top')).toBe('');
    expect(() => stop()).not.toThrow();
  });
});
