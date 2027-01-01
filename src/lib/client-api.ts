import { auth } from './firebase.ts';

const GUEST_KEY = 'farzana_guest_session_id';
const DEVICE_KEY = 'farzana_device_session_key';

export function getOrCreateGuestSessionId(): string {
  try {
    const existing = localStorage.getItem(GUEST_KEY);
    if (existing && existing.length >= 6) return existing;
    const generated = `gst_${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`;
    localStorage.setItem(GUEST_KEY, generated);
    return generated;
  } catch {
    return 'guest_fallback';
  }
}

export function getOrCreateDeviceSessionKey(): string {
  try {
    const existing = localStorage.getItem(DEVICE_KEY);
    if (existing && existing.length >= 6) return existing;
    const generated = `dev_${Math.random().toString(36).slice(2, 14)}${Date.now().toString(36)}`;
    localStorage.setItem(DEVICE_KEY, generated);
    return generated;
  } catch {
    return 'dev_fallback';
  }
}

/**
 * Calls API with optional Firebase Bearer token + Guest Session + Device Session Key.
 */
export async function userApiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const headers = new Headers(init.headers);
  headers.set('X-Guest-Session-Id', getOrCreateGuestSessionId());
  headers.set('X-Device-Session-Key', getOrCreateDeviceSessionKey());
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const user = auth.currentUser;
  if (user) {
    try {
      const token = await user.getIdToken();
      headers.set('Authorization', `Bearer ${token}`);
    } catch {
      // continue as guest if token refresh fails
    }
  }
  return fetch(input, { ...init, headers });
}

/**
 * Subtle Web Audio notification chime (no external audio files needed).
 */
export function playNotificationChime(options: {
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  dndMode: boolean;
}): void {
  if (options.dndMode) return;
  if (options.vibrationEnabled && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(40);
    } catch {
      // ignore unsupported vibration
    }
  }
  if (!options.soundEnabled) return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
    window.setTimeout(() => {
      void ctx.close();
    }, 350);
  } catch {
    // ignore autoplay restriction
  }
}
