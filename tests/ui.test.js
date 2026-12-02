import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createElement,
  clearElement,
  showView,
  showToast,
  formatDate,
  vibrate,
  confirmDialog,
  pickFile,
} from '../js/ui.js';

/**
 * Builds the page skeleton the helpers work on: three views and the toast container.
 *
 * @returns {void}
 */
function setupDOM() {
  document.body.innerHTML = `
    <div id="app">
      <div class="view" data-view="home"></div>
      <div class="view" data-view="project-form"></div>
      <div class="view" data-view="project-dashboard"></div>
    </div>
    <div id="toast-container"></div>
  `;
}

beforeEach(() => {
  setupDOM();
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('createElement', () => {
  it('creates an element with the given tag', () => {
    const el = createElement('div', {}, []);
    expect(el.tagName).toBe('DIV');
  });

  it('sets attributes on the element', () => {
    const el = createElement('input', { type: 'text', placeholder: 'Enter text' }, []);
    expect(el.getAttribute('type')).toBe('text');
    expect(el.getAttribute('placeholder')).toBe('Enter text');
  });

  it('sets class via className attribute', () => {
    const el = createElement('div', { className: 'card active' }, []);
    expect(el.className).toBe('card active');
  });

  it('sets textContent when children is a string', () => {
    const el = createElement('p', {}, 'Hello world');
    expect(el.textContent).toBe('Hello world');
  });

  it('appends child elements when children is an array', () => {
    const child1 = createElement('span', {}, 'A');
    const child2 = createElement('span', {}, 'B');
    const parent = createElement('div', {}, [child1, child2]);
    expect(parent.children.length).toBe(2);
    expect(parent.children[0].textContent).toBe('A');
  });

  it('ignores null/undefined children in array', () => {
    const child = createElement('span', {}, 'ok');
    const parent = createElement('div', {}, [null, child, undefined]);
    expect(parent.children.length).toBe(1);
  });
});

describe('clearElement', () => {
  it('removes all child nodes', () => {
    const el = document.createElement('div');
    el.innerHTML = '<span>a</span><span>b</span>';
    clearElement(el);
    expect(el.children.length).toBe(0);
  });
});

describe('showView', () => {
  it('adds active class to the target view', () => {
    showView('home');
    const homeEl = document.querySelector('[data-view="home"]');
    expect(homeEl.classList.contains('active')).toBe(true);
  });

  it('removes active class from all other views', () => {
    const formEl = document.querySelector('[data-view="project-form"]');
    formEl.classList.add('active');
    showView('home');
    expect(formEl.classList.contains('active')).toBe(false);
  });

  it('only one view is active at a time', () => {
    showView('project-dashboard');
    const activeViews = document.querySelectorAll('.view.active');
    expect(activeViews.length).toBe(1);
    expect(activeViews[0].getAttribute('data-view')).toBe('project-dashboard');
  });
});

describe('showToast', () => {
  it('creates a toast element in #toast-container', () => {
    vi.useFakeTimers();
    showToast('Test message');
    const container = document.getElementById('toast-container');
    expect(container.children.length).toBe(1);
    expect(container.children[0].textContent).toBe('Test message');
    vi.runAllTimers();
  });

  it('applies the correct class for success type', () => {
    vi.useFakeTimers();
    showToast('Success!', 'success');
    const toast = document.getElementById('toast-container').children[0];
    expect(toast.classList.contains('toast')).toBe(true);
    expect(toast.classList.contains('success')).toBe(true);
    vi.runAllTimers();
  });

  it('applies the correct class for error type', () => {
    vi.useFakeTimers();
    showToast('Error!', 'error');
    const toast = document.getElementById('toast-container').children[0];
    expect(toast.classList.contains('error')).toBe(true);
    vi.runAllTimers();
  });

  it('removes the toast after 3 seconds', () => {
    vi.useFakeTimers();
    showToast('Bye soon');
    const container = document.getElementById('toast-container');
    expect(container.children.length).toBe(1);
    vi.advanceTimersByTime(3100);
    expect(container.children.length).toBe(0);
    vi.useRealTimers();
  });
});

describe('formatDate', () => {
  it('formats a local date-time as month, day, year, and 12-hour time', () => {
    expect(formatDate('2026-03-17T14:30')).toBe('Mar 17, 2026, 2:30 PM');
  });

  it('formats midnight on New Year without shifting the day', () => {
    expect(formatDate('2026-01-01T00:00')).toBe('Jan 1, 2026, 12:00 AM');
  });

  it('converts a UTC timestamp to the device time zone', () => {
    const local = new Date('2026-03-17T14:30:00.000Z');
    const expected = new Intl.DateTimeFormat('en-US', {
      year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    }).format(local);
    expect(formatDate('2026-03-17T14:30:00.000Z')).toBe(expected);
  });

  it('joins date and time with a comma on an engine whose combined format says "at" (Safari)', () => {
    const RealDateTimeFormat = Intl.DateTimeFormat;
    const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
      /**
       * Stands in for Apple's ICU data, which joins a combined date and time with " at ".
       *
       * @param {string} locale - BCP 47 locale tag.
       * @param {Intl.DateTimeFormatOptions} [options={}] - Formatter options.
       * @returns {{ format: (date: Date) => string }} A formatter.
       */
      function appleDateTimeFormat(locale, options = {}) {
        if (!(options.year && options.hour)) return new RealDateTimeFormat(locale, options);
        const datePart = new RealDateTimeFormat(locale, { year: options.year, month: options.month, day: options.day });
        const timePart = new RealDateTimeFormat(locale, { hour: options.hour, minute: options.minute });
        return { format: (date) => `${datePart.format(date)} at ${timePart.format(date)}` };
      },
    );
    try {
      expect(formatDate('2026-05-01T14:02')).toBe('May 1, 2026, 2:02 PM');
    } finally {
      spy.mockRestore();
    }
  });

  it.each(['not-a-date', '', undefined, null])('returns "Invalid date" for %s', (input) => {
    expect(formatDate(input)).toBe('Invalid date');
  });
});

describe('vibrate', () => {
  it('calls navigator.vibrate when available', () => {
    const mockVibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', {
      value: mockVibrate,
      configurable: true,
    });
    vibrate(100);
    expect(mockVibrate).toHaveBeenCalledWith(100);
  });

  it('does not throw when navigator.vibrate is unavailable', () => {
    Object.defineProperty(navigator, 'vibrate', {
      value: undefined,
      configurable: true,
    });
    expect(() => vibrate(50)).not.toThrow();
  });
});

