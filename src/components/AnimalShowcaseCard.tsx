import { useEffect, useState } from 'react';
import { Volume2, X } from 'lucide-react';
import type { AnimalShowcasePayload } from '../types.ts';
import { getAnimalVisualTheme, getLocalAnimalImage } from '../lib/animal-sounds.ts';

interface AnimalShowcaseCardProps {
  animal: AnimalShowcasePayload;
  phase: 'enter' | 'exit';
  soundLevel: number;
  isSoundPlaying: boolean;
  remainingMs: number;
  totalDurationMs: number;
  onReplay: () => void;
  onClose: () => void;
}

const WAVE_BARS = [0.42, 0.78, 1, 0.64, 0.9, 0.56, 0.84, 0.48, 0.72, 0.4];

export function AnimalShowcaseCard({
  animal,
  phase,
  soundLevel,
  isSoundPlaying,
  remainingMs,
  totalDurationMs,
  onReplay,
  onClose,
}: AnimalShowcaseCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const theme = getAnimalVisualTheme(animal.animalKey);
  const resolvedImage = getLocalAnimalImage(animal.animalKey) || animal.imageUrl;

  useEffect(() => {
    setImgFailed(false);
  }, [animal.id]);

  const progressPct = Math.max(0, Math.min(100, (remainingMs / Math.max(1, totalDurationMs)) * 100));
  const energy = isSoundPlaying ? Math.max(0.28, soundLevel) : 0;

  return (
    <article
      aria-label={`${animal.displayName} ${animal.soundLabel}`}
      className={`relative z-10 w-full rounded-[28px] overflow-hidden pt-14 border transition-all duration-500 ${
        phase === 'enter' ? 'animate-card-float-in' : 'animate-card-float-out'
      }`}
      style={{
        background: theme.cardBg,
        borderColor: theme.borderColor,
        boxShadow: `0 26px 68px -14px rgba(0, 0, 0, 0.9), 0 0 ${32 + energy * 52}px -8px ${theme.glow}`,
      }}
    >
      {/* Close */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close animal display"
        className="absolute top-3.5 right-3.5 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 border border-white/15 text-white/85 hover:text-white cursor-pointer transition-colors"
      >
        <X className="h-4 w-4" />
      </button>

      {/* High-quality Animal Portrait with audio-synchronized scale & glow */}
      <div
        className="relative mx-4 rounded-2xl overflow-hidden aspect-[16/10] bg-black/60 border"
        style={{
          borderColor: theme.borderColor,
          boxShadow: isSoundPlaying ? `0 0 ${26 + energy * 38}px -6px ${theme.glow}` : 'none',
        }}
      >
        {resolvedImage && !imgFailed ? (
          <img
            src={resolvedImage}
            alt={animal.displayName}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-150"
            style={{
              transform: `scale(${1 + energy * 0.08})`,
            }}
          />
        ) : (
          <div
            className="h-full w-full flex flex-col items-center justify-center p-4 text-center"
            style={{
              background: `radial-gradient(circle at 50% 40%, ${theme.accent}44 0%, #09090b 80%)`,
            }}
          >
            <Volume2 className="h-12 w-12 mb-2" style={{ color: theme.accent }} />
            <span className="font-display text-3xl font-semibold text-white">
              {animal.displayName}
            </span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
        <div className="absolute bottom-3 left-3.5 right-3.5 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium truncate" style={{ color: theme.textMuted }}>
              {animal.malayalamName} · {animal.soundLabel}
            </p>
            <h2 className="font-display text-2xl font-semibold text-white leading-tight">
              {animal.displayName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onReplay}
            aria-label={`Replay ${animal.displayName} sound`}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold text-black cursor-pointer transition-transform active:scale-95 shrink-0"
            style={{
              background: theme.accent,
              boxShadow: `0 6px 20px -4px ${theme.glow}`,
            }}
          >
            <Volume2 className="h-3.5 w-3.5" />
            <span>Replay</span>
          </button>
        </div>
      </div>

      {/* Synchronized Animal Soundwave + Tagline */}
      <div className="px-5 pt-3.5 pb-4 space-y-2.5">
        <div className="flex items-center justify-center gap-1.5 h-8" aria-hidden="true">
          {WAVE_BARS.map((factor, idx) => {
            const scale = isSoundPlaying
              ? Math.max(0.22, Math.min(1, factor * (0.3 + energy * 1.15)))
              : 0.16;
            return (
              <span
                key={idx}
                className="w-[4px] h-7 rounded-full transition-transform duration-100"
                style={{
                  background: theme.eqGradient,
                  transform: `scaleY(${scale})`,
                  boxShadow: isSoundPlaying ? `0 0 12px ${theme.glow}` : 'none',
                }}
              />
            );
          })}
        </div>

        <p className="text-center text-xs leading-relaxed text-white/85">{animal.tagline}</p>

        {/* Subtle 10-second inactivity fade-out countdown hairline */}
        <div className="h-[2px] w-full rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full transition-[width] duration-200 ease-linear"
            style={{
              width: `${progressPct}%`,
              background: theme.accent,
            }}
          />
        </div>
      </div>
    </article>
  );
}
