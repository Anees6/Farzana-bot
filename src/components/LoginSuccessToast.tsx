import { useEffect, useState } from 'react';

interface LoginSuccessToastProps {
  visible: boolean;
  name?: string | null;
  onDone: () => void;
}

/**
 * iPhone Dynamic Island / iOS notification-style top floating pill with an
 * animated glowing emerald checkmark tick on successful sign-in.
 */
export function LoginSuccessToast({ visible, name, onDone }: LoginSuccessToastProps) {
  const [phase, setPhase] = useState<'hidden' | 'enter' | 'exit'>('hidden');

  useEffect(() => {
    if (!visible) {
      setPhase('hidden');
      return;
    }
    setPhase('enter');
    const exitTimer = window.setTimeout(() => {
      setPhase('exit');
    }, 2600);
    const doneTimer = window.setTimeout(() => {
      setPhase('hidden');
      onDone();
    }, 3120);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [visible, onDone]);

  if (phase === 'hidden') return null;

  const displayName = name?.trim().split(/\s+/)[0] || '';

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-[90] flex justify-center px-4"
    >
      <div
        className={`ios-island-toast relative flex items-center gap-3 overflow-hidden rounded-full border border-white/20 bg-black/92 px-3.5 py-2 shadow-[0_18px_45px_-8px_rgba(0,0,0,0.9),0_0_26px_rgba(16,185,129,0.28)] backdrop-blur-2xl ${
          phase === 'enter' ? 'ios-island-enter' : 'ios-island-exit'
        }`}
      >
        {/* Subtle top specular glass gleam */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/55 to-transparent"
        />

        {/* Animated glowing emerald checkmark disc */}
        <div className="relative flex h-8 w-8 shrink-0 items-center justify-center">
          <span
            aria-hidden="true"
            className="ios-tick-glow absolute inset-0 rounded-full bg-emerald-400/35 blur-md"
          />
          <span
            aria-hidden="true"
            className="ios-tick-disc relative flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-[0_0_16px_rgba(16,185,129,0.7)]"
          >
            <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none">
              <path
                d="M5.5 12.6L9.9 17L18.5 7.5"
                stroke="#ffffff"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="ios-tick-stroke"
              />
            </svg>
          </span>
        </div>

        {/* Crisp two-line iOS notification copy */}
        <div className="min-w-0 pr-2 leading-tight">
          <p className="text-[12.5px] font-bold tracking-tight text-white">
            {displayName ? `Welcome, ${displayName}` : 'Signed in successfully'}
          </p>
          <p className="text-[10.5px] font-medium text-emerald-300/90">
            Account verified &amp; ready
          </p>
        </div>

        {/* Live soft emerald dot */}
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]"
        />
      </div>
    </div>
  );
}
