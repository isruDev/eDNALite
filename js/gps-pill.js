// GPS status pill in the app header: accuracy while locking, a short
// confirmation once locked, and a warning when there is no GPS.
import { onGpsChange, GPS_COARSE_THRESHOLD_M } from './gps.js';

/** How long the pill stays visible after the fix locks, in milliseconds. */
const LOCKED_VISIBLE_MS = 3000;

/** @type {HTMLElement|null} */
let pillEl = null;

/** @type {ReturnType<typeof setTimeout>|null} */
let fadeTimeout = null;

/**
 * Adds the GPS status pill to the app header and keeps it in step with the
 * GPS status. A second call does nothing.
 *
 * @returns {void}
 * @example
 * initGpsPill();
 */
export function initGpsPill() {
  if (document.getElementById('gps-pill')) return;

  pillEl = document.createElement('div');
  pillEl.id = 'gps-pill';
  pillEl.className = 'gps-pill gps-pill-hidden';
  pillEl.innerHTML = '<span class="gps-dot"></span><span class="gps-text-prefix"></span><span class="gps-text-value"></span>';

  const header = document.getElementById('app-header');
  header.appendChild(pillEl);

  onGpsChange(updatePill);
}

/**
 * Updates the GPS pill DOM to reflect the current GPS status.
 *
 * @param {import('./gps.js').GpsStatus} status - Current GPS status.
 * @returns {void}
 */
function updatePill(status) {
  if (!pillEl) return;

  if (fadeTimeout) {
    clearTimeout(fadeTimeout);
    fadeTimeout = null;
  }

  pillEl.className = 'gps-pill';
  const prefixEl = pillEl.querySelector('.gps-text-prefix');
  const valueEl = pillEl.querySelector('.gps-text-value');

  switch (status.state) {
    case 'waiting':
      pillEl.classList.add('gps-pill-hidden');
      break;
    case 'locking':
      pillEl.classList.add('gps-locking');
      prefixEl.textContent = 'GPS ';
      if (status.stale) valueEl.textContent = `${Math.round(status.accuracy)}m old`;
      else if (status.accuracy > GPS_COARSE_THRESHOLD_M) valueEl.textContent = `${Math.round(status.accuracy)}m - check Precise Location`;
      else valueEl.textContent = `${Math.round(status.accuracy)}m`;
      break;
    case 'locked':
      pillEl.classList.add('gps-locked');
      prefixEl.textContent = 'GPS ';
      valueEl.textContent = `${Math.round(status.accuracy)}m`;
      fadeTimeout = setTimeout(() => {
        pillEl.classList.add('gps-pill-hidden');
      }, LOCKED_VISIBLE_MS);
      break;
    case 'error':
      pillEl.classList.add('gps-error');
      prefixEl.textContent = '';
      valueEl.textContent = 'No GPS';
      break;
  }

  // Narrow headers truncate the pill text; the title keeps the full message reachable.
  const fullText = `${prefixEl.textContent}${valueEl.textContent}`;
  if (status.state === 'waiting' || !fullText) pillEl.removeAttribute('title');
  else if (status.stale) pillEl.title = `${fullText} - no new position, wait or Retake GPS`;
  else pillEl.title = fullText;
}
