import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  startGpsWatch, stopGpsWatch, restartGpsWatch, getGpsStatus, getCurrentPosition, onGpsChange,
  GPS_LOCK_THRESHOLD_M, GPS_STALE_MS,
} from '../js/gps.js';

/**
 * Mocks navigator.geolocation with a controllable watchPosition.
 *
 * @param {{ unavailable?: boolean }} [options={}] - unavailable: true removes navigator.geolocation.
 * @returns {{ mock: { watchPosition: import('vitest').Mock, clearWatch: import('vitest').Mock },
 *   watchCallbacks: { success: Function|null, error: Function|null } }} The fake API and the
 *   callbacks the module registered with it.
 */
function mockGeolocation(options = {}) {
  const watchCallbacks = { success: null, error: null };
  const mock = {
    watchPosition: vi.fn((success, error) => {
      watchCallbacks.success = success;
      watchCallbacks.error = error;
      return 42;
    }),
    clearWatch: vi.fn(),
  };
  Object.defineProperty(global.navigator, 'geolocation', {
    value: options.unavailable ? undefined : mock,
    configurable: true,
    writable: true,
  });
  return { mock, watchCallbacks };
}

let originalGeolocation;

beforeEach(() => {
  originalGeolocation = global.navigator.geolocation;
  stopGpsWatch();
});

afterEach(() => {
  stopGpsWatch();
  Object.defineProperty(global.navigator, 'geolocation', {
    value: originalGeolocation,
    configurable: true,
    writable: true,
  });
  vi.restoreAllMocks();
});

describe('startGpsWatch', () => {
  it('calls watchPosition with enableHighAccuracy', () => {
    const { mock } = mockGeolocation();
    startGpsWatch();
    expect(mock.watchPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ enableHighAccuracy: true })
    );
  });

  it('requests a fresh fix by disallowing cached positions (maximumAge 0)', () => {
    const { mock } = mockGeolocation();
    startGpsWatch();
    expect(mock.watchPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ maximumAge: 0 })
    );
  });

  it('does not start a second watch if already running', () => {
    const { mock } = mockGeolocation();
    startGpsWatch();
    startGpsWatch();
    expect(mock.watchPosition).toHaveBeenCalledTimes(1);
  });
});

describe('getGpsStatus', () => {
  it('returns waiting state before any position update', () => {
    mockGeolocation();
    startGpsWatch();
    const status = getGpsStatus();
    expect(status.state).toBe('waiting');
    expect(status.latitude).toBeNull();
  });

  it('returns locking state when accuracy is just above the 15 m threshold', () => {
    expect(GPS_LOCK_THRESHOLD_M).toBe(15);
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    watchCallbacks.success({ coords: { latitude: 47.6, longitude: -122.3, accuracy: 15.5 } });
    expect(getGpsStatus().state).toBe('locking');
  });

  it('returns locked state when accuracy is exactly 15 m', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    watchCallbacks.success({ coords: { latitude: 47.6, longitude: -122.3, accuracy: 15 } });
    expect(getGpsStatus().state).toBe('locked');
  });

  it('returns locking state when accuracy > 15', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    watchCallbacks.success({ coords: { latitude: 47.6, longitude: -122.3, accuracy: 85 } });
    const status = getGpsStatus();
    expect(status.state).toBe('locking');
    expect(status.accuracy).toBe(85);
  });

  it('returns locked state when accuracy <= 15', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    watchCallbacks.success({ coords: { latitude: 47.6, longitude: -122.3, accuracy: 12 } });
    const status = getGpsStatus();
    expect(status.state).toBe('locked');
    expect(status.latitude).toBe(47.6);
  });

  it('returns error state on geolocation error', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    watchCallbacks.error({ code: 1, message: 'Permission denied' });
    const status = getGpsStatus();
    expect(status.state).toBe('error');
  });

  it('returns error state when geolocation is unavailable', () => {
    mockGeolocation({ unavailable: true });
    startGpsWatch();
    expect(getGpsStatus().state).toBe('error');
  });
});

describe('getCurrentPosition', () => {
  it('returns null before any position update', () => {
    mockGeolocation();
    startGpsWatch();
    const pos = getCurrentPosition();
    expect(pos).toBeNull();
  });

  it('returns cached position after a watch update', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    watchCallbacks.success({ coords: { latitude: 47.6, longitude: -122.3, accuracy: 8 } });
    const pos = getCurrentPosition();
    expect(pos).toEqual({ latitude: 47.6, longitude: -122.3, accuracy: 8 });
  });
});

describe('a GPS error', () => {
  it('discards the fix, so a sample is never saved with coordinates from before the error', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    watchCallbacks.success({ coords: { latitude: 47.6, longitude: -122.3, accuracy: 8 } });
    watchCallbacks.error({ code: 2, message: 'Position unavailable' });
    expect(getCurrentPosition()).toBeNull();
    expect(getGpsStatus()).toEqual({ latitude: null, longitude: null, accuracy: null, state: 'error', stale: false });
  });

  it('is replaced by the next fix from the same watch', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    watchCallbacks.error({ code: 2, message: 'Position unavailable' });
    watchCallbacks.success({ coords: { latitude: 47.6, longitude: -122.3, accuracy: 8 } });
    expect(getGpsStatus().state).toBe('locked');
  });
});

