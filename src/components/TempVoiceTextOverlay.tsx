import { useEffect, useState } from 'react';
import { VolumeX, Clock } from 'lucide-react';
import type { TextAnimationStyle } from '../lib/upgrade-config.ts';

interface TempVoiceTextOverlayProps {
  text: string;
  expiresAtMs: number | null;
  animationStyle: TextAnimationStyle;
  effectsEnabled: boolean;
  autoDeleteEnabled: boolean;
  onExpired: () => void;
}

export function TempVoiceTextOverlay({
  text,
  expiresAtMs,
  animationStyle,
  effectsEnabled,
  autoDeleteEnabled,
  onExpired,
}: TempVoiceTextOverlayProps) {
  const [visibleChars, setVisibleChars] = useState(0);
  const [remainingLabel, setRemainingLabel] = useState<string>('');

  // Smooth typewriter reveal for typewriter mode
  useEffect(() => {
    if (!text) {
      setVisibleChars(0);
      return;
    }
    if (animationStyle !== 'typewriter') {
      setVisibleChars(text.length);
      return;
    }
    setVisibleChars((prev) => Math.min(prev, text.length));
    const timer = window.setInterval(() => {
      setVisibleChars((prev) => {
        if (prev >= text.length) {
          window.clearInterval(timer);
          return prev;
        }
        return prev + Math.max(1, Math.min(3, Math.ceil((text.length - prev) / 14)));
      });
    }, 24);
    return () => window.clearInterval(timer);
  }, [text, animationStyle]);

  // Live auto-expiry countdown (volatile memory only)
  useEffect(() => {
    if (!autoDeleteEnabled || !expiresAtMs) {
      setRemainingLabel('');
      return;
    }
    const update = () => {
      const rem = expiresAtMs - Date.now();
      if (rem <= 0) {
        setRemainingLabel('');
        onExpired();
        return;
      }
      const mins = Math.floor(rem / 60_000);
      const secs = Math.floor((rem % 60_000) / 1000);
      setRemainingLabel(`${mins}:${String(secs).padStart(2, '0')}`);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [autoDeleteEnabled, expiresAtMs, onExpired]);

  if (!text.trim()) {
    return (
      <div className="mt-4 w-full max-w-[360px] glass-ruby rounded-2xl px-4 py-3 text-center border border-rose-400/30 animate-card-float-in">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-rose-200/85">
          <VolumeX className="h-3.5 w-3.5 text-rose-400" />
          Text Mode Active — Listening…
        </div>
      </div>
    );
  }

  const words = text.split(/\s+/).filter(Boolean);

  return (
    <div
      role="status"
      aria-live="polite"
      className={`mt-4 w-full max-w-[380px] glass-ruby rounded-[24px] px-4 py-3.5 border border-rose-400/35 animate-card-float-in ${
        effectsEnabled
          ? 'shadow-[0_14px_40px_-10px_rgba(244,63,94,0.45),inset_0_1px_0_rgba(255,215,225,0.22)]'
          : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-rose-500/20">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-rose-200/90">
          <VolumeX className="h-3 w-3 text-rose-400" />
          Text Mode · Temporary
        </span>
        {autoDeleteEnabled && remainingLabel && (
          <span className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-rose-200/65">
            <Clock className="h-2.5 w-2.5" />
            {remainingLabel}
          </span>
        )}
      </div>

      <div
        className={`max-h-[168px] overflow-y-auto pr-1 text-[14px] leading-relaxed font-medium text-rose-50 ${
          effectsEnabled ? '[text-shadow:0_0_16px_rgba(251,113,133,0.4)]' : ''
        }`}
      >
        {animationStyle === 'typewriter' ? (
          <span>
            {text.slice(0, visibleChars)}
            {visibleChars < text.length && (
              <span className="inline-block w-1.5 h-3.5 ml-0.5 bg-rose-400 align-middle animate-pulse rounded-xs" />
            )}
          </span>
        ) : animationStyle === 'glow_rise' ? (
          <p className="animate-temp-glow-rise">{text}</p>
        ) : (
          <p className="flex flex-wrap gap-x-1 gap-y-0.5">
            {words.map((word, idx) => (
              <span
                key={`${idx}-${word.slice(0, 4)}`}
                className="inline-block animate-temp-word-fade"
                style={{ animationDelay: `${Math.min(idx * 35, 900)}ms` }}
              >
                {word}
              </span>
            ))}
          </p>
        )}
      </div>
    </div>
  );
}
