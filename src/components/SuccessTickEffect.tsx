interface SuccessTickEffectProps {
  variant?: 'step' | 'unlock';
  label?: string;
  size?: number;
}

/**
 * GPU-accelerated animated SVG checkmark burst with expanding shockwave rings
 * and stroke-drawn circle + tick path. Used for each completed scan step and
 * when unlocking the app via Face Lock or Pattern Lock.
 */
export function SuccessTickEffect({
  variant = 'unlock',
  label,
  size,
}: SuccessTickEffectProps) {
  const px = size ?? (variant === 'unlock' ? 116 : 86);
  const isUnlock = variant === 'unlock';

  return (
    <div className="pointer-events-none flex flex-col items-center justify-center gap-3 select-none">
      <div
        className="relative flex items-center justify-center"
        style={{ width: px, height: px }}
      >
        {/* Ambient glowing emerald halo */}
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-full bio-tick-halo"
          style={{
            background:
              'radial-gradient(circle, rgba(16,185,129,0.52) 0%, rgba(52,211,153,0.18) 52%, transparent 74%)',
          }}
        />

        {/* Expanding ripple shockwave rings */}
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full border-2 border-emerald-400/80 bio-tick-ring-burst"
        />
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full border border-sky-300/70 bio-tick-ring-burst bio-tick-ring-burst-delay"
        />

        {/* Main animated SVG circle + crisp stroke-drawn checkmark */}
        <svg
          viewBox="0 0 100 100"
          className="relative z-10 h-full w-full overflow-visible drop-shadow-[0_0_22px_rgba(16,185,129,0.85)]"
        >
          <defs>
            <linearGradient id="bioTickGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="55%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
          </defs>

          {/* Soft filled disc */}
          <circle
            cx="50"
            cy="50"
            r="38"
            fill="rgba(6, 78, 59, 0.72)"
            className="bio-tick-disc"
          />

          {/* Animated stroke ring */}
          <circle
            cx="50"
            cy="50"
            r="40"
            fill="none"
            stroke="url(#bioTickGrad)"
            strokeWidth={isUnlock ? 4.5 : 4}
            strokeLinecap="round"
            className="bio-tick-circle"
          />

          {/* Animated crisp checkmark path */}
          <path
            d="M31 51.5 L44.5 65 L70 36.5"
            fill="none"
            stroke="#ecfdf5"
            strokeWidth={isUnlock ? 6.5 : 6}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="bio-tick-check"
          />
        </svg>

        {/* Sparkle accent dots radiating outward */}
        {isUnlock &&
          [0, 60, 120, 180, 240, 300].map((deg) => (
            <span
              key={deg}
              aria-hidden="true"
              className="bio-tick-spark absolute h-1.5 w-1.5 rounded-full bg-emerald-200 shadow-[0_0_8px_#6ee7b7]"
              style={{ transform: `rotate(${deg}deg) translateY(-${px * 0.56}px)` }}
            />
          ))}
      </div>

      {label && (
        <span className="bio-prompt-swap text-xs font-bold uppercase tracking-[0.18em] text-emerald-200 drop-shadow-[0_0_12px_rgba(16,185,129,0.75)]">
          {label}
        </span>
      )}
    </div>
  );
}
