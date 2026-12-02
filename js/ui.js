// Small DOM helpers shared by the views: elements, views, toasts, dialogs.

/**
 * Creates a DOM element with the given tag, attributes, and children.
 *
 * @param {string} tag - HTML tag name (e.g., 'div', 'button').
 * @param {Record<string, string>} [attrs={}] - Attributes to set. 'className' sets the class and
 *   'textContent' sets the text; every other key is set with setAttribute.
 * @param {string|Array<Element|null|undefined>} [children=''] - String sets textContent; array appends child elements (null/undefined entries are skipped).
 * @returns {HTMLElement} The constructed element.
 * @example
 * createElement('button', { className: 'btn-primary', type: 'button' }, 'Save');
 */
export function createElement(tag, attrs = {}, children = '') {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'className') {
      el.className = value;
    } else if (key === 'textContent') {
      el.textContent = value;
    } else {
      el.setAttribute(key, value);
    }
  }
  if (typeof children === 'string') {
    el.textContent = children;
  } else if (Array.isArray(children)) {
    for (const child of children) {
      if (child != null) {
        el.appendChild(child);
      }
    }
  }
  return el;
}

/**
 * Removes all child nodes from a DOM element.
 *
 * @param {Element} el - The element to clear.
 * @returns {void}
 * @example
 * clearElement(document.getElementById('sample-list'));
 */
export function clearElement(el) {
  while (el.firstChild) {
    el.removeChild(el.firstChild);
  }
}

/**
 * Shows a named view by adding the 'active' class to it, and removes 'active'
 * from all other elements with the 'view' class.
 *
 * @param {string} viewName - The value of the target element's data-view attribute.
 * @returns {void}
 * @example
 * showView('project-dashboard');
 */
export function showView(viewName) {
  for (const view of document.querySelectorAll('.view')) {
    view.classList.remove('active');
  }
  const target = document.querySelector(`[data-view="${viewName}"]`);
  if (target) {
    target.classList.add('active');
  }
}

/**
 * Displays a temporary toast notification in #toast-container for 3 seconds.
 *
 * @param {string} message - The message text to display.
 * @param {'success'|'error'|'warning'} [type='success'] - Visual style of the toast.
 * @returns {void}
 * @example
 * showToast('Sample saved');
 * showToast('Project not found', 'error');
 */
export function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = createElement('div', { className: `toast ${type}` }, message);
  container.appendChild(toast);

  setTimeout(() => {
    if (toast.parentNode === container) {
      container.removeChild(toast);
    }
  }, 3000);
}

/**
 * Formats an ISO 8601 date string into a human-readable locale string.
 *
 * @param {string} isoString - An ISO 8601 date string. Without a UTC offset it is read as local time.
 * @returns {string} The date in US English in the device time zone (e.g.,
 *   "Mar 17, 2026, 2:30 PM"), or "Invalid date" when the input is not a parsable string.
 * @remarks Date and time are formatted apart and joined with ", ". A single
 * combined formatter joins them with " at " in Safari (Apple's locale data)
 * and with ", " in Chrome, so the same sample would read differently per phone.
 * @example
 * formatDate('2026-03-17T14:30'); // 'Mar 17, 2026, 2:30 PM'
 */
export function formatDate(isoString) {
  const date = typeof isoString === 'string' ? new Date(isoString) : null;
  if (!date || isNaN(date.getTime())) {
    return 'Invalid date';
  }
  const datePart = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  const timePart = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${datePart.format(date)}, ${timePart.format(date)}`;
}

/**
 * Triggers a haptic vibration pattern if the device supports it.
 *
 * @param {number} [ms=50] - Duration of vibration in milliseconds.
 * @returns {void}
 * @example
 * vibrate(50);
 */
export function vibrate(ms = 50) {
  if (navigator.vibrate) {
    navigator.vibrate(ms);
  }
}

/**
 * Prompts the user for confirmation using the browser's native confirm dialog.
 *
 * @param {string} message - The confirmation message to display.
 * @returns {Promise<boolean>} Resolves to true if the user confirms, false otherwise.
 * @remarks Returns a Promise so callers do not depend on the dialog being synchronous.
 * @example
 * if (await confirmDialog('Update the existing record?')) save();
 */
export function confirmDialog(message) {
  return Promise.resolve(window.confirm(message));
}

/**
 * Opens the system file picker and waits for the user's choice.
 *
 * @param {string} accept - Allowed file types, in the input `accept` format (e.g. '.json,application/json').
 * @param {{ capture?: 'environment'|'user' }} [options={}] - `capture` opens the rear
 *   or front camera instead of the file list, on devices that have one.
 * @returns {Promise<File|null>} The chosen file, or null when the picker is cancelled.
 * @remarks Call it directly from a tap handler, before any await: browsers
 * open the picker only during a user gesture. The hidden input is attached to
 * the page because some iOS versions ignore clicks on detached inputs.
 * Browsers that do not fire 'cancel' (Safari before 16.4) leave the promise
 * pending after a cancel.
 * @example
 * const file = await pickFile('.json');
 * if (file) console.log(await file.text());
 */
export function pickFile(accept, options = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    if (options.capture) input.setAttribute('capture', options.capture);
    input.hidden = true;

    /**
     * Removes the input and resolves with the chosen file or null.
     *
     * @param {File|null} file - Result to hand back.
     * @returns {void}
     */
    const finish = (file) => {
      input.remove();
      resolve(file);
    };

    input.addEventListener('change', () => finish(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => finish(null));
    document.body.appendChild(input);
    input.click();
  });
}
