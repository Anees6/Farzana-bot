import React, { useState } from 'react';
import { ExternalLink, Film, Info, RefreshCw, Star } from 'lucide-react';
import type { UniversalVisualPayload } from '../lib/visual-intelligence';

interface CinemaMovieItem {
  id: string;
  title: string;
  year?: string;
  rating?: string;
  overview: string;
  posterUrl?: string | null;
  sourceUrl?: string | null;
}

interface CinemaApiPayload {
  ok: boolean;
  dataMode: 'live' | 'reference' | 'unavailable';
  region: string;
  query: string;
  bookingAvailable: boolean;
  bookingNotice: string;
  movies: CinemaMovieItem[];
  sourceLabel?: string;
}

export function CinemaMoviesDashboard({ visual }: { visual: UniversalVisualPayload }) {
  const [region, setRegion] = useState(visual.cinema?.region || 'AE');
  const [query, setQuery] = useState(
    visual.cinema?.query && visual.cinema.query !== 'Now Playing' ? visual.cinema.query : '',
  );
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<CinemaApiPayload | null>(visual.cinema || null);

  const searchCinema = async (nextRegion = region, nextQuery = query) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ region: nextRegion });
      if (nextQuery.trim()) qs.set('q', nextQuery.trim());
      const res = await fetch(`/api/intel/cinema?${qs.toString()}`);
      const json = (await res.json()) as CinemaApiPayload;
      setData(json);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3 text-white">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void searchCinema(region, query);
        }}
        className="flex flex-wrap gap-2"
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search movies (leave empty for Now Playing)..."
          className="flex-1 min-w-[160px] rounded-xl border border-white/15 bg-black/60 px-3 py-1.5 text-xs text-white outline-none focus:border-red-400"
        />
        <select
          value={region}
          onChange={(e) => {
            setRegion(e.target.value);
            void searchCinema(e.target.value, query);
          }}
          className="rounded-xl border border-white/15 bg-black/70 px-2.5 py-1.5 text-xs text-white outline-none focus:border-red-400"
        >
          <option value="AE" className="bg-zinc-950">UAE</option>
          <option value="IN" className="bg-zinc-950">India</option>
          <option value="US" className="bg-zinc-950">US</option>
        </select>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/50 bg-red-600/80 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-red-500 disabled:opacity-60"
        >
          {loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Film className="h-3.5 w-3.5" />}
          Search
        </button>
      </form>

      {data?.movies && data.movies.length > 0 ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {data.movies.map((m) => (
            <div
              key={m.id}
              className="flex gap-2.5 rounded-xl border border-red-500/20 bg-gradient-to-br from-red-950/30 via-black/75 to-black/90 p-2.5"
            >
              {m.posterUrl ? (
                <img
                  src={m.posterUrl}
                  alt={m.title}
                  className="h-20 w-14 shrink-0 rounded-lg object-cover border border-white/10"
                />
              ) : (
                <div className="flex h-20 w-14 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-white/30">
                  <Film className="h-5 w-5" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <h4 className="truncate text-xs font-bold text-white">{m.title}</h4>
                <div className="mt-0.5 flex items-center gap-2 text-[10px] text-white/65">
                  {m.year && <span>{m.year}</span>}
                  {m.rating && (
                    <span className="inline-flex items-center gap-0.5 text-amber-300 font-semibold">
                      <Star className="h-2.5 w-2.5 fill-amber-300" /> {m.rating}
                    </span>
                  )}
                </div>
                <p className="mt-1 line-clamp-2 text-[10px] text-white/70">{m.overview}</p>
                {m.sourceUrl && (
                  <a
                    href={m.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[9px] text-red-300 hover:text-red-200"
                  >
                    Source <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-black/45 p-3 text-[11px] text-white/70">
          {visual.summary || 'Search for a movie title to view verified details.'}
        </div>
      )}

      <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-2.5 py-2 text-[10px] text-amber-100">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
        <span>
          {data?.bookingNotice ||
            'Live theatre showtimes and seat availability require an authorized cinema booking provider API.'}
        </span>
      </div>
    </div>
  );
}