describe('confirmDialog', () => {
  it('resolves true when window.confirm returns true', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const result = await confirmDialog('Are you sure?');
    expect(result).toBe(true);
  });

  it('resolves false when window.confirm returns false', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const result = await confirmDialog('Are you sure?');
    expect(result).toBe(false);
  });
});

describe('pickFile', () => {
  /**
   * Captures the file input that pickFile clicks.
   *
   * @returns {{ input: () => HTMLInputElement }} Accessor for the clicked input.
   */
  function captureInput() {
    let clicked = null;
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function click() {
      clicked = this;
    });
    return { input: () => clicked };
  }

  afterEach(() => vi.restoreAllMocks());

  it('opens a file input limited to the given types', () => {
    const cap = captureInput();
    pickFile('.json,application/json');
    expect(cap.input().type).toBe('file');
    expect(cap.input().accept).toBe('.json,application/json');
  });

  it('resolves with the chosen file', async () => {
    const cap = captureInput();
    const promise = pickFile('.json');
    const file = new File(['{}'], 't.json');
    Object.defineProperty(cap.input(), 'files', { value: [file] });
    cap.input().dispatchEvent(new Event('change'));
    await expect(promise).resolves.toBe(file);
  });

  it('asks for the camera when a capture mode is given', () => {
    const cap = captureInput();
    pickFile('image/*', { capture: 'environment' });
    expect(cap.input().getAttribute('capture')).toBe('environment');
  });

  it('does not ask for the camera by default', () => {
    const cap = captureInput();
    pickFile('.json');
    expect(cap.input().hasAttribute('capture')).toBe(false);
  });

  it('attaches the input to the page while the picker is open and removes it afterwards', async () => {
    const cap = captureInput();
    const promise = pickFile('.json');
    expect(document.body.contains(cap.input())).toBe(true);
    cap.input().dispatchEvent(new Event('cancel'));
    await promise;
    expect(document.body.contains(cap.input())).toBe(false);
  });

  it('resolves with null when the change event carries no file', async () => {
    const cap = captureInput();
    const promise = pickFile('.json');
    cap.input().dispatchEvent(new Event('change'));
    await expect(promise).resolves.toBeNull();
  });

  it('resolves with null when the picker is cancelled', async () => {
    const cap = captureInput();
    const promise = pickFile('.json');
    cap.input().dispatchEvent(new Event('cancel'));
    await expect(promise).resolves.toBeNull();
  });
});
