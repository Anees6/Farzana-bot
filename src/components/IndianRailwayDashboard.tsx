import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Gauge,
  MapPin,
  RefreshCw,
  TrainFront,
  TrainTrack,
} from 'lucide-react';
import type { NormalizedLiveTrainData } from '../lib/railcore';
import type { UniversalVisualPayload } from '../lib/visual-intelligence';

interface RailApiPayload {
  ok: boolean;
  dataMode: 'live' | 'unavailable';
  trainNumber: string | null;
  pnr: string | null;
  notice?: string;
  live?: NormalizedLiveTrainData;
  raw?: Record<string, unknown>;
}

function statusBadgeStyle(status: string, delayMinutes: number): string {
  const s = status.toUpperCase();
  if (s.includes('CANCEL')) return 'border-red-500/55 bg-red-600/25 text-red-200';
  if (delayMinutes > 30) return 'border-rose-400/50 bg-rose-500/20 text-rose-200';
  if (delayMinutes > 0) return 'border-amber-400/50 bg-amber-500/20 text-amber-200';
  return 'border-emerald-400/45 bg-emerald-500/20 text-emerald-200';
}

export function IndianRailwayDashboard({ visual }: { visual: UniversalVisualPayload }) {
  const [tab, setTab] = useState<'train' | 'pnr'>(visual.railway?.pnr ? 'pnr' : 'train');
  const [input, setInput] = useState(
    visual.railway?.pnr || visual.railway?.trainNumber || '',
  );
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<RailApiPayload | null>(
    visual.railway
      ? {
          ok: visual.railway.ok,
          dataMode: visual.railway.dataMode,
          trainNumber: visual.railway.trainNumber || null,
          pnr: visual.railway.pnr || null,
          notice: visual.railway.notice,
          live: visual.railway.live,
          raw: visual.railway.raw,
        }
      : null,
  );

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = input.trim();
    if (!cleaned) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams(tab === 'pnr' ? { pnr: cleaned } : { train: cleaned });
      const res = await fetch(`/api/intel/railway?${qs.toString()}`);
      const json = (await res.json()) as RailApiPayload;
      setData(json);
    } finally {
      setLoading(false);
    }
  };

  const live = data?.live ?? null;
  const pct = live ? Math.min(100, Math.max(0, live.progressPercent)) : 0;
  // Map 0..100% smoothly across SVG track [24..296]
  const trainX = 24 + (pct / 100) * 272;

  return (
    <div className="space-y-3 text-white">
      {/* Live Animated Railway Track Hero Card */}
      <div className="relative overflow-hidden rounded-2xl border border-rose-500/30 bg-gradient-to-br from-[#2b070e] via-[#0c0507] to-black p-3 shadow-[0_0_28px_-12px_rgba(244,63,94,0.58)]">
        <div className="pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full bg-rose-500/15 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-10 -left-10 h-24 w-24 rounded-full bg-emerald-500/12 blur-2xl" />

        {/* Title & Live Status Pill */}
        <div className="relative flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-white">
              <TrainFront className="h-4 w-4 text-rose-400 shrink-0" />
              <span className="truncate">
                {live
                  ? `${live.trainNumber} · ${live.trainName}`
                  : 'Live Train Tracker'}
              </span>
            </div>
            <p className="mt-0.5 text-[10px] text-rose-100/75 truncate">
              {live
                ? live.statusText
                : 'Enter a train number to track station, ETA & delay'}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1 shrink-0 rounded-md border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
              live
                ? statusBadgeStyle(live.status, live.delayMinutes)
                : 'border-white/15 bg-white/5 text-white/60'
            }`}
          >
            {live && (
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  live.delayMinutes > 0
                    ? 'bg-amber-400 animate-ping'
                    : 'bg-emerald-400 animate-pulse'
                }`}
              />
            )}
            {live
              ? live.delayMinutes > 0
                ? `+${live.delayMinutes}m LATE`
                : 'ON TIME'
              : 'READY'}
          </span>
        </div>

        {/* Glowing SVG Rail Progress Graphic */}
        <div className="relative mt-3">
          <svg viewBox="0 0 320 42" className="h-10 w-full overflow-visible">
            <defs>
              <linearGradient id="railGlowGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#f43f5e" />
                <stop offset="55%" stopColor="#fbbf24" />
                <stop offset="100%" stopColor="#10b981" />
              </linearGradient>
              <filter id="railGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="2.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Railway sleepers */}
            <line
              x1="24"
              y1="26"
              x2="296"
              y2="26"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="7"
              strokeDasharray="2 7"
            />
            {/* Base track rail */}
            <line
              x1="24"
              y1="24"
              x2="296"
              y2="24"
              stroke="rgba(255,255,255,0.2)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {/* Live completed glowing track */}
            {live ? (
              <>
                <line
                  x1="24"
                  y1="24"
                  x2={trainX.toFixed(1)}
                  y2="24"
                  stroke="url(#railGlowGrad)"
                  strokeWidth="5"
                  strokeLinecap="round"
                  opacity="0.35"
                  filter="url(#railGlow)"
                />
                <line
                  x1="24"
                  y1="24"
                  x2={trainX.toFixed(1)}
                  y2="24"
                  stroke="url(#railGlowGrad)"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <line
                  x1="24"
                  y1="24"
                  x2={trainX.toFixed(1)}
                  y2="24"
                  stroke="#ffffff"
                  strokeWidth="1.2"
                  strokeDasharray="5 12"
                  opacity="0.85"
                >
                  <animate
                    attributeName="stroke-dashoffset"
                    from="34"
                    to="0"
                    dur="1.4s"
                    repeatCount="indefinite"
                  />
                </line>
              </>
            ) : (
              <rect x="0" y="18" width="28" height="8" rx="3" fill="#f43f5e" opacity="0.85">
                <animate attributeName="x" from="12" to="280" dur="3.8s" repeatCount="indefinite" />
              </rect>
            )}

            {/* Origin node */}
            <circle cx="24" cy="24" r="4" fill="#f43f5e" stroke="#ffffff" strokeWidth="1" />
            {/* Destination node */}
            <circle
              cx="296"
              cy="24"
              r="4"
              fill={pct >= 100 ? '#10b981' : '#1f2937'}
              stroke={pct >= 100 ? '#ffffff' : 'rgba(16,185,129,0.7)'}
              strokeWidth="1.3"
            />

            {/* Live animated train beacon positioned at exact % */}
            {live && (
              <g transform={`translate(${trainX.toFixed(1)}, 24)`}>
                <circle r="10" fill="rgba(244,63,94,0.28)">
                  <animate
                    attributeName="r"
                    values="7;14;7"
                    dur="1.9s"
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="opacity"
                    values="0.85;0.15;0.85"
                    dur="1.9s"
                    repeatCount="indefinite"
                  />
                </circle>
                <rect
                  x="-11"
                  y="-12"
                  width="22"
                  height="13"
                  rx="4"
                  fill="#ffffff"
                  filter="url(#railGlow)"
                />
                <rect x="-8" y="-9.5" width="7" height="4.5" rx="1" fill="#e11d48" />
                <rect x="1" y="-9.5" width="7" height="4.5" rx="1" fill="#e11d48" />
                <circle cx="-6" cy="2" r="2" fill="#0f172a" />
                <circle cx="6" cy="2" r="2" fill="#0f172a" />
              </g>
            )}
          </svg>

          {/* Origin / Progress / Destination Labels */}
          {live && (
            <div className="flex items-center justify-between text-[10px] -mt-0.5">
              <div>
                <p className="font-mono-tabular font-black text-white">{live.originCode || 'SRC'}</p>
                <p className="text-[9px] text-white/55 truncate max-w-[92px]">
                  {live.originName || ''}
                </p>
              </div>
              <div className="text-center">
                <span className="rounded-full border border-white/15 bg-black/60 px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-amber-200">
                  {pct}%
                </span>
              </div>
              <div className="text-right">
                <p className="font-mono-tabular font-black text-white">
                  {live.destinationCode || 'DST'}
                </p>
                <p className="text-[9px] text-white/55 truncate max-w-[92px]">
                  {live.etaDestination ? `ETA ${live.etaDestination}` : live.destinationName || ''}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* 3 Crisp Hero Position Cards */}
        {live && (
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            <div className="rounded-xl border border-rose-400/30 bg-rose-950/35 p-2">
              <p className="inline-flex items-center gap-1 text-[8.5px] font-bold uppercase text-rose-200/80">
                <MapPin className="h-2.5 w-2.5 text-rose-400" />
                Now At
              </p>
              <p className="mt-0.5 text-[11px] font-bold text-white leading-tight truncate">
                {live.currentStationName || live.currentStationCode || '—'}
              </p>
              <p className="text-[9px] font-mono-tabular text-rose-200/70">
                {live.currentStationCode || ''}
                {live.lastReportedAt ? ` · ${live.lastReportedAt}` : ''}
              </p>
            </div>

            <div className="rounded-xl border border-sky-400/30 bg-sky-950/30 p-2">
              <p className="inline-flex items-center gap-1 text-[8.5px] font-bold uppercase text-sky-200/80">
                <ArrowRight className="h-2.5 w-2.5 text-sky-400" />
                Next Stop
              </p>
              <p className="mt-0.5 text-[11px] font-bold text-white leading-tight truncate">
                {live.nextStationName || live.nextStationCode || '—'}
              </p>
              <p className="text-[9px] font-mono-tabular text-sky-200/80">
                {live.nextEta || '—'}
                {live.nextPlatform ? ` · PF ${live.nextPlatform}` : ''}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-400/25 bg-emerald-950/25 p-2">
              <p className="inline-flex items-center gap-1 text-[8.5px] font-bold uppercase text-emerald-200/80">
                <Gauge className="h-2.5 w-2.5 text-emerald-400" />
                Speed
              </p>
              <p className="mt-0.5 text-[11px] font-bold font-mono-tabular text-white leading-tight">
                {live.speedKmph} km/h
              </p>
              <p className="text-[9px] font-mono-tabular text-emerald-200/75">
                {live.distanceCoveredKm}/{live.totalDistanceKm} km
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Train / PNR Tabs */}
      <div className="flex gap-1.5">
        {(['train', 'pnr'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTab(t);
              setInput('');
            }}
            className={`rounded-lg border px-3 py-1 text-[10px] font-bold uppercase cursor-pointer ${
              tab === t
                ? 'border-rose-400/60 bg-rose-600/25 text-white'
                : 'border-white/10 bg-white/5 text-white/60 hover:text-white'
            }`}
          >
            {t === 'train' ? 'Train Number' : 'PNR Status'}
          </button>
        ))}
      </div>

      <form onSubmit={handleLookup} className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            tab === 'pnr' ? 'Enter 10-digit PNR number' : 'Train number (e.g. 12625)'
          }
          className="flex-1 rounded-xl border border-white/15 bg-black/60 px-3 py-1.5 text-xs text-white outline-none focus:border-rose-400 font-mono-tabular"
        />
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-600/80 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-rose-500 disabled:opacity-60 cursor-pointer"
        >
          {loading ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <TrainTrack className="h-3.5 w-3.5" />
          )}
          Check
        </button>
      </form>

      {data?.notice && !live && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-2.5 text-[10px] text-amber-100">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span>{data.notice}</span>
        </div>
      )}

      {/* Stylish Vertical Station Timeline Graphic */}
      {live && live.stations.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-black/50 p-3 space-y-2">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-rose-200/80">
            <span>Station Timeline</span>
            <span className="font-mono-tabular text-white/50">{live.journeyDate}</span>
          </div>

          <div className="relative pl-5 space-y-2">
            {/* Continuous vertical rail line */}
            <div className="pointer-events-none absolute left-[7px] top-2 bottom-2 w-[2px] rounded-full bg-gradient-to-b from-emerald-500 via-rose-500 to-white/15" />

            {live.stations.map((st, idx) => {
              const isCurrent = st.state === 'current';
              const isNext = st.state === 'next';
              const isPassed = st.state === 'passed';
              return (
                <div
                  key={`${st.code}-${idx}`}
                  className={`relative flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 transition ${
                    isCurrent
                      ? 'border-rose-400/60 bg-gradient-to-r from-rose-600/30 to-black/70 shadow-[0_0_16px_-6px_rgba(244,63,94,0.8)]'
                      : isNext
                        ? 'border-sky-400/45 bg-sky-950/35'
                        : isPassed
                          ? 'border-white/5 bg-white/[0.03] opacity-75'
                          : 'border-white/10 bg-black/35'
                  }`}
                >
                  {/* Node dot on the vertical rail */}
                  <span
                    className={`absolute -left-[18px] top-1/2 -translate-y-1/2 rounded-full border ${
                      isCurrent
                        ? 'h-3 w-3 border-white bg-rose-500 shadow-[0_0_10px_#f43f5e] animate-pulse'
                        : isNext
                          ? 'h-2.5 w-2.5 border-sky-200 bg-sky-400 shadow-[0_0_8px_#38bdf8]'
                          : isPassed
                            ? 'h-2 w-2 border-emerald-300 bg-emerald-400'
                            : 'h-2 w-2 border-white/35 bg-neutral-900'
                    }`}
                  />

                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[11px] font-bold text-white truncate">
                      <span>{st.name}</span>
                      <span className="font-mono-tabular text-[9px] font-semibold text-white/55">
                        {st.code}
                      </span>
                      {isCurrent && (
                        <span className="rounded bg-rose-500 px-1 py-[1px] text-[8px] font-black uppercase text-white">
                          HERE
                        </span>
                      )}
                      {isNext && (
                        <span className="rounded bg-sky-500/80 px-1 py-[1px] text-[8px] font-black uppercase text-white">
                          NEXT
                        </span>
                      )}
                    </p>
                    <p className="text-[9.5px] text-white/60 font-mono-tabular">
                      {st.distanceKm !== null ? `${st.distanceKm} km` : ''}
                      {st.platform ? ` · PF ${st.platform}` : ''}
                      {st.haltMinutes ? ` · ${st.haltMinutes}m halt` : ''}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="inline-flex items-center gap-1 font-mono-tabular text-[10.5px] font-bold text-white">
                      <Clock className="h-2.5 w-2.5 text-rose-300/80" />
                      {st.expectedTime || st.scheduledTime || '—'}
                    </p>
                    {st.delayMinutes > 0 ? (
                      <p className="font-mono-tabular text-[9px] font-semibold text-amber-300">
                        +{st.delayMinutes}m
                      </p>
                    ) : (
                      <p className="text-[9px] font-semibold text-emerald-300">On time</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
