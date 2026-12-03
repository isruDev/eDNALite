import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { scrollDeltaToShow, visibleArea, keepInView, KEYBOARD_BAR_PX } from '../js/keep-in-view.js';

describe('scrollDeltaToShow', () => {
  const area = { top: 60, bottom: 450 };

  it('is 0 when the span is inside the area', () => {
    expect(scrollDeltaToShow({ top: 100, bottom: 400 }, area)).toBe(0);
  });

  it('scrolls down by the part below the area', () => {
    expect(scrollDeltaToShow({ top: 400, bottom: 520 }, area)).toBe(70);
  });

  it('never scrolls the top of the span above the area', () => {
    expect(scrollDeltaToShow({ top: 100, bottom: 700 }, area)).toBe(40);
  });

  it('scrolls up when the span starts above the area', () => {
    expect(scrollDeltaToShow({ top: 20, bottom: 80 }, area)).toBe(-40);
  });
});

describe('visibleArea', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('is the visual viewport minus the browser bar above the keyboard, below the header', () => {
    document.body.innerHTML = '<header id="app-header"></header>';
    vi.spyOn(document.getElementById('app-header'), 'getBoundingClientRect').mockReturnValue({ top: 0, bottom: 56 });
    const win = { visualViewport: { offsetTop: 0, height: 512, scale: 1 }, innerHeight: 844 };
    expect(visibleArea(win, document)).toEqual({ top: 56, bottom: 512 - KEYBOARD_BAR_PX });
  });

  it('follows a visual viewport panned down (iOS keyboard)', () => {
    const win = { visualViewport: { offsetTop: 300, height: 400, scale: 1 }, innerHeight: 844 };
    expect(visibleArea(win, document)).toEqual({ top: 300, bottom: 700 - KEYBOARD_BAR_PX });
  });

  it('uses the window height without a visualViewport', () => {
    expect(visibleArea({ innerHeight: 600 }, document)).toEqual({ top: 0, bottom: 600 - KEYBOARD_BAR_PX });
  });
});

describe('keepInView', () => {
  afterEach(() => vi.restoreAllMocks());

  it('scrolls the page so the first element top and the last element bottom are visible', () => {
    document.body.innerHTML = '<input id="f"><p id="n"></p>';
    const field = document.getElementById('f');
    const note = document.getElementById('n');
    vi.spyOn(field, 'getBoundingClientRect').mockReturnValue({ top: 440, bottom: 480 });
    vi.spyOn(note, 'getBoundingClientRect').mockReturnValue({ top: 482, bottom: 504 });
    const win = { visualViewport: { offsetTop: 0, height: 500, scale: 1 }, innerHeight: 844, scrollBy: vi.fn() };
    keepInView(field, note, win, document);
    expect(win.scrollBy).toHaveBeenCalledWith({ top: 504 - (500 - KEYBOARD_BAR_PX), behavior: 'instant' });
  });

  it('does not scroll when both are visible', () => {
    document.body.innerHTML = '<input id="f"><p id="n"></p>';
    const field = document.getElementById('f');
    const note = document.getElementById('n');
    vi.spyOn(field, 'getBoundingClientRect').mockReturnValue({ top: 100, bottom: 140 });
    vi.spyOn(note, 'getBoundingClientRect').mockReturnValue({ top: 142, bottom: 164 });
    const win = { visualViewport: { offsetTop: 0, height: 500, scale: 1 }, innerHeight: 844, scrollBy: vi.fn() };
    keepInView(field, note, win, document);
    expect(win.scrollBy).not.toHaveBeenCalled();
  });

  it('does nothing while the user pinch-zooms', () => {
    document.body.innerHTML = '<input id="f"><p id="n"></p>';
    const win = { visualViewport: { offsetTop: 0, height: 100, scale: 2 }, innerHeight: 844, scrollBy: vi.fn() };
    keepInView(document.getElementById('f'), document.getElementById('n'), win, document);
    expect(win.scrollBy).not.toHaveBeenCalled();
  });
});
