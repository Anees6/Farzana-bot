import { KeyRound, ShieldAlert } from 'lucide-react';
import type { BrowserActivityPhase } from '../types.ts';

interface SpinningGlobeDockProps {
  isRunning: boolean;
  phase: BrowserActivityPhase;
  statusLabel: string;
  progress: number;
  hasApproval: boolean;
  hasInputRequest: boolean;
  onOpen: () => void;
}

function getStatusAccent(
  phase: BrowserActivityPhase,
  hasApproval: boolean,
  hasInputRequest: boolean,
): {
  ringColor: string;
  dotColor: string;
  labelClass: string;
} {
  if (hasInputRequest || hasApproval || phase === 'approval' || phase === 'captcha') {
    return {
      ringColor: 'rgba(251, 191, 36, 0.88)',
      dotColor: 'bg-amber-400',
      labelClass: 'border-amber-400/55 text-amber-100',
    };
  }
  if (phase === 'deleting' || phase === 'error') {
    return {
      ringColor: 'rgba(255, 42, 77, 0.92)',
      dotColor: 'bg-rose-500',
      labelClass: 'border-rose-400/60 text-rose-100',
    };
  }
  return {
    ringColor: 'rgba(56, 189, 248, 0.88)',
    dotColor: 'bg-sky-400',
    labelClass: 'border-sky-400/45 text-white',
  };
}

export function SpinningGlobeDock({
  isRunning,
  phase,
  statusLabel,
  progress,
  hasApproval,
  hasInputRequest,
  onOpen,
}: SpinningGlobeDockProps) {
  const isActive = isRunning || hasApproval || hasInputRequest;
  const accent = getStatusAccent(phase, hasApproval, hasInputRequest);

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={isActive ? 'Open Live Browser Task' : 'Open Browser Home'}
      title={isActive ? statusLabel : 'Browser Home & Scheduled Tasks'}
      className="group absolute top-3 left-3 z-30 flex items-center gap-2.5 text-left cursor-pointer focus:outline-none animate-card-float-in"
    >
      {/* Spinning 3D Earth Globe */}
      <div className="relative h-12 w-12 shrink-0 flex items-center justify-center">
        {isActive && (
          <span
            aria-hidden="true"
            className="globe-active-halo absolute -inset-1 rounded-full"
            style={{
              border: `1.5px solid ${accent.ringColor}`,
              boxShadow: `0 0 18px ${accent.ringColor}`,
            }}
          />
        )}

        <div className="globe-orb-3d h-11 w-11 transition-transform duration-200 group-hover:scale-105 group-active:scale-95">
          <div className={`globe-continents ${isActive ? 'globe-continents-fast' : ''}`} />
          <div className="globe-latitude-lines" />
          <div className="globe-specular" />
        </div>

        {hasInputRequest ? (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-black shadow-md">
            <KeyRound className="h-2.5 w-2.5" />
          </span>
        ) : hasApproval ? (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-black shadow-md">
            <ShieldAlert className="h-2.5 w-2.5" />
          </span>
        ) : isActive ? (
          <span
            aria-hidden="true"
            className={`absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full ${accent.dotColor} shadow-[0_0_10px_#38bdf8] animate-pulse border border-black/60`}
          />
        ) : null}
      </div>

      {/* Live real-time Malayalam status label ONLY while a task is actively running */}
      {isActive && (
        <div
          className={`glass-ruby max-w-[160px] rounded-2xl border px-3 py-1.5 transition-all duration-200 group-hover:brightness-110 ${accent.labelClass}`}
        >
          <div className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${accent.dotColor} animate-pulse`}
            />
            <span className="text-[11px] font-medium leading-tight truncate">
              {statusLabel || 'ചെയ്തു കൊണ്ടിരിക്കുന്നു...'}
            </span>
          </div>
          {isRunning && progress > 0 && (
            <div className="mt-1 h-[2.5px] w-full rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-white via-rose-400 to-rose-600 transition-all duration-300"
                style={{ width: `${Math.min(100, progress)}%` }}
              />
            </div>
          )}
        </div>
      )}
    </button>
  );
}
