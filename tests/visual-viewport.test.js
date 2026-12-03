import { describe, it, expect, beforeEach } from 'vitest';
import { trackVisualViewport } from '../js/visual-viewport.js';

/** Layout viewport height of the fake page, in CSS px (iPhone 14 portrait). */
const LAYOUT_HEIGHT = 844;

/**
 * A stand-in for window.visualViewport that the test moves by hand.
 *
 * @typedef {EventTarget & { offsetTop: number, height: number, scale: number }} FakeViewport
 */

/**
 * Builds a fake visual viewport that fills the page, not zoomed.
 *
 * @returns {FakeViewport} The fake viewport.
 */
function fakeViewport() {
  const vv = new EventTarget();
  vv.offsetTop = 0;
  vv.height = LAYOUT_HEIGHT;
  vv.scale = 1;
  return vv;
}

/**
 * Opens a fake iOS keyboard: the visible area gets shorter by the keyboard
 * height and is panned down by offsetTop, then the resize event fires.
 *
 * @param {FakeViewport} vv - The fake viewport.
 * @param {number} keyboard - Keyboard height in CSS px.
 * @param {number} offsetTop - Distance the visible area is panned down, in CSS px.
 * @returns {void}
 */
function openKeyboard(vv, keyboard, offsetTop) {
  vv.height = LAYOUT_HEIGHT - keyboard;
  vv.offsetTop = offsetTop;
  vv.dispatchEvent(new Event('resize'));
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
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: LAYOUT_HEIGHT });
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
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('');
    expect(() => stop()).not.toThrow();
  });
});

describe('trackVisualViewport --vv-bottom (keyboard height still covering the page)', () => {
  it('starts at 0px', () => {
    trackVisualViewport({ visualViewport: fakeViewport() }, root);
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('0px');
  });

  it('is the part of the page under the keyboard below the visible area', () => {
    const vv = fakeViewport();
    trackVisualViewport({ visualViewport: vv }, root);
    // Field near the top: iOS opens a 336px keyboard without panning.
    openKeyboard(vv, 336, 0);
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('336px');
    // Field lower down: iOS pans 100px, so 236px of the page stays under the keyboard.
    openKeyboard(vv, 336, 100);
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('236px');
    // Fully panned: the visible area ends at the page bottom.
    openKeyboard(vv, 336, 336);
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('0px');
    // Keyboard closes.
    openKeyboard(vv, 0, 0);
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('0px');
  });

  it('is 0px while the user pinch-zooms', () => {
    const vv = fakeViewport();
    trackVisualViewport({ visualViewport: vv }, root);
    vv.scale = 2;
    openKeyboard(vv, 336, 0);
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('0px');
  });

  it('measures from the line fixed elements sit on, not the shorter clientHeight iOS reports', () => {
    // iPhone 17, iOS 26: clientHeight is 812, but bottom:0 fixed elements sit
    // on 874. The keyboard and its toolbar take 376px; the visible area is 498px.
    Object.defineProperty(root, 'clientHeight', { configurable: true, value: 812 });
    const vv = fakeViewport();
    vv.height = 874;
    trackVisualViewport({ visualViewport: vv }, root, () => 874);
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('0px');
    vv.height = 498;
    vv.dispatchEvent(new Event('resize'));
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('376px');
    // Panned 100px: 276px of the page stays under the keyboard.
    move(vv, 100);
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('276px');
    // Keyboard closes.
    vv.height = 874;
    move(vv, 0, 'resize');
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('0px');
  });

  it('is 0px with no keyboard even when the visible area ends above the fixed line', () => {
    Object.defineProperty(root, 'clientHeight', { configurable: true, value: 812 });
    const vv = fakeViewport();
    vv.height = 812;
    trackVisualViewport({ visualViewport: vv }, root, () => 874);
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('0px');
  });

  it('falls back to clientHeight when the fixed line cannot be measured', () => {
    const vv = fakeViewport();
    trackVisualViewport({ visualViewport: vv }, root, () => 0);
    openKeyboard(vv, 336, 0);
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('336px');
  });

  it('never goes below 0px when the visible area is taller than the page reports', () => {
    const vv = fakeViewport();
    trackVisualViewport({ visualViewport: vv }, root);
    openKeyboard(vv, -50, 0);
    expect(root.style.getPropertyValue('--vv-bottom')).toBe('0px');
  });
});
