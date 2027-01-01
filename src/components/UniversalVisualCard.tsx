import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  CloudSun,
  ExternalLink,
  Film,
  Plane,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { UniversalVisualPayload } from '../lib/visual-intelligence.ts';
import type { VisualAnimationStyle } from '../lib/upgrade-config.ts';
import { IstDigitalClock } from './IstDigitalClock.tsx';
import { DubaiMetroDashboard } from './DubaiMetroDashboard.tsx';
import { TrafficLocationDashboard } from './TrafficLocationDashboard.tsx';
import { FlightAirportDashboard } from './FlightAirportDashboard.tsx';
import { CinemaMoviesDashboard } from './CinemaMoviesDashboard.tsx';
import { IndianRailwayDashboard } from './IndianRailwayDashboard.tsx';
import { FileDownloadCard } from './FileDownloadCard.tsx';
import { ImageStudioCard } from './ImageStudioCard.tsx';

interface UniversalVisualCardProps {
  visual: UniversalVisualPayload;
  phase: 'enter' | 'exit';
  animationStyle: VisualAnimationStyle;
  onDismiss: () => void;
}

const CHART_COLORS = ['#fb7185', '#f43f5e', '#38bdf8', '#34d399', '#fbbf24', '#c084fc'];

function ScientificDiagram({ diagramKey }: { diagramKey: NonNullable<UniversalVisualPayload['diagramKey']> }) {
  if (diagramKey === 'solar_system') {
    const planets = [
      { name: 'Sun', r: 16, x: 34, color: '#f59e0b' },
      { name: 'Me', r: 3.5, x: 66, color: '#94a3b8' },
      { name: 'Ve', r: 5, x: 86, color: '#fde68a' },
      { name: 'Ea', r: 5.5, x: 110, color: '#38bdf8' },
      { name: 'Ma', r: 4.5, x: 132, color: '#fb7185' },
      { name: 'Ju', r: 11, x: 166, color: '#fdba74' },
      { name: 'Sa', r: 9, x: 204, color: '#fde047', ring: true },
      { name: 'Ur', r: 6.5, x: 238, color: '#67e8f9' },
      { name: 'Ne', r: 6, x: 266, color: '#60a5fa' },
    ];
    return (
      <svg viewBox="0 0 290 88" className="w-full h-24 rounded-xl bg-black/50 border border-rose-500/20">
        {planets.slice(1).map((p) => (
          <circle
            key={`orb-${p.name}`}
            cx={34}
            cy={44}
            r={p.x - 34}
            fill="none"
            stroke="rgba(251,113,133,0.16)"
            strokeDasharray="2 3"
          />
        ))}
        {planets.map((p) => (
          <g key={p.name}>
            {p.ring && (
              <ellipse
                cx={p.x}
                cy={44}
                rx={p.r + 6}
                ry={3.2}
                fill="none"
                stroke="#fde047"
                strokeOpacity={0.7}
                strokeWidth={1.5}
              />
            )}
            <circle cx={p.x} cy={44} r={p.r} fill={p.color} />
            <text x={p.x} y={76} textAnchor="middle" fill="#ffe4e6" fontSize="8">
              {p.name}
            </text>
          </g>
        ))}
      </svg>
    );
  }

  if (diagramKey === 'atom') {
    return (
      <svg viewBox="0 0 240 110" className="w-full h-28 rounded-xl bg-black/50 border border-rose-500/20">
        <ellipse cx="120" cy="55" rx="68" ry="24" fill="none" stroke="#fb7185" strokeOpacity="0.65" />
        <ellipse cx="120" cy="55" rx="68" ry="24" fill="none" stroke="#38bdf8" strokeOpacity="0.65" transform="rotate(60 120 55)" />
        <ellipse cx="120" cy="55" rx="68" ry="24" fill="none" stroke="#34d399" strokeOpacity="0.65" transform="rotate(-60 120 55)" />
        <circle cx="120" cy="55" r="12" fill="#f43f5e" />
        <circle cx="188" cy="55" r="4" fill="#ffe4e6" />
        <circle cx="86" cy="34" r="4" fill="#38bdf8" />
        <circle cx="86" cy="76" r="4" fill="#34d399" />
        <text x="120" y="58" textAnchor="middle" fill="#fff" fontSize="7" fontWeight="bold">Nucleus</text>
        <text x="195" y="47" fill="#ffe4e6" fontSize="7">e⁻</text>
      </svg>
    );
  }

  if (diagramKey === 'cell') {
    return (
      <svg viewBox="0 0 240 110" className="w-full h-28 rounded-xl bg-black/50 border border-rose-500/20">
        <ellipse cx="120" cy="55" rx="76" ry="40" fill="rgba(244,63,94,0.14)" stroke="#fb7185" strokeWidth="2.5" />
        <circle cx="110" cy="55" r="18" fill="rgba(168,85,247,0.45)" stroke="#d8b4fe" strokeWidth="1.5" />
        <circle cx="110" cy="55" r="7" fill="#f0abfc" />
        <ellipse cx="160" cy="44" rx="14" ry="7" fill="rgba(251,191,36,0.4)" stroke="#fde047" strokeWidth="1.2" />
        <ellipse cx="76" cy="70" rx="12" ry="6" fill="rgba(56,189,248,0.4)" stroke="#7dd3fc" strokeWidth="1.2" />
        <text x="110" y="58" textAnchor="middle" fill="#fff" fontSize="6.5">Nucleus</text>
        <text x="160" y="33" textAnchor="middle" fill="#fef08a" fontSize="6.5">Mitochondria</text>
        <text x="76" y="84" textAnchor="middle" fill="#bae6fd" fontSize="6.5">Vacuole</text>
        <text x="198" y="88" fill="#fecdd3" fontSize="6.5">Membrane</text>
      </svg>
    );
  }

  if (diagramKey === 'water_cycle') {
    return (
      <svg viewBox="0 0 260 110" className="w-full h-28 rounded-xl bg-black/50 border border-rose-500/20">
        <circle cx="42" cy="24" r="12" fill="#fbbf24" />
        <ellipse cx="135" cy="28" rx="32" ry="12" fill="#94a3b8" />
        <ellipse cx="205" cy="30" rx="24" ry="10" fill="#cbd5e1" />
        <rect x="0" y="82" width="170" height="28" fill="rgba(56,189,248,0.35)" />
        <path d="M 165 82 Q 200 48 260 72 L 260 110 L 165 110 Z" fill="rgba(16,185,129,0.32)" />
        <path d="M 76 76 Q 78 46 105 34" fill="none" stroke="#7dd3fc" strokeWidth="1.8" strokeDasharray="3 2" />
        <path d="M 196 42 L 194 64 M 210 42 L 208 62 M 222 42 L 220 60" stroke="#60a5fa" strokeWidth="1.8" />
        <text x="64" y="64" fill="#bae6fd" fontSize="7">Evaporation</text>
        <text x="135" y="14" textAnchor="middle" fill="#e2e8f0" fontSize="7">Condensation</text>
        <text x="208" y="54" textAnchor="middle" fill="#93c5fd" fontSize="7">Rain</text>
        <text x="80" y="99" fill="#e0f2fe" fontSize="7.5">Collection</text>
      </svg>
    );
  }

  if (diagramKey === 'human_heart') {
    return (
      <svg viewBox="0 0 240 110" className="w-full h-28 rounded-xl bg-black/50 border border-rose-500/20">
        <rect x="92" y="12" width="16" height="26" rx="4" fill="#38bdf8" fillOpacity="0.65" />
        <rect x="122" y="12" width="18" height="26" rx="4" fill="#f43f5e" fillOpacity="0.75" />
        <path
          d="M 120 96 C 68 72 64 34 94 34 C 108 34 116 44 120 50 C 124 44 132 34 146 34 C 176 34 172 72 120 96 Z"
          fill="rgba(225,29,72,0.42)"
          stroke="#fb7185"
          strokeWidth="2"
        />
        <line x1="120" y1="50" x2="120" y2="92" stroke="#fda4af" strokeWidth="1.5" strokeDasharray="3 2" />
        <text x="98" y="64" textAnchor="middle" fill="#e0f2fe" fontSize="7">Right</text>
        <text x="142" y="64" textAnchor="middle" fill="#ffe4e6" fontSize="7">Left</text>
        <text x="72" y="24" textAnchor="end" fill="#7dd3fc" fontSize="6.5">Deoxygenated</text>
        <text x="148" y="24" fill="#fda4af" fontSize="6.5">Aorta (O₂)</text>
      </svg>
    );
  }

  if (diagramKey === 'human_body') {
    return (
      <svg viewBox="0 0 240 115" className="w-full h-28 rounded-xl bg-black/50 border border-rose-500/20">
        <circle cx="120" cy="20" r="10" fill="rgba(251,113,133,0.35)" stroke="#fb7185" />
        <rect x="102" y="34" width="36" height="44" rx="10" fill="rgba(251,113,133,0.18)" stroke="#fb7185" />
        <circle cx="120" cy="18" r="5" fill="#d8b4fe" />
        <ellipse cx="112" cy="48" rx="6" ry="8" fill="#7dd3fc" fillOpacity="0.65" />
        <ellipse cx="128" cy="48" rx="6" ry="8" fill="#7dd3fc" fillOpacity="0.65" />
        <circle cx="121" cy="51" r="4" fill="#f43f5e" />
        <ellipse cx="120" cy="66" rx="9" ry="6" fill="#fbbf24" fillOpacity="0.55" />
        <text x="150" y="20" fill="#e9d5ff" fontSize="7">Brain</text>
        <text x="150" y="48" fill="#bae6fd" fontSize="7">Lungs</text>
        <text x="86" y="54" textAnchor="end" fill="#fda4af" fontSize="7">Heart</text>
        <text x="150" y="68" fill="#fde68a" fontSize="7">Digestive</text>
      </svg>
    );
  }

  return null;
}

