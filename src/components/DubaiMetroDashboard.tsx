import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Clock, Info, RefreshCw, TrainFront } from 'lucide-react';
import type { DubaiMetroResponse } from '../lib/dubai-metro-data';

interface DubaiMetroDashboardProps {
  initialData?: DubaiMetroResponse;
}

export function DubaiMetroDashboard({ initialData }: DubaiMetroDashboardProps) {
  const [data, setData] = useState<DubaiMetroResponse | null>(initialData || null);
  const [fromStation, setFromStation] = useState(initialData?.route?.from.name || 'Airport Terminal 3');
  const [toStation, setToStation] = useState(initialData?.route?.to.name || 'Burj Khalifa / Dubai Mall');
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState<string | null>(null);
  const [activeLine, setActiveLine] = useState<'both' | 'red' | 'green'>('both');

  const loadMetro = async (from?: string, to?: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const res = await fetch(`/api/intel/dubai-metro?${qs.toString()}`);
      if (!res.ok) throw new Error('Unable to load Dubai Metro network.');
      const json = (await res.json()) as DubaiMetroResponse;
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Network error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialData) {
      setData(initialData);
      if (initialData.route) {
        setFromStation(initialData.route.from.name);
        setToStation(initialData.route.to.name);
      }
      return;
    }
    void loadMetro(fromStation, toStation);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialData]);

  const allStations = data
    ? Array.from(
        new Map(
          [...data.redLine.stations, ...data.greenLine.stations].map((s) => [s.name, s]),
        ).values(),
      )
    : [];

  const routeStationIds = new Set(data?.route?.stations.map((s) => s.station.id) || []);

  const handlePlan = (e: React.FormEvent) => {
    e.preventDefault();
    void loadMetro(fromStation, toStation);
  };

  const handleSwap = () => {
    const nextFrom = toStation;
    const nextTo = fromStation;
    setFromStation(nextFrom);
    setToStation(nextTo);
    void loadMetro(nextFrom, nextTo);
  };

  return (
    <div className="space-y-3 text-white">
      {/* Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-500/25 bg-black/50 px-3 py-2">
        <div className="flex items-center gap-2">
          <TrainFront className="h-4 w-4 text-red-400" />
          <span className="text-[11px] font-semibold tracking-wide text-white/90">
            Dubai Metro · Red &amp; Green Lines
          </span>
        </div>
        <span className="rounded-md border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-200">
          {data?.dataMode === 'scheduled' ? 'Scheduled' : 'Reference'} · No Live GPS
        </span>
      </div>

      {/* Animated SVG Route Map */}
      <div className="relative overflow-hidden rounded-2xl border border-red-500/25 bg-gradient-to-br from-[#1b0206]/90 via-black/95 to-[#04140d]/80 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(['both', 'red', 'green'] as const).map((line) => (
              <button
                key={line}
                type="button"
                onClick={() => setActiveLine(line)}
                className={`rounded-lg border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide transition ${
                  activeLine === line
                    ? line === 'green'
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                      : 'border-red-400/60 bg-red-500/20 text-red-200'
                    : 'border-white/10 bg-white/5 text-white/60 hover:text-white'
                }`}
              >
                {line === 'both' ? 'All Lines' : `${line} Line`}
              </button>
            ))}
          </div>
          <span className="text-[9px] text-white/50">Union &amp; BurJuman Interchanges</span>
        </div>

        <svg viewBox="0 0 360 155" className="h-auto w-full">
          {/* Red Line main corridor */}
          <g opacity={activeLine === 'green' ? 0.25 : 1} className="transition-opacity duration-300">
            <path
              d="M 22 40 L 118 40 L 154 74 L 194 74 L 250 112 L 296 112"
              fill="none"
              stroke="#ef4444"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Branch to UAE Exchange & Expo 2020 */}
            <path
              d="M 296 112 L 336 96"
              fill="none"
              stroke="#ef4444"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path
              d="M 296 112 L 336 130"
              fill="none"
              stroke="#f87171"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray="4 3"
            />
            {/* Animated pulse indicating reference direction flow */}
            <circle r="3.5" fill="#fecaca">
              <animateMotion
                dur="7s"
                repeatCount="indefinite"
                path="M 22 40 L 118 40 L 154 74 L 194 74 L 250 112 L 296 112 L 336 96"
              />
            </circle>
            <text x="22" y="27" fill="#fca5a5" fontSize="8" fontWeight="700">Centrepoint</text>
            <text x="72" y="56" fill="#fecaca" fontSize="7">DXB T3/T1</text>
            <text x="210" y="99" fill="#fecaca" fontSize="7">Dubai Mall / MOE</text>
            <text x="272" y="128" fill="#fca5a5" fontSize="7">Jabal Ali</text>
            <text x="315" y="88" fill="#fca5a5" fontSize="6.5">UAE Ex.</text>
            <text x="312" y="142" fill="#fca5a5" fontSize="6.5">Expo 2020</text>
          </g>

          {/* Green Line corridor */}
          <g opacity={activeLine === 'red' ? 0.25 : 1} className="transition-opacity duration-300">
            <path
              d="M 22 126 L 86 126 L 154 74 L 194 74 L 234 36 L 306 36"
              fill="none"
              stroke="#10b981"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle r="3.5" fill="#a7f3d0">
              <animateMotion
                dur="6s"
                repeatCount="indefinite"
                path="M 22 126 L 86 126 L 154 74 L 194 74 L 234 36 L 306 36"
              />
            </circle>
            <text x="22" y="143" fill="#6ee7b7" fontSize="8" fontWeight="700">etisalat by e&amp;</text>
            <text x="280" y="24" fill="#6ee7b7" fontSize="8" fontWeight="700">Creek</text>
          </g>

          {/* Interchange nodes: Union & BurJuman */}
          {[
            { x: 154, y: 74, label: 'UNION (R18/G20)' },
            { x: 194, y: 74, label: 'BURJUMAN (R19/G26)' },
          ].map((node, i) => (
            <g key={node.label}>
              <circle cx={node.x} cy={node.y} r="9" fill="#000" stroke="#fff" strokeWidth="2.5" />
              <circle cx={node.x} cy={node.y} r="4.5" fill="#facc15" />
              <text
                x={node.x}
                y={i === 0 ? 59 : 93}
                textAnchor="middle"
                fill="#fef08a"
                fontSize="6.5"
                fontWeight="700"
              >
                {node.label}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Station-to-Station Route Planner */}
      <form onSubmit={handlePlan} className="rounded-2xl border border-white/10 bg-black/45 p-3 space-y-2">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_1fr]">
          <select
            value={fromStation}
            onChange={(e) => setFromStation(e.target.value)}
            className="rounded-xl border border-white/15 bg-black/70 px-2.5 py-2 text-[11px] text-white outline-none focus:border-red-400"
          >
            {allStations.map((st) => (
              <option key={`from-${st.id}`} value={st.name} className="bg-zinc-950 text-white">
                {st.name} ({st.code})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleSwap}
            title="Swap stations"
            className="flex items-center justify-center rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-white/80 transition hover:bg-red-500/20 hover:text-white"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
          </button>
          <select
            value={toStation}
            onChange={(e) => setToStation(e.target.value)}
            className="rounded-xl border border-white/15 bg-black/70 px-2.5 py-2 text-[11px] text-white outline-none focus:border-red-400"
          >
            {allStations.map((st) => (
              <option key={`to-${st.id}`} value={st.name} className="bg-zinc-950 text-white">
                {st.name} ({st.code})
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-400/50 bg-gradient-to-r from-red-700/80 to-red-600/70 py-1.5 text-[11px] font-bold tracking-wide text-white transition hover:brightness-110 disabled:opacity-60"
        >
          {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <TrainFront className="h-3.5 w-3.5" />}
          Calculate Metro Route
        </button>
      </form>

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/50 px-3 py-2 text-[11px] text-red-200">
          {error}
        </div>
      )}

      {/* Calculated Route Summary */}
      {data?.route && (
        <div className="rounded-2xl border border-red-500/30 bg-red-950/20 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-white">
                {data.route.from.name} → {data.route.to.name}
              </p>
              <p className="text-[10px] text-white/70">
                {data.route.stopsCount} stops · Est. ~{data.route.estimatedMinutes} min
                {data.route.transfers.length > 0
                  ? ` · Transfer at ${data.route.transfers.join(', ')}`
                  : ' · Direct'}
              </p>
            </div>
            <div className="flex gap-1">
              {data.route.linesUsed.map((ln) => (
                <span
                  key={ln}
                  className={`rounded-md px-2 py-0.5 text-[9px] font-bold uppercase ${
                    ln === 'red' ? 'bg-red-500/25 text-red-200' : 'bg-emerald-500/25 text-emerald-200'
                  }`}
                >
                  {ln}
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-1 pt-1">
            {data.route.stations.map((step, idx) => (
              <span
                key={`${step.station.id}-${idx}`}
                className={`rounded-lg border px-1.5 py-0.5 text-[9px] ${
                  step.isTransfer
                    ? 'border-amber-400/60 bg-amber-500/20 font-bold text-amber-100'
                    : step.line === 'red'
                      ? 'border-red-400/30 bg-red-500/10 text-red-100'
                      : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100'
                }`}
              >
                {step.station.name}
                {step.isTransfer ? ' ⇄' : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Operating Hours & Station Count */}
      {data && (
        <div className="grid grid-cols-2 gap-2 text-[10px]">
          <div className="rounded-xl border border-white/10 bg-black/40 p-2">
            <div className="flex items-center gap-1 text-red-300 font-semibold">
              <Clock className="h-3 w-3" /> Standard Hours
            </div>
            <p className="mt-1 text-white/80">Mon–Thu: {data.operatingHours.monThu}</p>
            <p className="text-white/80">Fri: {data.operatingHours.friday}</p>
            <p className="text-white/70">Sun: {data.operatingHours.sunday}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/40 p-2">
            <div className="flex items-center gap-1 text-emerald-300 font-semibold">
              <Info className="h-3 w-3" /> Network Snapshot
            </div>
            <p className="mt-1 text-white/80">Red Line: {data.redLine.stationCount} stations</p>
            <p className="text-white/80">Green Line: {data.greenLine.stationCount} stations</p>
            <p className="text-white/60">Peak: {data.redLine.approxFrequencyPeakMin}</p>
          </div>
        </div>
      )}

      {/* Compact Station Pills */}
      {data && activeLine !== 'green' && (
        <div className="rounded-xl border border-red-500/20 bg-black/35 p-2.5">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-red-300">
            Red Line Stations ({data.redLine.stationCount})
          </p>
          <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto pr-1">
            {data.redLine.stations.map((s) => (
              <span
                key={`r-${s.id}`}
                className={`rounded px-1.5 py-0.5 text-[9px] border ${
                  routeStationIds.has(s.id)
                    ? 'border-red-400 bg-red-500/30 text-white font-semibold'
                    : s.interchange
                      ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                      : 'border-white/10 bg-white/5 text-white/75'
                }`}
              >
                {s.code} {s.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {data && activeLine !== 'red' && (
        <div className="rounded-xl border border-emerald-500/20 bg-black/35 p-2.5">
          <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            Green Line Stations ({data.greenLine.stationCount})
          </p>
          <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto pr-1">
            {data.greenLine.stations.map((s) => (
              <span
                key={`g-${s.id}`}
                className={`rounded px-1.5 py-0.5 text-[9px] border ${
                  routeStationIds.has(s.id)
                    ? 'border-emerald-400 bg-emerald-500/30 text-white font-semibold'
                    : s.interchange
                      ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                      : 'border-white/10 bg-white/5 text-white/75'
                }`}
              >
                {s.code} {s.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {data?.liveFeedNotice && (
        <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[10px] leading-snug text-amber-100/90">
          {data.liveFeedNotice}
        </p>
      )}
    </div>
  );
}