describe('onGpsChange', () => {
  it('keeps notifying the other listeners when one of them throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    const healthy = vi.fn();
    onGpsChange(() => { throw new Error('listener bug'); });
    onGpsChange(healthy);

    watchCallbacks.success({ coords: { latitude: 1, longitude: 2, accuracy: 5 } });

    expect(healthy).toHaveBeenCalledWith({ latitude: 1, longitude: 2, accuracy: 5, state: 'locked', stale: false });
  });

  it('gives each listener its own copy of the status', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    onGpsChange((status) => { status.latitude = 999; });

    watchCallbacks.success({ coords: { latitude: 1, longitude: 2, accuracy: 5 } });

    expect(getGpsStatus().latitude).toBe(1);
  });

  it('calls listener on each position update', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    const listener = vi.fn();
    onGpsChange(listener);

    watchCallbacks.success({ coords: { latitude: 1, longitude: 2, accuracy: 100 } });
    watchCallbacks.success({ coords: { latitude: 3, longitude: 4, accuracy: 10 } });

    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'locked' }));
  });

  it('returns an unsubscribe function', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    const listener = vi.fn();
    const unsub = onGpsChange(listener);

    watchCallbacks.success({ coords: { latitude: 1, longitude: 2, accuracy: 100 } });
    unsub();
    watchCallbacks.success({ coords: { latitude: 3, longitude: 4, accuracy: 10 } });

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('calls listener on error', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    const listener = vi.fn();
    onGpsChange(listener);

    watchCallbacks.error({ code: 1, message: 'denied' });
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ state: 'error' }));
  });
});

describe('stopGpsWatch', () => {
  it('calls clearWatch and resets state', () => {
    const { mock } = mockGeolocation();
    startGpsWatch();
    stopGpsWatch();
    expect(mock.clearWatch).toHaveBeenCalledWith(42);
    expect(getGpsStatus().state).toBe('waiting');
  });
});

describe('a browser without geolocation', () => {
  it('reports the error to listeners and survives stop and restart', () => {
    mockGeolocation({ unavailable: true });
    const listener = vi.fn();
    onGpsChange(listener);

    startGpsWatch();
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'error' }));
    expect(() => restartGpsWatch()).not.toThrow();
    expect(() => stopGpsWatch()).not.toThrow();
  });
});

describe('restartGpsWatch', () => {
  it('clears the old watch, discards the old fix, and starts a new watch', () => {
    const { mock, watchCallbacks } = mockGeolocation();
    startGpsWatch();
    watchCallbacks.success({ coords: { latitude: 47.6, longitude: -122.3, accuracy: 8 } });

    restartGpsWatch();

    expect(mock.clearWatch).toHaveBeenCalledWith(42);
    expect(mock.watchPosition).toHaveBeenCalledTimes(2);
    expect(getGpsStatus().state).toBe('waiting');
    expect(getCurrentPosition()).toBeNull();
  });

  it('keeps existing listeners and notifies them of the reset', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    const listener = vi.fn();
    onGpsChange(listener);

    restartGpsWatch();
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'waiting' }));

    watchCallbacks.success({ coords: { latitude: 1, longitude: 2, accuracy: 5 } });
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'locked', latitude: 1 }));
  });
});

describe('a fix that stops updating (stale)', () => {
  const FIX = { coords: { latitude: 44.5, longitude: -76.3, accuracy: 5 } };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits at most 30 s without an update', () => {
    expect(GPS_STALE_MS).toBeGreaterThan(0);
    expect(GPS_STALE_MS).toBeLessThanOrEqual(30_000);
  });

  it('is not stale just before GPS_STALE_MS', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    watchCallbacks.success(FIX);
    vi.advanceTimersByTime(GPS_STALE_MS - 1);
    expect(getGpsStatus()).toMatchObject({ state: 'locked', stale: false });
  });

  it('stops counting as locked after GPS_STALE_MS without an update, and keeps the coordinates', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    watchCallbacks.success(FIX);
    vi.advanceTimersByTime(GPS_STALE_MS);
    expect(getGpsStatus()).toEqual({ latitude: 44.5, longitude: -76.3, accuracy: 5, state: 'locking', stale: true });
  });

  it('tells the listeners when the fix goes stale', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    const listener = vi.fn();
    onGpsChange(listener);
    watchCallbacks.success(FIX);
    vi.advanceTimersByTime(GPS_STALE_MS);
    expect(listener).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'locking', stale: true, accuracy: 5 }));
  });

  it('a new fix ends the stale state and restarts the count', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    watchCallbacks.success(FIX);
    vi.advanceTimersByTime(GPS_STALE_MS);
    watchCallbacks.success(FIX);
    expect(getGpsStatus()).toMatchObject({ state: 'locked', stale: false });
    vi.advanceTimersByTime(GPS_STALE_MS - 1);
    expect(getGpsStatus().stale).toBe(false);
  });

  it('a steady stream of fixes never goes stale', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    for (let i = 0; i < 10; i += 1) {
      watchCallbacks.success(FIX);
      vi.advanceTimersByTime(GPS_STALE_MS / 2);
    }
    expect(getGpsStatus().stale).toBe(false);
  });

  it('an error, a retake, or a stop cancels the count', () => {
    const { watchCallbacks } = mockGeolocation();
    startGpsWatch();
    const listener = vi.fn();
    onGpsChange(listener);

    watchCallbacks.success(FIX);
    watchCallbacks.error({ code: 2, message: 'Position unavailable' });
    vi.advanceTimersByTime(GPS_STALE_MS);
    expect(getGpsStatus()).toMatchObject({ state: 'error', stale: false });

    watchCallbacks.success(FIX);
    restartGpsWatch();
    vi.advanceTimersByTime(GPS_STALE_MS);
    expect(getGpsStatus()).toMatchObject({ state: 'waiting', stale: false });

    const calls = listener.mock.calls.length;
    stopGpsWatch();
    vi.advanceTimersByTime(GPS_STALE_MS);
    expect(listener).toHaveBeenCalledTimes(calls);
  });
});
