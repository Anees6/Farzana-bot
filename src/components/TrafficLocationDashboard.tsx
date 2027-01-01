import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CarFront,
  ExternalLink,
  MapPin,
  Navigation,
  RefreshCw,
  Star,
} from 'lucide-react';
import type { LocationIntelResult, TrafficIntelResult } from '../lib/google-maps-proxy';

function emitQuotaExceededIfNeeded(status: number, quotaExceeded?: boolean) {
  if (status === 429 || quotaExceeded) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

const CONGESTION_BADGE: Record<string, string> = {
  low: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200',
  moderate: 'border-amber-400/50 bg-amber-500/20 text-amber-200',
  heavy: 'border-orange-400/50 bg-orange-500/20 text-orange-200',
  severe: 'border-red-500/60 bg-red-600/25 text-red-200',
};

const CONGESTION_BAR: Record<string, string> = {
  low: 'bg-emerald-400',
  moderate: 'bg-amber-400',
  heavy: 'bg-orange-400',
  severe: 'bg-red-500',
};

export function TrafficLocationDashboard({
  mode,
  initialLocation,
  initialTraffic,
}: {
  mode: 'location' | 'traffic';
  initialLocation?: LocationIntelResult;
  initialTraffic?: TrafficIntelResult;
}) {
  const [locData, setLocData] = useState<LocationIntelResult | null>(initialLocation || null);
  const [trafData, setTrafData] = useState<TrafficIntelResult | null>(initialTraffic || null);
  const [query, setQuery] = useState(initialLocation?.query || 'Dubai Mall');
  const [origin, setOrigin] = useState(
    initialTraffic?.origin || 'Dubai International Airport (DXB), Dubai',
  );
  const [destination, setDestination] = useState(
    initialTraffic?.destination || 'Dubai Mall, Downtown Dubai',
  );
  const [avoidTolls, setAvoidTolls] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (initialLocation) {
      setLocData(initialLocation);
      setQuery(initialLocation.query);
      if (initialLocation.quotaExceeded) emitQuotaExceededIfNeeded(429, true);
    }
  }, [initialLocation]);

  useEffect(() => {
    if (initialTraffic) {
      setTrafData(initialTraffic);
      setOrigin(initialTraffic.origin);
      setDestination(initialTraffic.destination);
      if (initialTraffic.quotaExceeded) emitQuotaExceededIfNeeded(429, true);
    }
  }, [initialTraffic]);

  const runPlaceSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/intel/location?q=${encodeURIComponent(query.trim())}`);
      const json = (await res.json()) as LocationIntelResult;
      emitQuotaExceededIfNeeded(res.status, json.quotaExceeded);
      setLocData(json);
    } finally {
      setLoading(false);
    }
  };

  const runTrafficCheck = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!origin.trim() || !destination.trim()) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        origin: origin.trim(),
        destination: destination.trim(),
        avoidTolls: avoidTolls ? 'true' : 'false',
      });
      const res = await fetch(`/api/intel/traffic?${qs.toString()}`);
      const json = (await res.json()) as TrafficIntelResult;
      emitQuotaExceededIfNeeded(res.status, json.quotaExceeded);
      setTrafData(json);
    } finally {
      setLoading(false);
    }
  };

  if (mode === 'location') {
    return (
      <div className="space-y-3 text-white">
        <form onSubmit={runPlaceSearch} className="flex gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search places, restaurants, hotels..."
            className="flex-1 rounded-xl border border-white/15 bg-black/60 px-3 py-2 text-xs text-white outline-none focus:border-red-400"
          />
          <button
            type="submit"
            disabled={loading}
            className="flex items-center gap-1.5 rounded-xl border border-red-400/50 bg-red-600/80 px-3 py-2 text-xs font-bold text-white transition hover:bg-red-500 disabled:opacity-60"
          >
            {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <MapPin className="h-3.5 w-3.5" />}
            Find
          </button>
        </form>

        {locData?.error && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-100">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span>{locData.error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(locData?.places || []).map((place) => (
            <div
              key={place.id}
              className="group rounded-xl border border-red-500/20 bg-gradient-to-br from-red-950/35 via-black/75 to-black/90 p-3 transition hover:border-red-400/45"
            >
              <div className="flex items-start justify-between gap-2">
                <h4 className="text-xs font-bold text-white">{place.name}</h4>
                {typeof place.openNow === 'boolean' && (
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                      place.openNow
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'bg-white/10 text-white/60'
                    }`}
                  >
                    {place.openNow ? 'Open' : 'Closed'}
                  </span>
                )}
              </div>
              {place.category && (
                <p className="mt-0.5 text-[10px] font-medium text-red-300">{place.category}</p>
              )}
              {place.address && (
                <p className="mt-1 line-clamp-2 text-[10px] text-white/70">{place.address}</p>
              )}
              <div className="mt-2 flex items-center justify-between text-[10px]">
                {typeof place.rating === 'number' ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-300">
                    <Star className="h-3 w-3 fill-amber-300" /> {place.rating.toFixed(1)}
                    {place.userRatingCount ? (
                      <span className="text-white/45">({place.userRatingCount})</span>
                    ) : null}
                  </span>
                ) : (
                  <span className="text-white/40">No rating</span>
                )}
                {place.googleMapsUri && (
                  <a
                    href={place.googleMapsUri}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] text-red-300 hover:text-red-200"
                  >
                    Details <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>

        <p className="text-[9px] text-white/45">
          Data via backend proxy · No map interface embedded.
        </p>
      </div>
    );
  }

  const maxMinutes = Math.max(
    1,
    ...(trafData?.routes?.map((r) => r.durationMinutes) || [1]),
  );

  return (
    <div className="space-y-3 text-white">
      <form onSubmit={runTrafficCheck} className="space-y-2 rounded-2xl border border-white/10 bg-black/45 p-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            placeholder="Origin address"
            className="rounded-xl border border-white/15 bg-black/70 px-2.5 py-2 text-xs text-white outline-none focus:border-red-400"
          />
          <input
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="Destination address"
            className="rounded-xl border border-white/15 bg-black/70 px-2.5 py-2 text-xs text-white outline-none focus:border-red-400"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] text-white/75 cursor-pointer">
            <input
              type="checkbox"
              checked={avoidTolls}
              onChange={(e) => setAvoidTolls(e.target.checked)}
              className="accent-red-500"
            />
            Avoid toll roads
          </label>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/50 bg-red-600/80 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-red-500 disabled:opacity-60"
          >
            {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Navigation className="h-3.5 w-3.5" />}
            Check Live Traffic
          </button>
        </div>
      </form>

      {trafData?.error && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-2.5 text-[11px] text-amber-100">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span>{trafData.error}</span>
        </div>
      )}

      {(trafData?.routes || []).length > 0 && (
        <div className="space-y-2">
          {trafData!.routes.map((route, idx) => (
            <div
              key={`${route.label}-${idx}`}
              className="rounded-xl border border-red-500/25 bg-gradient-to-r from-red-950/35 via-black/75 to-black/90 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CarFront className="h-4 w-4 text-red-400" />
                  <span className="text-xs font-bold text-white">{route.label}</span>
                  {route.description && (
                    <span className="text-[10px] text-white/55">via {route.description}</span>
                  )}
                </div>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${
                    CONGESTION_BADGE[route.congestionLevel] || CONGESTION_BADGE['low']
                  }`}
                >
                  {route.congestionLevel} traffic
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-baseline gap-3">
                <span className="text-lg font-black text-white">{route.durationMinutes} min</span>
                <span className="text-xs text-white/70">{route.distanceKm} km</span>
                <span className="text-[11px] text-amber-300">
                  {route.trafficDelayMinutes > 0
                    ? `+${route.trafficDelayMinutes} min delay`
                    : 'Clear flow'}
                </span>
                {route.tollNote && (
                  <span className="text-[10px] text-white/55">{route.tollNote}</span>
                )}
              </div>

              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${
                    CONGESTION_BAR[route.congestionLevel] || CONGESTION_BAR['low']
                  }`}
                  style={{ width: `${Math.max(18, Math.round((route.durationMinutes / maxMinutes) * 100))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="rounded-xl border border-white/10 bg-black/40 px-2.5 py-1.5 text-[10px] text-white/65">
        {trafData?.incidentsNotice ||
          'Routes API provides live traffic-aware ETA, distance, and alternatives where supported. Real-time accident/closure feeds require an authorized incident feed.'}
      </p>
    </div>
  );
}
