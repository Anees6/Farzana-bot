import React, { useState } from 'react';
import { AlertTriangle, Clock, Luggage, Plane, RefreshCw } from 'lucide-react';
import type { UniversalVisualPayload } from '../lib/visual-intelligence';

interface BoardFlightItem {
  flightNumber: string;
  airline: string;
  status: string;
  departureAirport: string;
  arrivalAirport: string;
  departureCity?: string;
  arrivalCity?: string;
  scheduledDeparture?: string;
  estimatedDeparture?: string;
  actualDeparture?: string;
  scheduledArrival?: string;
  estimatedArrival?: string;
  terminal?: string;
  gate?: string;
  arrivalTerminal?: string;
  arrivalGate?: string;
  baggageBelt?: string;
  progressPercent?: number | null;
  durationMinutes?: number | null;
  delayMinutes?: number | null;
}

interface FlightApiResponse {
  ok: boolean;
  dataMode: 'live' | 'unavailable';
  airport: string;
  flight: string | null;
  flights: BoardFlightItem[];
  notice?: string;
  sourceLabel: string;
  updatedAt: string;
}

function getArcPoint(t: number): { x: number; y: number; angle: number } {
  const clamped = Math.min(1, Math.max(0, t));
  const p0 = { x: 24, y: 54 };
  const p1 = { x: 160, y: -6 };
  const p2 = { x: 296, y: 54 };
  const u = 1 - clamped;
  const x = u * u * p0.x + 2 * u * clamped * p1.x + clamped * clamped * p2.x;
  const y = u * u * p0.y + 2 * u * clamped * p1.y + clamped * clamped * p2.y;
  const dx = 2 * u * (p1.x - p0.x) + 2 * clamped * (p2.x - p1.x);
  const dy = 2 * u * (p1.y - p0.y) + 2 * clamped * (p2.y - p1.y);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  return { x, y, angle };
}

