import type { IndianFestival } from '../lib/indian-festivals.ts';

interface FestivalGraphicsProps {
  festival: IndianFestival | null;
  slot: 'header' | 'avatar-side' | 'bottom';
}

function MotifGlyph({ motif, side }: { motif: IndianFestival['motif']; side: 'left' | 'right' }) {
  if (motif === 'islamic') {
    return (
      <svg viewBox="0 0 36 36" className="h-7 w-7" fill="none" aria-hidden="true">
        <path
          d="M21 5.5A12.5 12.5 0 1 0 30.5 24 10 10 0 0 1 21 5.5Z"
          fill="#34d399"
          fillOpacity="0.9"
        />
        <circle cx={side === 'left' ? 25 : 24} cy={12} r={2.2} fill="#a7f3d0" />
        <circle cx={side === 'left' ? 28.5 : 19} cy={18} r={1.2} fill="#d1fae5" />
      </svg>
    );
  }
  if (motif === 'tricolor') {
    return (
      <svg viewBox="0 0 36 36" className="h-7 w-7" fill="none" aria-hidden="true">
        <rect x="4" y="8" width="28" height="6.5" rx="3" fill="#f97316" fillOpacity="0.92" />
        <rect x="4" y="14.75" width="28" height="6.5" rx="3" fill="#ffffff" fillOpacity="0.92" />
        <rect x="4" y="21.5" width="28" height="6.5" rx="3" fill="#16a34a" fillOpacity="0.92" />
        <circle cx="18" cy="18" r="2.7" stroke="#1d4ed8" strokeWidth="1.2" />
      </svg>
    );
  }
  if (motif === 'christmas') {
    return (
      <svg viewBox="0 0 36 36" className="h-7 w-7" fill="none" aria-hidden="true">
        <path
          d="M18 4l2.4 5.5L26 10l-4.2 3.8 1.2 5.7L18 16.6l-5 2.9 1.2-5.7L10 10l5.6-.5L18 4Z"
          fill={side === 'left' ? '#34d399' : '#fb7185'}
          fillOpacity="0.95"
        />
        <circle cx="18" cy="27" r="4" fill={side === 'left' ? '#ef4444' : '#10b981'} />
        <path d="M18 20v3" stroke="#e2e8f0" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (motif === 'kerala' || motif === 'onam') {
    return (
      <svg viewBox="0 0 36 36" className="h-7 w-7" fill="none" aria-hidden="true">
        <circle cx="18" cy="18" r="10" stroke="#34d399" strokeWidth="1.6" strokeDasharray="3 3" />
        <circle cx="18" cy="18" r="5" fill={motif === 'onam' ? '#f472b6' : '#10b981'} fillOpacity="0.9" />
        <circle cx="18" cy="9" r="2.2" fill="#a7f3d0" />
        <circle cx="27" cy="18" r="2.2" fill="#fda4af" />
        <circle cx="18" cy="27" r="2.2" fill="#a7f3d0" />
        <circle cx="9" cy="18" r="2.2" fill="#fda4af" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" className="h-7 w-7" fill="none" aria-hidden="true">
      <path
        d="M18 5l2.5 8.5L29 16l-8.5 2.5L18 27l-2.5-8.5L7 16l8.5-2.5L18 5Z"
        fill={side === 'left' ? '#f43f5e' : '#34d399'}
        fillOpacity="0.92"
      />
      <circle cx="27" cy="9" r="1.8" fill="#fbcfe8" />
    </svg>
  );
}

/**
 * Renders animated Indian special-day graphics ONLY when `festival` is active for today (IST).
 * Automatically returns null strictly after 11:59 PM IST if the next day has no festival.
 */
export function FestivalGraphics({ festival, slot }: FestivalGraphicsProps) {
  if (!festival) return null;

  if (slot === 'header') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden z-0"
        style={{ background: festival.headerGradient }}
      >
        {/* Animated shimmer sweep across header */}
        <div
          className="festival-header-shimmer absolute inset-y-0 left-0 w-1/2"
          style={{
            background: `linear-gradient(90deg, transparent, ${festival.glowColor}, transparent)`,
          }}
        />
        {/* Subtle centered festival badge inside header */}
        <div className="absolute inset-0 flex items-center justify-center px-16">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-black/35 border border-white/15 px-3 py-1 backdrop-blur-md">
            <span className="text-xs festival-bob">{festival.symbols[0]}</span>
            <span className="text-[11px] font-medium tracking-wide text-white/95 truncate max-w-[165px]">
              {festival.malayalamName}
            </span>
            <span className="text-xs festival-bob-delayed">{festival.symbols[2] || festival.symbols[1]}</span>
          </div>
        </div>
        {/* Bottom hairline glowing border */}
        <div
          className="absolute inset-x-0 bottom-0 h-[1.5px]"
          style={{
            background: `linear-gradient(90deg, transparent, ${festival.accentPrimary}, ${festival.accentSecondary}, transparent)`,
          }}
        />
      </div>
    );
  }

  if (slot === 'avatar-side') {
    return (
      <>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1 sm:left-3 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-2"
        >
          <div
            className="festival-avatar-float flex h-11 w-11 items-center justify-center rounded-full border border-white/25 backdrop-blur-md"
            style={{
              background: 'rgba(10, 4, 8, 0.58)',
              boxShadow: `0 0 22px ${festival.glowColor}`,
            }}
          >
            <MotifGlyph motif={festival.motif} side="left" />
          </div>
          <span
            className="h-1.5 w-1.5 rounded-full festival-twinkle"
            style={{ background: festival.accentPrimary }}
          />
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-1 sm:right-3 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-2"
        >
          <span
            className="h-1.5 w-1.5 rounded-full festival-twinkle-delayed"
            style={{ background: festival.accentSecondary }}
          />
          <div
            className="festival-avatar-float-delayed flex h-11 w-11 items-center justify-center rounded-full border border-white/25 backdrop-blur-md"
            style={{
              background: 'rgba(10, 4, 8, 0.58)',
              boxShadow: `0 0 22px ${festival.glowColor}`,
            }}
          >
            <MotifGlyph motif={festival.motif} side="right" />
          </div>
        </div>
      </>
    );
  }

  // Bottom slot: gentle floating particle band + soft festival greeting ribbon above calling dock
  return (
    <div aria-hidden="true" className="pointer-events-none w-full flex flex-col items-center gap-1.5 mb-1">
      <div className="relative w-full h-5 overflow-hidden flex items-center justify-around">
        {['left-[8%]', 'left-[28%]', 'left-[50%]', 'left-[72%]', 'left-[90%]'].map((pos, idx) => (
          <span
            key={pos}
            className={`absolute bottom-0 text-[11px] opacity-80 ${
              idx % 2 === 0 ? 'festival-particle-rise' : 'festival-particle-rise-delayed'
            } ${pos}`}
            style={{ animationDelay: `${idx * 0.45}s` }}
          >
            {festival.symbols[idx % festival.symbols.length]}
          </span>
        ))}
      </div>
      <div
        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 border border-white/15 backdrop-blur-md"
        style={{
          background: festival.headerGradient,
          boxShadow: `0 0 20px -6px ${festival.glowColor}`,
        }}
      >
        <span className="text-[10px] font-medium text-white/95 tracking-wide">
          {festival.greeting}
        </span>
      </div>
    </div>
  );
}