function renderChart(chart: NonNullable<UniversalVisualPayload['chart']>) {
  return (
    <div className="rounded-2xl bg-black/40 border border-rose-500/20 p-2.5">
      <div className="flex items-center justify-between text-[10px] text-rose-200/75 mb-1.5 px-1">
        <span>{chart.primaryLabel}</span>
        {chart.unit && <span className="font-mono-tabular">{chart.unit}</span>}
      </div>
      <div className="h-[126px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          {chart.chartType === 'bar' ? (
            <BarChart data={chart.data}>
              <XAxis dataKey="label" tick={{ fill: '#fecdd3', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#fda4af', fontSize: 9 }} axisLine={false} tickLine={false} width={32} />
              <Tooltip contentStyle={{ background: '#18060c', border: '1px solid #fb7185', borderRadius: 10, fontSize: 11 }} />
              <Bar dataKey="value" fill="#fb7185" radius={[6, 6, 0, 0]} />
            </BarChart>
          ) : chart.chartType === 'area' ? (
            <AreaChart data={chart.data}>
              <XAxis dataKey="label" tick={{ fill: '#fecdd3', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#fda4af', fontSize: 9 }} axisLine={false} tickLine={false} width={32} />
              <Tooltip contentStyle={{ background: '#18060c', border: '1px solid #fb7185', borderRadius: 10, fontSize: 11 }} />
              <Area type="monotone" dataKey="value" stroke="#fb7185" fill="rgba(251,113,133,0.28)" strokeWidth={2} />
              {chart.secondaryLabel && (
                <Area type="monotone" dataKey="secondary" stroke="#38bdf8" fill="rgba(56,189,248,0.18)" strokeWidth={1.6} />
              )}
            </AreaChart>
          ) : chart.chartType === 'pie' ? (
            <PieChart>
              <Pie data={chart.data} dataKey="value" nameKey="label" cx="50%" cy="50%" outerRadius={46} innerRadius={22}>
                {chart.data.map((_, idx) => (
                  <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={{ background: '#18060c', border: '1px solid #fb7185', borderRadius: 10, fontSize: 11 }} />
            </PieChart>
          ) : (
            <LineChart data={chart.data}>
              <XAxis dataKey="label" tick={{ fill: '#fecdd3', fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: '#fda4af', fontSize: 9 }} axisLine={false} tickLine={false} width={38} />
              <Tooltip contentStyle={{ background: '#18060c', border: '1px solid #fb7185', borderRadius: 10, fontSize: 11 }} />
              <Line type="monotone" dataKey="value" stroke="#fb7185" strokeWidth={2} dot={{ r: 2.5, fill: '#ffe4e6' }} />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function UniversalVisualCard({
  visual,
  phase,
  animationStyle,
  onDismiss,
}: UniversalVisualCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [animatedConverted, setAnimatedConverted] = useState<number>(visual.currency?.convertedAmount ?? 0);
  const [clockTick, setClockTick] = useState(0);

  useEffect(() => {
    setImgFailed(false);
    if (visual.quotaExceeded) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [visual.id, visual.quotaExceeded]);

  // Smooth number count-up animation for currency conversion
  useEffect(() => {
    const target = visual.currency?.convertedAmount;
    if (typeof target !== 'number') return;
    let frame = 0;
    const total = 18;
    const timer = window.setInterval(() => {
      frame += 1;
      const pct = frame / total;
      const eased = 1 - Math.pow(1 - pct, 3);
      setAnimatedConverted(Number((target * eased).toFixed(2)));
      if (frame >= total) window.clearInterval(timer);
    }, 18);
    return () => window.clearInterval(timer);
  }, [visual.id, visual.currency?.convertedAmount]);

  // Live ticking clock for datetime visual
  useEffect(() => {
    if (visual.kind !== 'datetime') return;
    const timer = window.setInterval(() => setClockTick((t) => t + 1), 1000);
    return () => window.clearInterval(timer);
  }, [visual.kind, visual.id]);

  const enterClass =
    animationStyle === 'slide_smooth'
      ? 'animate-visual-slide-in'
      : animationStyle === 'zoom_soft'
        ? 'animate-visual-zoom-in'
        : 'animate-card-float-in';

  const modeBadge =
    visual.dataMode === 'live'
      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
      : visual.dataMode === 'calculated'
        ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
        : visual.dataMode === 'unavailable'
          ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
          : 'bg-rose-500/20 border-rose-400/40 text-rose-200';

  const updatedLabel = (() => {
    try {
      return new Date(visual.updatedAt).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  })();

  const liveClocks =
    visual.kind === 'datetime' && visual.clocks
      ? visual.clocks.map((c) => {
          void clockTick;
          const now = new Date();
          return {
            ...c,
            time: new Intl.DateTimeFormat('en-US', {
              timeZone: c.zone,
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: true,
            }).format(now),
          };
        })
      : null;

  return (
    <article
      aria-label={visual.title}
      className={`glass-ruby relative z-10 w-full rounded-[28px] overflow-hidden pt-14 ${
        phase === 'enter' ? enterClass : 'animate-card-float-out'
      }`}
    >
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Close visual card"
        className="absolute top-3.5 right-3.5 z-20 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 border border-white/15 text-white/85 hover:text-white hover:bg-rose-600/80 transition-colors cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="px-4 pb-4 space-y-2.5 max-h-[420px] overflow-y-auto">
        <div className="flex items-start justify-between gap-2 pr-8">
          <div className="min-w-0">
            <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide ${modeBadge}`}>
              {visual.dataMode}
            </span>
            {visual.kind !== 'datetime' && (
              <>
                <h2 className="mt-1 font-display text-xl font-semibold text-white leading-tight">
                  {visual.title}
                </h2>
                <p className="text-[11px] text-rose-200/80">{visual.subtitle}</p>
              </>
            )}
          </div>
        </div>

        {/* Currency Special Card */}
        {visual.currency && (
          <div className="rounded-2xl bg-black/45 border border-rose-400/25 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-center flex-1">
                <div className="text-xl">{visual.currency.fromFlag}</div>
                <p className="text-[10px] text-rose-200/70">{visual.currency.fromCode}</p>
                <p className="font-mono-tabular text-base font-semibold text-white">
                  {visual.currency.fromSymbol}
                  {visual.currency.amount.toLocaleString('en-IN')}
                </p>
              </div>
              <ArrowRight className="h-5 w-5 text-rose-400 shrink-0 animate-pulse" />
              <div className="text-center flex-1">
                <div className="text-xl">{visual.currency.toFlag}</div>
                <p className="text-[10px] text-emerald-200/80">{visual.currency.toCode}</p>
                <p className="font-mono-tabular text-base font-semibold text-emerald-300">
                  {visual.currency.toSymbol}
                  {animatedConverted.toLocaleString('en-IN')}
                </p>
              </div>
            </div>
            <p className="text-center text-[10.5px] font-mono-tabular text-rose-100/80 border-t border-white/10 pt-1.5">
              1 {visual.currency.fromCode} = {visual.currency.rate.toFixed(4)} {visual.currency.toCode}
            </p>
          </div>
        )}

        {/* Enhanced Weather Special Card */}
        {visual.weather && (
          <div className="space-y-2">
            <div className="rounded-2xl bg-black/45 border border-sky-400/25 p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <CloudSun className="h-8 w-8 text-amber-300 shrink-0" />
                <div>
                  <p className="text-xl font-semibold text-white tabular-nums">
                    {visual.weather.temperatureC}°C
                  </p>
                  <p className="text-[10.5px] text-sky-200/90">{visual.weather.condition}</p>
                </div>
              </div>
              <div className="text-right text-[10px] text-rose-100/80 space-y-0.5 tabular-nums">
                <p>Feels {visual.weather.feelsLikeC}°C</p>
                <p>Humidity {visual.weather.humidityPct}% · Wind {visual.weather.windKmh} km/h</p>
                {(visual.weather.rainProbabilityPct !== undefined && visual.weather.rainProbabilityPct !== null) ||
                (visual.weather.uvIndex !== undefined && visual.weather.uvIndex !== null) ? (
                  <p className="text-sky-200/90">
                    {visual.weather.rainProbabilityPct != null ? `Rain ${visual.weather.rainProbabilityPct}%` : ''}
                    {visual.weather.rainProbabilityPct != null && visual.weather.uvIndex != null ? ' · ' : ''}
                    {visual.weather.uvIndex != null ? `UV ${visual.weather.uvIndex}` : ''}
                  </p>
                ) : null}
                {(visual.weather.sunrise || visual.weather.sunset) && (
                  <p className="text-amber-200/85">
                    ↑ {visual.weather.sunrise || '—'} · ↓ {visual.weather.sunset || '—'}
                  </p>
                )}
              </div>
            </div>

            {visual.weather.hourly && visual.weather.hourly.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {visual.weather.hourly.slice(0, 10).map((h) => (
                  <div
                    key={h.time}
                    className="shrink-0 min-w-[52px] rounded-xl border border-white/10 bg-black/40 px-2 py-1.5 text-center text-[10px]"
                  >
                    <p className="text-white/60 tabular-nums">{h.time}</p>
                    <p className="font-bold text-white tabular-nums">{h.tempC}°</p>
                    <p className="text-[9px] text-sky-300">{h.rainProbPct}%</p>
                  </div>
                ))}
              </div>
            )}

            {visual.weather.daily && visual.weather.daily.length > 0 && (
              <div className="rounded-xl border border-white/10 bg-black/40 p-2 space-y-1">
                <p className="text-[9.5px] font-bold uppercase tracking-wider text-rose-200/70">
                  7-Day Forecast
                </p>
                {visual.weather.daily.slice(0, 7).map((d) => (
                  <div
                    key={d.date}
                    className="flex items-center justify-between text-[10px] text-white/85"
                  >
                    <span className="w-16 text-white/65 tabular-nums">{d.date.slice(5)}</span>
                    <span className="flex-1 truncate px-1 text-sky-200/85">{d.condition}</span>
                    <span className="w-10 text-right text-sky-300 tabular-nums">{d.rainProbPct}%</span>
                    <span className="w-16 text-right font-semibold tabular-nums">
                      {d.maxC}° / <span className="text-white/55">{d.minC}°</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Dubai Metro Red & Green Line Dashboard */}
        {visual.kind === 'dubai_metro' && (
          <DubaiMetroDashboard initialData={visual.dubaiMetro} />
        )}

        {/* Google Places / Traffic Intelligence Dashboards (NO Google Maps UI) */}
        {(visual.kind === 'location' || visual.kind === 'traffic') && (
          <TrafficLocationDashboard
            mode={visual.kind}
            initialLocation={visual.location}
            initialTraffic={visual.traffic}
          />
        )}

        {/* Flight & Airport Intelligence Dashboard */}
        {visual.kind === 'flight' && (
          <FlightAirportDashboard visual={visual} />
        )}

        {/* Cinema & Movies Intelligence Dashboard */}
        {visual.kind === 'cinema' && (
          <CinemaMoviesDashboard visual={visual} />
        )}

        {/* Indian Railway Intelligence Dashboard */}
        {visual.kind === 'railway' && (
          <IndianRailwayDashboard visual={visual} />
        )}

        {/* Legacy compact flight fallback guard (unused when kind==='flight') */}
        {visual.flight && visual.kind !== 'flight' && (
          <div className="rounded-2xl bg-black/45 border border-rose-400/25 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono-tabular font-semibold text-white">
                {visual.flight.departureAirport || 'DEP'}
              </span>
              <div className="flex-1 flex items-center gap-1 px-2">
                <div className="h-px flex-1 border-t border-dashed border-rose-400/60" />
                <Plane className="h-4 w-4 text-rose-300 shrink-0" />
                <div className="h-px flex-1 border-t border-dashed border-rose-400/60" />
              </div>
              <span className="font-mono-tabular font-semibold text-white">
                {visual.flight.arrivalAirport || 'ARR'}
              </span>
            </div>
            <p className="text-center text-[10.5px] font-semibold text-rose-200">
              {visual.flight.status}
              {visual.flight.isLiveStatus ? ' (Live)' : ' — Reference Notice'}
            </p>
          </div>
        )}

        {/* Prominent Red & Black Glass IST Digital Clock + World Clocks */}
        {visual.kind === 'datetime' && <IstDigitalClock compact />}
        {liveClocks && (
          <div className="grid grid-cols-2 gap-2">
            {liveClocks.map((c) => (
              <div key={c.zone} className="rounded-xl bg-black/40 border border-white/10 p-2">
                <p className="text-[10px] text-rose-200/75 truncate flex items-center gap-1">
                  <Clock className="h-2.5 w-2.5 text-rose-400 shrink-0" />
                  {c.city}
                </p>
                <p className="font-mono-tabular text-xs font-semibold text-white mt-0.5">
                  {c.time}
                </p>
                <p className="text-[9px] text-rose-100/60">{c.date}</p>
              </div>
            ))}
          </div>
        )}

        {/* Math Highlight */}
        {visual.math && (
          <div className="rounded-2xl bg-black/45 border border-sky-400/25 p-3 space-y-1">
            {visual.math.formula && (
              <p className="text-[10.5px] font-mono-tabular text-sky-200/80">{visual.math.formula}</p>
            )}
            <p className="font-mono-tabular text-sm text-rose-100">{visual.math.expression}</p>
            <p className="font-mono-tabular text-lg font-semibold text-emerald-300">
              = {visual.math.result}
            </p>
          </div>
        )}

        {/* Scientific / Anatomy SVG Diagram */}
        {visual.diagramKey && visual.diagramKey !== 'world_route' && (
          <ScientificDiagram diagramKey={visual.diagramKey} />
        )}

        {/* Movie Poster or Wikipedia Image */}
        {visual.imageUrl && !imgFailed && (
          <div className={`relative rounded-2xl overflow-hidden bg-black/50 border border-rose-500/20 ${visual.kind === 'movie' ? 'flex justify-center max-h-44' : 'aspect-[16/9]'}`}>
            <img
              src={visual.imageUrl}
              alt={visual.title}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className={visual.kind === 'movie' ? 'h-44 w-auto object-contain' : 'h-full w-full object-cover'}
            />
            {visual.kind === 'movie' && (
              <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[9.5px] text-rose-100">
                <Film className="h-2.5 w-2.5 text-rose-400" />
                Poster
              </span>
            )}
          </div>
        )}

        {/* Recharts Visualization */}
        {visual.chart && visual.chart.data.length >= 2 && renderChart(visual.chart)}

        {/* Summary */}
        {visual.summary && (
          <p className="text-xs leading-relaxed text-rose-50/88">{visual.summary}</p>
        )}

        {/* Steps / Flowchart */}
        {visual.steps && visual.steps.length > 0 && (
          <ol className="space-y-1.5 text-[11px] text-rose-100/90">
            {visual.steps.map((step, i) => (
              <li key={i} className="flex items-start gap-2 rounded-xl bg-black/35 border border-white/5 px-2.5 py-1.5">
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-rose-600/70 text-[9.5px] font-bold text-white mt-0.5">
                  {i + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        )}

        {/* Timeline */}
        {visual.timeline && visual.timeline.length > 0 && (
          <div className="space-y-1.5 text-[11px] border-l-2 border-rose-500/40 pl-3 ml-1">
            {visual.timeline.map((item, i) => (
              <div key={i}>
                <span className="font-mono-tabular font-semibold text-rose-300">{item.period}</span>
                <p className="text-rose-100/85">{item.event}</p>
              </div>
            ))}
          </div>
        )}

        {/* Facts Grid */}
        {visual.facts && visual.facts.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5">
            {visual.facts.slice(0, 4).map((f, i) => (
              <div key={i} className="rounded-xl bg-black/35 border border-white/10 px-2.5 py-1.5">
                <p className="text-[9.5px] text-rose-200/65">{f.label}</p>
                <p className="text-[11px] font-medium text-white truncate">{f.value}</p>
              </div>
            ))}
          </div>
        )}

        {/* Structured Comparison / Data Table */}
        {visual.table && visual.table.headers.length > 0 && (
          <div className="rounded-2xl border border-white/15 bg-black/40 overflow-hidden">
            {visual.table.caption && (
              <div className="px-3 py-1.5 text-[10.5px] font-semibold text-rose-200 bg-white/5 border-b border-white/10">
                {visual.table.caption}
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-rose-950/50 text-rose-100">
                    {visual.table.headers.map((h, hi) => (
                      <th key={hi} className="px-2.5 py-2 font-semibold border-b border-white/10 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visual.table.rows.map((row, ri) => (
                    <tr key={ri} className={ri % 2 === 1 ? 'bg-white/[0.03]' : ''}>
                      {row.map((cell, ci) => (
                        <td key={ci} className="px-2.5 py-1.5 text-white/85 border-b border-white/5 align-top">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Highlighted Information Boxes */}
        {visual.highlights && visual.highlights.length > 0 && (
          <div className="space-y-1.5">
            {visual.highlights.map((h, i) => {
              const toneClass =
                h.tone === 'success'
                  ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-100'
                  : h.tone === 'warning'
                    ? 'border-amber-400/35 bg-amber-500/10 text-amber-100'
                    : h.tone === 'tip'
                      ? 'border-violet-400/35 bg-violet-500/10 text-violet-100'
                      : 'border-sky-400/35 bg-sky-500/10 text-sky-100';
              return (
                <div key={i} className={`rounded-xl border px-3 py-2 text-[11px] ${toneClass}`}>
                  <p className="font-semibold text-[11px]">{h.title}</p>
                  <p className="opacity-90 mt-0.5 leading-snug">{h.text}</p>
                </div>
              );
            })}
          </div>
        )}

        {/* Real PDF / ZIP / Multi-Format File Download Card */}
        {visual.fileCard && <FileDownloadCard file={visual.fileCard} />}

        {/* Interactive AI Image Generation / Editing Studio */}
        {visual.imageStudio && (
          <ImageStudioCard
            initialPrompt={visual.imageStudio.initialPrompt}
            initialMode={visual.imageStudio.initialMode}
            guestSessionId={
              typeof window !== 'undefined'
                ? window.localStorage.getItem('farzana_guest_session_id') || ''
                : ''
            }
          />
        )}

        {/* Medical Disclaimer */}
        {visual.disclaimer && (
          <div className="flex items-start gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-2.5 py-2 text-[10px] text-amber-100">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-300 shrink-0 mt-0.5" />
            <span>{visual.disclaimer}</span>
          </div>
        )}

        {/* Source & Timestamp Footer */}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-rose-500/20 text-[10px] text-rose-200/70">
          <span className="inline-flex items-center gap-1 truncate">
            <ShieldCheck className="h-3 w-3 text-emerald-400 shrink-0" />
            {visual.sourceLabel}
            {updatedLabel ? ` · ${updatedLabel}` : ''}
          </span>
          {visual.sourceUrl && (
            <a
              href={visual.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-rose-200 hover:text-white shrink-0"
            >
              Source
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