function buildPartialArcPath(t: number): string {
  const clamped = Math.min(1, Math.max(0, t));
  if (clamped <= 0.005) return '';
  const steps = Math.max(8, Math.round(28 * clamped));
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const p = getArcPoint((i / steps) * clamped);
    pts.push(`${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
  }
  return pts.join(' ');
}

function formatClock(raw?: string): string {
  if (!raw) return '—';
  const m = raw.match(/(\d{2}:\d{2})/);
  if (m) return m[1];
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function statusTone(status: string): string {
  const s = status.toUpperCase();
  if (s.includes('LAND') || s.includes('ARRIV')) {
    return 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200';
  }
  if (s.includes('CANCEL')) {
    return 'border-red-500/55 bg-red-600/25 text-red-200';
  }
  if (s.includes('DELAY')) {
    return 'border-amber-400/50 bg-amber-500/20 text-amber-200';
  }
  if (s.includes('ACTIVE') || s.includes('EN-ROUTE') || s.includes('AIR')) {
    return 'border-sky-400/50 bg-sky-500/20 text-sky-200';
  }
  return 'border-rose-400/35 bg-rose-500/15 text-rose-100';
}

export function FlightAirportDashboard({ visual }: { visual: UniversalVisualPayload }) {
  const [airport, setAirport] = useState(visual.flight?.airportCode || 'DXB');
  const [flightInput, setFlightInput] = useState(
    visual.flight?.flightNumber && visual.flight.flightNumber !== 'N/A'
      ? visual.flight.flightNumber
      : '',
  );
  const [direction, setDirection] = useState<'departure' | 'arrival'>('departure');
  const [loading, setLoading] = useState(false);
  const [board, setBoard] = useState<FlightApiResponse | null>(null);
  const [selectedFlight, setSelectedFlight] = useState<BoardFlightItem | null>(null);

  const fetchBoard = async (opts?: { code?: string; dir?: 'departure' | 'arrival'; num?: string }) => {
    const useAirport = (opts?.code ?? airport).toUpperCase();
    const useDir = opts?.dir ?? direction;
    const useFlight = (opts?.num ?? flightInput).trim().toUpperCase();
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (useFlight) qs.set('flight', useFlight);
      else {
        qs.set('airport', useAirport);
        qs.set('direction', useDir);
      }
      const res = await fetch(`/api/intel/flights?${qs.toString()}`);
      const json = (await res.json()) as FlightApiResponse;
      setBoard(json);
      if (useFlight && json.flights?.[0]) {
        setSelectedFlight(json.flights[0]);
      } else {
        setSelectedFlight(null);
      }
    } finally {
      setLoading(false);
    }
  };

  const f = visual.flight;
  const activeFlights = board?.flights || f?.board || [];
  const heroFlight: BoardFlightItem | null =
    selectedFlight ||
    (board?.flight && board.flights?.[0] ? board.flights[0] : null) ||
    (f
      ? {
          flightNumber: f.flightNumber,
          airline: f.airline || 'Airline',
          status: f.status,
          departureAirport: f.departureAirport || airport,
          arrivalAirport: f.arrivalAirport || 'INTL',
          departureCity: f.departureCity,
          arrivalCity: f.arrivalCity,
          scheduledDeparture: f.scheduledDeparture,
          estimatedDeparture: f.actualDeparture || f.estimatedDeparture,
          scheduledArrival: f.scheduledArrival,
          estimatedArrival: f.estimatedArrival,
          terminal: f.terminal,
          gate: f.gate,
          arrivalTerminal: f.arrivalTerminal,
          arrivalGate: f.arrivalGate,
          baggageBelt: f.baggageBelt,
          progressPercent: f.progressPercent,
          durationMinutes: f.durationMinutes,
          delayMinutes: f.delayMinutes,
        }
      : null);

  const isLive = board ? board.dataMode === 'live' : Boolean(f?.isLiveStatus);
  const notice = board?.notice || (!isLive ? visual.summary : undefined);
  const statusText = (heroFlight?.status || 'SCHEDULED').toUpperCase();
  const isActiveInAir = statusText.includes('ACTIVE') || statusText.includes('EN-ROUTE');
  const rawPct = heroFlight?.progressPercent;
  const progressPct =
    typeof rawPct === 'number' && Number.isFinite(rawPct)
      ? Math.min(100, Math.max(0, Math.round(rawPct)))
      : statusText.includes('LAND')
        ? 100
        : isActiveInAir
          ? 52
          : 0;
  const t = progressPct / 100;
  const planePt = getArcPoint(t);
  const progressArc = buildPartialArcPath(t);
  const delayMin = heroFlight?.delayMinutes ?? null;

  return (
    <div className="space-y-3 text-white">
      {/* Live Animated Flight Progress Arc Card */}
      <div className="relative overflow-hidden rounded-2xl border border-rose-500/30 bg-gradient-to-br from-[#2a070f] via-[#0d0507] to-black p-3 shadow-[0_0_28px_-12px_rgba(244,63,94,0.6)]">
        <div className="pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full bg-rose-500/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-12 -left-10 h-28 w-28 rounded-full bg-emerald-500/12 blur-2xl" />

        {/* Header: Flight code + status + delay */}
        <div className="relative flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-extrabold tracking-wide text-white truncate">
              {heroFlight?.flightNumber && heroFlight.flightNumber !== 'N/A'
                ? heroFlight.flightNumber
                : airport}{' '}
              <span className="font-normal text-rose-100/70">
                · {heroFlight?.airline || 'Live Board'}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {delayMin !== null && delayMin > 0 && (
              <span className="rounded-md border border-amber-400/45 bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-200 tabular-nums">
                +{delayMin}m
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                isLive ? statusTone(statusText) : 'border-white/15 bg-white/5 text-white/65'
              }`}
            >
              {isLive && (
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    statusText.includes('LAND')
                      ? 'bg-emerald-400'
                      : isActiveInAir
                        ? 'bg-sky-400 animate-ping'
                        : 'bg-rose-400 animate-pulse'
                  }`}
                />
              )}
              {isLive ? statusText : 'UNAVAILABLE'}
            </span>
          </div>
        </div>

        {/* Dynamic SVG Flight Route Graph */}
        <div className="relative mt-2">
          <svg viewBox="0 0 320 72" className="h-[68px] w-full overflow-visible">
            <defs>
              <linearGradient id="flightProgressGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#f43f5e" />
                <stop offset="55%" stopColor="#fbbf24" />
                <stop offset="100%" stopColor="#10b981" />
              </linearGradient>
              <filter id="flightGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="2.6" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Full planned dashed route arc */}
            <path
              d="M 24 54 Q 160 -6 296 54"
              fill="none"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="2"
              strokeDasharray="5 5"
            />

            {/* Completed glowing flight path driven by real progress % */}
            {progressArc && (
              <>
                <path
                  d={progressArc}
                  fill="none"
                  stroke="url(#flightProgressGrad)"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  opacity="0.32"
                  filter="url(#flightGlow)"
                />
                <path
                  d={progressArc}
                  fill="none"
                  stroke="url(#flightProgressGrad)"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
                {isActiveInAir && (
                  <path
                    d={progressArc}
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1.2"
                    strokeDasharray="6 14"
                    strokeLinecap="round"
                    opacity="0.85"
                  >
                    <animate
                      attributeName="stroke-dashoffset"
                      from="40"
                      to="0"
                      dur="1.6s"
                      repeatCount="indefinite"
                    />
                  </path>
                )}
              </>
            )}

            {/* Departure airport beacon */}
            <circle cx="24" cy="54" r="7" fill="rgba(244,63,94,0.22)" />
            <circle cx="24" cy="54" r="3.8" fill="#f43f5e" stroke="#fff" strokeWidth="1" />

            {/* Arrival airport beacon */}
            <circle cx="296" cy="54" r="7" fill="rgba(16,185,129,0.2)" />
            <circle
              cx="296"
              cy="54"
              r="3.8"
              fill={progressPct >= 100 ? '#10b981' : '#334155'}
              stroke={progressPct >= 100 ? '#ffffff' : 'rgba(16,185,129,0.7)'}
              strokeWidth="1.2"
            />

            {/* Live plane indicator positioned strictly from real progress % */}
            {isLive ? (
              <g transform={`translate(${planePt.x.toFixed(1)}, ${planePt.y.toFixed(1)})`}>
                {isActiveInAir && (
                  <circle r="9" fill="rgba(255,255,255,0.22)">
                    <animate
                      attributeName="r"
                      values="6;13;6"
                      dur="2s"
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="opacity"
                      values="0.8;0.1;0.8"
                      dur="2s"
                      repeatCount="indefinite"
                    />
                  </circle>
                )}
                <g transform={`rotate(${planePt.angle.toFixed(1)})`}>
                  <path
                    d="M -6 -1.5 L 2 -1.5 L 6.5 0 L 2 1.5 L -6 1.5 L -4.5 0 Z M -1.5 -1.5 L -4.5 -6.5 L -2.2 -6.5 L 1.8 -1.5 Z M -1.5 1.5 L -4.5 6.5 L -2.2 6.5 L 1.8 1.5 Z"
                    fill="#ffffff"
                    filter="url(#flightGlow)"
                  />
                </g>
              </g>
            ) : (
              <circle r="3" fill="rgba(255,255,255,0.65)">
                <animateMotion dur="5s" repeatCount="indefinite" path="M 24 54 Q 160 -6 296 54" />
              </circle>
            )}
          </svg>

          {/* Airport Endpoints & Live Timings */}
          <div className="flex items-start justify-between gap-2 -mt-1">
            <div>
              <p className="font-mono-tabular text-base font-black leading-none text-white">
                {heroFlight?.departureAirport || airport}
              </p>
              <p className="mt-0.5 text-[9.5px] text-rose-100/70 truncate max-w-[100px]">
                {heroFlight?.departureCity || 'Departure'}
              </p>
              <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-mono-tabular text-white/90">
                <Clock className="h-2.5 w-2.5 text-rose-400" />
                {formatClock(heroFlight?.estimatedDeparture || heroFlight?.scheduledDeparture)}
              </p>
            </div>

            <div className="text-center pt-1">
              <p className="font-mono-tabular text-[11px] font-bold text-amber-200">
                {isLive ? `${progressPct}%` : '—'}
              </p>
              <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-emerald-400 transition-all duration-700"
                  style={{ width: `${isLive ? progressPct : 0}%` }}
                />
              </div>
              {heroFlight?.durationMinutes ? (
                <p className="mt-1 text-[9px] text-white/55 tabular-nums">
                  {Math.floor(heroFlight.durationMinutes / 60)}h {heroFlight.durationMinutes % 60}m
                </p>
              ) : null}
            </div>

            <div className="text-right">
              <p className="font-mono-tabular text-base font-black leading-none text-white">
                {heroFlight?.arrivalAirport || 'INTL'}
              </p>
              <p className="mt-0.5 text-[9.5px] text-emerald-100/70 truncate max-w-[100px]">
                {heroFlight?.arrivalCity || 'Arrival'}
              </p>
              <p className="mt-0.5 inline-flex items-center justify-end gap-1 text-[10px] font-mono-tabular text-white/90">
                {formatClock(heroFlight?.estimatedArrival || heroFlight?.scheduledArrival)}
                <Clock className="h-2.5 w-2.5 text-emerald-400" />
              </p>
            </div>
          </div>

          {/* Terminal / Gate / Baggage chips */}
          {isLive && (heroFlight?.terminal || heroFlight?.gate || heroFlight?.arrivalTerminal || heroFlight?.baggageBelt) && (
            <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center text-[9.5px]">
              <div className="rounded-lg border border-white/10 bg-black/45 px-2 py-1">
                <span className="block text-[8px] uppercase text-white/45">Dep T / Gate</span>
                <span className="font-mono-tabular font-bold text-white">
                  {heroFlight.terminal ? `T${heroFlight.terminal}` : '—'} / {heroFlight.gate || '—'}
                </span>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/45 px-2 py-1">
                <span className="block text-[8px] uppercase text-white/45">Arr T / Gate</span>
                <span className="font-mono-tabular font-bold text-white">
                  {heroFlight.arrivalTerminal ? `T${heroFlight.arrivalTerminal}` : '—'} /{' '}
                  {heroFlight.arrivalGate || '—'}
                </span>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/45 px-2 py-1">
                <span className="inline-flex items-center gap-0.5 text-[8px] uppercase text-white/45">
                  <Luggage className="h-2.5 w-2.5 text-amber-300" /> Belt
                </span>
                <span className="block font-mono-tabular font-bold text-white">
                  {heroFlight.baggageBelt || '—'}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Airport Switcher + Flight Lookup */}
      <div className="flex flex-wrap items-center gap-1.5">
        {['DXB', 'DWC', 'CCJ', 'COK'].map((code) => (
          <button
            key={code}
            type="button"
            onClick={() => {
              setAirport(code);
              setFlightInput('');
              void fetchBoard({ code, num: '' });
            }}
            className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold transition cursor-pointer ${
              airport === code && !flightInput
                ? 'border-rose-400/60 bg-rose-600/30 text-white'
                : 'border-white/10 bg-white/5 text-white/65 hover:text-white'
            }`}
          >
            {code}
          </button>
        ))}
        <div className="ml-auto flex gap-1">
          {(['departure', 'arrival'] as const).map((dir) => (
            <button
              key={dir}
              type="button"
              onClick={() => {
                setDirection(dir);
                void fetchBoard({ dir, num: '' });
              }}
              className={`rounded-lg border px-2 py-1 text-[10px] capitalize cursor-pointer ${
                direction === dir
                  ? 'border-rose-400/50 bg-rose-500/20 text-rose-100'
                  : 'border-white/10 bg-white/5 text-white/60'
              }`}
            >
              {dir}
            </button>
          ))}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void fetchBoard();
        }}
        className="flex gap-2"
      >
        <input
          value={flightInput}
          onChange={(e) => setFlightInput(e.target.value)}
          placeholder="Flight code (e.g. EK530, AI937)"
          className="flex-1 rounded-xl border border-white/15 bg-black/60 px-3 py-1.5 text-xs uppercase text-white outline-none focus:border-rose-400"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-600/80 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
        >
          {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Plane className="h-3.5 w-3.5" />}
          Check
        </button>
      </form>

      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-2.5 text-[10px] text-amber-100">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span>{notice}</span>
        </div>
      )}

      {activeFlights.length > 0 && (
        <div className="space-y-1.5">
          {activeFlights.slice(0, 6).map((item, idx) => (
            <button
              key={`${item.flightNumber}-${idx}`}
              type="button"
              onClick={() => {
                setSelectedFlight(item);
                setFlightInput(item.flightNumber);
                void fetchBoard({ num: item.flightNumber });
              }}
              className="w-full text-left flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/50 hover:border-rose-400/45 px-3 py-2 text-[11px] transition cursor-pointer"
            >
              <div>
                <p className="font-bold text-white">
                  {item.flightNumber}{' '}
                  <span className="font-normal text-white/60">· {item.airline}</span>
                </p>
                <p className="text-[10px] text-white/65">
                  {item.departureAirport} → {item.arrivalAirport}
                  {item.terminal ? ` · T${item.terminal}` : ''}
                  {item.gate ? ` / G${item.gate}` : ''}
                  {item.delayMinutes && item.delayMinutes > 0 ? ` · +${item.delayMinutes}m` : ''}
                </p>
              </div>
              <span
                className={`rounded-md border px-2 py-0.5 text-[9px] font-bold uppercase ${statusTone(item.status)}`}
              >
                {item.status}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
