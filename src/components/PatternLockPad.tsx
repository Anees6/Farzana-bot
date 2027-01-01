import { useCallback, useRef, useState, type PointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { SuccessTickEffect } from './SuccessTickEffect.tsx';

interface PatternLockPadProps {
  mode: 'setup' | 'verify';
  disabled?: boolean;
  status?: 'idle' | 'success' | 'error';
  title?: string;
  subtitle?: string;
  onComplete: (pattern: number[]) => Promise<boolean> | boolean;
  onCancel?: () => void;
}

const DOT_COORDS: Array<{ id: number; x: number; y: number }> = [
  { id: 0, x: 50, y: 50 },
  { id: 1, x: 140, y: 50 },
  { id: 2, x: 230, y: 50 },
  { id: 3, x: 50, y: 140 },
  { id: 4, x: 140, y: 140 },
  { id: 5, x: 230, y: 140 },
  { id: 6, x: 50, y: 230 },
  { id: 7, x: 140, y: 230 },
  { id: 8, x: 230, y: 230 },
];

export function PatternLockPad({
  mode,
  disabled = false,
  status = 'idle',
  title,
  subtitle,
  onComplete,
  onCancel,
}: PatternLockPadProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [drawing, setDrawing] = useState(false);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);
  const [firstPattern, setFirstPattern] = useState<number[] | null>(null);
  const [localStatus, setLocalStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [hint, setHint] = useState<string | null>(null);

  const effectiveStatus = status !== 'idle' ? status : localStatus;

  const toSvgCoords = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * 280,
      y: ((clientY - rect.top) / rect.height) * 280,
    };
  }, []);

  const hitTestDot = (pt: { x: number; y: number }, current: number[]): number | null => {
    for (const dot of DOT_COORDS) {
      if (current.includes(dot.id)) continue;
      const dist = Math.hypot(pt.x - dot.x, pt.y - dot.y);
      if (dist <= 30) return dot.id;
    }
    return null;
  };

  const resetStroke = (delayMs = 550) => {
    window.setTimeout(() => {
      setSelected([]);
      setPointerPos(null);
      setLocalStatus('idle');
    }, delayMs);
  };

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (!pt) return;
    setHint(null);
    setLocalStatus('idle');
    setDrawing(true);
    setPointerPos(pt);
    const hit = hitTestDot(pt, []);
    setSelected(hit !== null ? [hit] : []);
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!drawing || disabled) return;
    const pt = toSvgCoords(e.clientX, e.clientY);
    if (!pt) return;
    setPointerPos(pt);
    const hit = hitTestDot(pt, selected);
    if (hit !== null) {
      setSelected((prev) => (prev.includes(hit) ? prev : [...prev, hit]));
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(12);
        } catch {
          // ignore
        }
      }
    }
  };

  const finishStroke = async () => {
    if (!drawing) return;
    setDrawing(false);
    setPointerPos(null);
    const path = selected;

    if (path.length === 0) return;

    if (path.length < 4) {
      setLocalStatus('error');
      setHint('Connect at least 4 dots.');
      resetStroke(650);
      return;
    }

    if (mode === 'setup') {
      if (!firstPattern) {
        setFirstPattern(path);
        setLocalStatus('success');
        setHint('Now draw the same pattern again to confirm.');
        resetStroke(450);
        return;
      }
      const same =
        firstPattern.length === path.length &&
        firstPattern.every((v, i) => v === path[i]);
      if (!same) {
        setLocalStatus('error');
        setHint('Patterns do not match. Try confirming again.');
        resetStroke(650);
        return;
      }
      const ok = await onComplete(path);
      setLocalStatus(ok ? 'success' : 'error');
      if (!ok) {
        setFirstPattern(null);
        resetStroke(650);
      }
      return;
    }

    const ok = await onComplete(path);
    setLocalStatus(ok ? 'success' : 'error');
    if (!ok) resetStroke(600);
  };

  const strokeColor =
    effectiveStatus === 'success'
      ? '#10b981'
      : effectiveStatus === 'error'
        ? '#ef4444'
        : '#38bdf8';

  const glowColor =
    effectiveStatus === 'success'
      ? 'rgba(16, 185, 129, 0.7)'
      : effectiveStatus === 'error'
        ? 'rgba(239, 68, 68, 0.75)'
        : 'rgba(56, 189, 248, 0.7)';

  const heading =
    title ??
    (mode === 'setup'
      ? firstPattern
        ? 'Confirm Your Pattern'
        : 'Set New Pattern'
      : 'Draw Pattern to Unlock');

  return (
    <div className="flex flex-col items-center space-y-3 select-none">
      <div className="text-center space-y-1">
        <h3 className="text-sm font-semibold text-white">{heading}</h3>
        <p className="text-[11px] text-rose-200/75">
          {hint ||
            subtitle ||
            (mode === 'setup'
              ? 'Connect 4 to 9 dots. Stored as a salted cryptographic hash only.'
              : 'Slide your finger or cursor across your saved dots.')}
        </p>
      </div>

      <div
        className={`relative rounded-3xl bg-black/55 border p-2 transition-colors ${
          effectiveStatus === 'success'
            ? 'border-emerald-400/70 shadow-[0_0_28px_rgba(16,185,129,0.35)]'
            : effectiveStatus === 'error'
              ? 'border-red-500/75 shadow-[0_0_28px_rgba(239,68,68,0.4)] bio-error-shake'
              : 'border-sky-400/35 shadow-[0_0_28px_rgba(56,189,248,0.2)]'
        }`}
      >
        <svg
          ref={svgRef}
          viewBox="0 0 280 280"
          className={`w-[244px] h-[244px] touch-none ${disabled ? 'opacity-50 pointer-events-none' : 'cursor-crosshair'}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => void finishStroke()}
          onPointerCancel={() => void finishStroke()}
        >
          {/* Glowing connecting lines */}
          {selected.map((dotId, idx) => {
            if (idx === 0) return null;
            const prev = DOT_COORDS[selected[idx - 1]!]!;
            const curr = DOT_COORDS[dotId]!;
            return (
              <line
                key={`seg-${prev.id}-${curr.id}`}
                x1={prev.x}
                y1={prev.y}
                x2={curr.x}
                y2={curr.y}
                stroke={strokeColor}
                strokeWidth={5.5}
                strokeLinecap="round"
                style={{ filter: `drop-shadow(0 0 8px ${glowColor})` }}
              />
            );
          })}

          {/* Active trailing drag line */}
          {drawing && selected.length > 0 && pointerPos && (
            <line
              x1={DOT_COORDS[selected[selected.length - 1]!]!.x}
              y1={DOT_COORDS[selected[selected.length - 1]!]!.y}
              x2={pointerPos.x}
              y2={pointerPos.y}
              stroke={strokeColor}
              strokeOpacity={0.7}
              strokeWidth={4}
              strokeLinecap="round"
            />
          )}

          {/* 3x3 Dots */}
          {DOT_COORDS.map((dot) => {
            const activeIdx = selected.indexOf(dot.id);
            const active = activeIdx !== -1;
            return (
              <g key={dot.id}>
                <circle
                  cx={dot.x}
                  cy={dot.y}
                  r={active ? 22 : 16}
                  fill={active ? glowColor : 'rgba(255,255,255,0.06)'}
                  fillOpacity={active ? 0.22 : 1}
                  stroke={active ? strokeColor : 'rgba(255,255,255,0.22)'}
                  strokeWidth={active ? 2 : 1.2}
                />
                <circle
                  cx={dot.x}
                  cy={dot.y}
                  r={active ? 8 : 5.5}
                  fill={active ? strokeColor : 'rgba(255,255,255,0.75)'}
                  style={active ? { filter: `drop-shadow(0 0 6px ${glowColor})` } : undefined}
                />
                {active && (
                  <text
                    x={dot.x}
                    y={dot.y - 26}
                    textAnchor="middle"
                    fill={strokeColor}
                    fontSize="10"
                    fontWeight="bold"
                  >
                    {activeIdx + 1}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {effectiveStatus === 'success' && (
          <div className="bio-unlock-overlay pointer-events-none absolute inset-0 flex items-center justify-center rounded-3xl bg-emerald-950/60 backdrop-blur-[2px]">
            <SuccessTickEffect
              variant={mode === 'verify' ? 'unlock' : 'step'}
              size={mode === 'verify' ? 104 : 84}
              label={mode === 'verify' ? 'Unlocked' : 'Saved'}
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        {mode === 'setup' && firstPattern && (
          <button
            type="button"
            onClick={() => {
              setFirstPattern(null);
              setSelected([]);
              setLocalStatus('idle');
              setHint(null);
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] text-white cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            Redraw
          </button>
        )}
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11px] text-rose-100 hover:bg-white/15 cursor-pointer"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
