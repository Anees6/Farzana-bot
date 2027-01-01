import { Router, type Request, type Response } from 'express';
import {
  computeTrafficRouteViaProxy,
  isMapsProxyConfigured,
  searchPlacesViaProxy,
} from '../lib/google-maps-proxy.ts';
import { buildDubaiMetroResponse } from '../lib/dubai-metro-data.ts';
import {
  fetchJsonWithStatus,
  getCached,
  getIntelUsageSnapshot,
  incrementIntelUsage,
  setCached,
} from '../lib/intel-cache.ts';
import { buildWeatherVisual } from '../lib/visual-intelligence.ts';
import { fetchLiveTrainStatus } from '../lib/railcore.ts';
import { searchWikipediaVisualCard } from '../lib/wikipedia.ts';

export const intelligenceRouter = Router();

// Diagnostic status of external intelligence providers (never returns secret values)
intelligenceRouter.get('/intel/status', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    providers: {
      googleMapsProxy: isMapsProxyConfigured(),
      openMeteoWeather: true,
      dubaiMetroReference: true,
      dubaiMetroLiveFeed: Boolean(process.env['DUBAI_RTA_API_KEY']),
      liveFlights: Boolean(process.env['AIRLABS_API_KEY'] || process.env['AVIATIONSTACK_API_KEY']),
      tmdbMovies: Boolean(process.env['TMDB_API_KEY']),
      cinemaBookingLive: Boolean(process.env['CINEMA_API_KEY']),
      liveRailway: Boolean(
        process.env['RAILCORE_API_KEY'] ||
          process.env['INDIAN_RAIL_API_KEY'] ||
          process.env['RAPIDAPI_IRCTC_KEY'],
      ),
      wikipedia: true,
    },
    usage: getIntelUsageSnapshot(),
    timestamp: new Date().toISOString(),
  });
});

// 1. Google Maps Location Intelligence (Backend proxy only — NO Google Maps UI)
intelligenceRouter.get('/intel/location', async (req: Request, res: Response) => {
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
  const lat = req.query['lat'] !== undefined ? Number(req.query['lat']) : undefined;
  const lng = req.query['lng'] !== undefined ? Number(req.query['lng']) : undefined;
  const type = typeof req.query['type'] === 'string' ? req.query['type'].trim() : undefined;
  if (!q && !(Number.isFinite(lat) && Number.isFinite(lng) && type)) {
    res.status(400).json({ error: 'Provide a search query "q" or nearby lat/lng/type.' });
    return;
  }
  const result = await searchPlacesViaProxy({
    query: q || `${type} near ${lat},${lng}`,
    lat: Number.isFinite(lat) ? lat : undefined,
    lng: Number.isFinite(lng) ? lng : undefined,
    includedType: type || undefined,
  });
  res.status(result.quotaExceeded ? 429 : 200).json(result);
});

// 2. Dubai / Global Traffic & Route Intelligence (Google Routes API proxy — NO Google Maps UI)
const DUBAI_DEFAULT_CORRIDORS = [
  { origin: 'Dubai International Airport (DXB), Dubai', destination: 'Dubai Mall, Downtown Dubai' },
  { origin: 'Dubai Marina, Dubai', destination: 'Deira City Centre, Dubai' },
];

intelligenceRouter.get('/intel/traffic', async (req: Request, res: Response) => {
  const origin = typeof req.query['origin'] === 'string' ? req.query['origin'].trim() : '';
  const destination =
    typeof req.query['destination'] === 'string' ? req.query['destination'].trim() : '';
  const avoidTolls = req.query['avoidTolls'] === 'true';

  if (origin && destination) {
    const route = await computeTrafficRouteViaProxy({ origin, destination, avoidTolls });
    res.status(route.quotaExceeded ? 429 : 200).json(route);
    return;
  }

  // Default Dubai traffic corridor snapshot (1 primary corridor to conserve quota)
  const fallbackCorridor = DUBAI_DEFAULT_CORRIDORS[0];
  const primary = await computeTrafficRouteViaProxy({
    origin: origin || fallbackCorridor.origin,
    destination: destination || fallbackCorridor.destination,
    avoidTolls,
  });
  res.status(primary.quotaExceeded ? 429 : 200).json(primary);
});

// 3. Dubai Metro — Red Line & Green Line Intelligence
intelligenceRouter.get('/intel/dubai-metro', (req: Request, res: Response) => {
  incrementIntelUsage('dubai_metro');
  const from = typeof req.query['from'] === 'string' ? req.query['from'].trim() : undefined;
  const to = typeof req.query['to'] === 'string' ? req.query['to'].trim() : undefined;
  res.json(buildDubaiMetroResponse({ from, to }));
});

// 4. Flight Tracking & Airport Intelligence (DXB, DWC, international)
intelligenceRouter.get('/intel/flights', async (req: Request, res: Response) => {
  incrementIntelUsage('flights');
  const flight =
    typeof req.query['flight'] === 'string'
      ? req.query['flight'].trim().toUpperCase().replace(/\s+/g, '')
      : '';
  const airport =
    typeof req.query['airport'] === 'string'
      ? req.query['airport'].trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'DXB'
      : 'DXB';
  const direction = req.query['direction'] === 'arrival' ? 'arr_iata' : 'dep_iata';
  const airLabsKey = (process.env['AIRLABS_API_KEY'] || '').trim();
  const aviationStackKey = (process.env['AVIATIONSTACK_API_KEY'] || '').trim();
  const nowIso = new Date().toISOString();

  if (!airLabsKey && !aviationStackKey) {
    res.json({
      ok: true,
      dataMode: 'unavailable',
      airport,
      flight: flight || null,
      flights: [],
      notice: 'Live flight status is currently unavailable.',
      sourceLabel: 'Live Flight Status',
      updatedAt: nowIso,
    });
    return;
  }

  const cacheKey = flight
    ? `flights:single:${flight}`
    : `flights:airport:${airport}:${direction}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  if (airLabsKey) {
    if (flight) {
      if (!/^[A-Z0-9]{2,8}$/.test(flight)) {
        res.status(400).json({ ok: false, error: 'Invalid flight code format.' });
        return;
      }
      const url = `https://airlabs.co/api/v9/flight?flight_iata=${encodeURIComponent(flight)}&api_key=${encodeURIComponent(airLabsKey)}`;
      const result = await fetchJsonWithStatus<{
        response?: {
          airline_name?: string;
          airline_iata?: string;
          flight_iata?: string;
          dep_iata?: string;
          dep_city?: string;
          dep_name?: string;
          arr_iata?: string;
          arr_city?: string;
          arr_name?: string;
          dep_time?: string | null;
          dep_estimated?: string | null;
          dep_actual?: string | null;
          arr_time?: string | null;
          arr_estimated?: string | null;
          arr_actual?: string | null;
          dep_terminal?: string | null;
          dep_gate?: string | null;
          arr_terminal?: string | null;
          arr_gate?: string | null;
          arr_baggage?: string | null;
          dep_delayed?: number | null;
          arr_delayed?: number | null;
          delayed?: number | null;
          duration?: number | null;
          percent?: number | null;
          status?: string | null;
        } | null;
      }>(url, { timeoutMs: 7000 });

      if (!result.ok) {
        res.json({
          ok: false,
          dataMode: 'unavailable',
          airport,
          flight,
          flights: [],
          notice: 'Live flight status did not respond right now.',
          sourceLabel: 'Live Flight Status',
          updatedAt: nowIso,
        });
        return;
      }

      const f = result.data?.response;
      const statusText = (f?.status || 'scheduled').toUpperCase();
      const computedPercent =
        typeof f?.percent === 'number' && Number.isFinite(f.percent)
          ? Math.min(100, Math.max(0, Math.round(f.percent)))
          : statusText === 'LANDED'
            ? 100
            : statusText === 'ACTIVE' || statusText === 'EN-ROUTE'
              ? 50
              : 0;
      const flights =
        f && (f.flight_iata || f.dep_iata || f.arr_iata)
          ? [
              {
                flightNumber: f.flight_iata || flight,
                airline: f.airline_name || f.airline_iata || 'Airline',
                status: statusText,
                departureAirport: f.dep_iata || '—',
                arrivalAirport: f.arr_iata || '—',
                departureCity: f.dep_city || f.dep_name || f.dep_iata || undefined,
                arrivalCity: f.arr_city || f.arr_name || f.arr_iata || undefined,
                scheduledDeparture: f.dep_time ?? undefined,
                estimatedDeparture: f.dep_actual ?? f.dep_estimated ?? undefined,
                scheduledArrival: f.arr_time ?? undefined,
                estimatedArrival: f.arr_actual ?? f.arr_estimated ?? undefined,
                terminal: f.dep_terminal ?? undefined,
                gate: f.dep_gate ?? undefined,
                arrivalTerminal: f.arr_terminal ?? undefined,
                arrivalGate: f.arr_gate ?? undefined,
                baggageBelt: f.arr_baggage ?? undefined,
                progressPercent: computedPercent,
                durationMinutes: typeof f.duration === 'number' ? f.duration : null,
                delayMinutes: f.dep_delayed ?? f.arr_delayed ?? f.delayed ?? null,
              },
            ]
          : [];

      const payload = {
        ok: true,
        dataMode: flights.length > 0 ? 'live' : 'unavailable',
        airport,
        flight,
        flights,
        notice: flights.length > 0 ? undefined : 'No active flight record matched this flight code.',
        sourceLabel: 'Live Flight Status',
        updatedAt: nowIso,
      };
      setCached(cacheKey, payload, 3 * 60_000);
      res.json(payload);
      return;
    }

    const url = `https://airlabs.co/api/v9/schedules?${direction}=${encodeURIComponent(airport)}&api_key=${encodeURIComponent(airLabsKey)}`;
    const result = await fetchJsonWithStatus<{
      response?: Array<{
        airline_iata?: string;
        flight_iata?: string;
        dep_iata?: string;
        arr_iata?: string;
        dep_time?: string | null;
        dep_estimated?: string | null;
        dep_actual?: string | null;
        arr_time?: string | null;
        arr_estimated?: string | null;
        arr_actual?: string | null;
        dep_terminal?: string | null;
        dep_gate?: string | null;
        arr_terminal?: string | null;
        arr_gate?: string | null;
        dep_delayed?: number | null;
        arr_delayed?: number | null;
        delayed?: number | null;
        status?: string | null;
      }>;
    }>(url, { timeoutMs: 7000 });

    if (!result.ok || !Array.isArray(result.data?.response)) {
      res.json({
        ok: false,
        dataMode: 'unavailable',
        airport,
        flight: null,
        flights: [],
        notice: 'Airport schedules did not return data right now.',
        sourceLabel: 'Live Flight Status',
        updatedAt: nowIso,
      });
      return;
    }

    const flights = result.data.response.slice(0, 15).map((f) => {
      const statusText = (f.status || 'scheduled').toUpperCase();
      return {
        flightNumber: f.flight_iata || 'N/A',
        airline: f.airline_iata || 'Airline',
        status: statusText,
        departureAirport: f.dep_iata || '—',
        arrivalAirport: f.arr_iata || '—',
        scheduledDeparture: f.dep_time ?? undefined,
        estimatedDeparture: f.dep_actual ?? f.dep_estimated ?? undefined,
        scheduledArrival: f.arr_time ?? undefined,
        estimatedArrival: f.arr_actual ?? f.arr_estimated ?? undefined,
        terminal: direction === 'arr_iata' ? f.arr_terminal : f.dep_terminal,
        gate: direction === 'arr_iata' ? f.arr_gate : f.dep_gate,
        progressPercent: statusText === 'LANDED' ? 100 : statusText === 'ACTIVE' ? 50 : 0,
        delayMinutes: f.dep_delayed ?? f.arr_delayed ?? f.delayed ?? null,
      };
    });

    const payload = {
      ok: true,
      dataMode: flights.length > 0 ? 'live' : 'unavailable',
      airport,
      flight: null,
      flights,
      notice: flights.length > 0 ? undefined : 'No active flight schedules matched this airport.',
      sourceLabel: 'Live Flight Status',
      updatedAt: nowIso,
    };
    setCached(cacheKey, payload, 3 * 60_000);
    res.json(payload);
    return;
  }

  const url = flight
    ? `https://api.aviationstack.com/v1/flights?access_key=${encodeURIComponent(aviationStackKey)}&flight_iata=${encodeURIComponent(flight)}&limit=5`
    : `https://api.aviationstack.com/v1/flights?access_key=${encodeURIComponent(aviationStackKey)}&${direction}=${encodeURIComponent(airport)}&limit=10`;

  const result = await fetchJsonWithStatus<{
    data?: Array<{
      flight_status?: string;
      airline?: { name?: string };
      flight?: { iata?: string };
      departure?: { airport?: string; iata?: string; scheduled?: string; estimated?: string; terminal?: string; gate?: string; delay?: number | null };
      arrival?: { airport?: string; iata?: string; scheduled?: string; estimated?: string; terminal?: string; gate?: string; delay?: number | null };
    }>;
  }>(url, { timeoutMs: 7000 });

  if (!result.ok || !result.data?.data) {
    res.json({
      ok: false,
      dataMode: 'unavailable',
      airport,
      flight: flight || null,
      flights: [],
      notice: 'Live flight status did not return data right now.',
      sourceLabel: 'Live Flight Status',
      updatedAt: nowIso,
    });
    return;
  }

  const flights = result.data.data.map((f) => {
    const statusText = (f.flight_status || 'scheduled').toUpperCase();
    return {
      flightNumber: f.flight?.iata || flight || 'N/A',
      airline: f.airline?.name || 'Airline',
      status: statusText,
      departureAirport: f.departure?.iata || f.departure?.airport || '—',
      arrivalAirport: f.arrival?.iata || f.arrival?.airport || '—',
      scheduledDeparture: f.departure?.scheduled,
      scheduledArrival: f.arrival?.scheduled,
      terminal: direction === 'arr_iata' ? f.arrival?.terminal : f.departure?.terminal,
      gate: direction === 'arr_iata' ? f.arrival?.gate : f.departure?.gate,
      progressPercent: statusText === 'LANDED' ? 100 : statusText === 'ACTIVE' ? 50 : 0,
      delayMinutes: f.departure?.delay ?? f.arrival?.delay ?? null,
    };
  });

  const payload = {
    ok: true,
    dataMode: flights.length > 0 ? 'live' : 'unavailable',
    airport,
    flight: flight || null,
    flights,
    notice: flights.length > 0 ? undefined : 'No active flight records matched this query.',
    sourceLabel: 'Live Flight Status',
    updatedAt: nowIso,
  };
  setCached(cacheKey, payload, 2 * 60_000);
  res.json(payload);
});

// 5. Cinema & Movie Booking Intelligence (TMDB + Wikipedia; honest about live seats/booking)
intelligenceRouter.get('/intel/cinema', async (req: Request, res: Response) => {
  incrementIntelUsage('cinema');
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
  const region = typeof req.query['region'] === 'string' ? req.query['region'].trim().toUpperCase().slice(0, 2) : 'AE';
  const tmdbKey = (process.env['TMDB_API_KEY'] || '').trim();
  const hasBookingKey = Boolean(process.env['CINEMA_API_KEY']);
  const nowIso = new Date().toISOString();
  const bookingNotice = hasBookingKey
    ? 'Live cinema seating provider configured.'
    : 'Live theatre showtimes, ticket prices, and seat availability require an authorized cinema booking provider API (e.g. VOX/BookMyShow partner key). Showing verified movie catalogue only — seats are never fabricated.';

  if (tmdbKey) {
    const cacheKey = `cinema:tmdb:${region}:${q.toLowerCase()}`;
    const cached = getCached<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const url = q
      ? `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(q)}&include_adult=false`
      : `https://api.themoviedb.org/3/movie/now_playing?api_key=${encodeURIComponent(tmdbKey)}&region=${encodeURIComponent(region)}&page=1`;

    const tmdbRes = await fetchJsonWithStatus<{
      results?: Array<{
        id: number;
        title: string;
        release_date?: string;
        overview?: string;
        vote_average?: number;
        poster_path?: string | null;
      }>;
    }>(url, { timeoutMs: 6500 });

    if (tmdbRes.ok && tmdbRes.data?.results?.length) {
      const movies = tmdbRes.data.results.slice(0, 8).map((m) => ({
        id: String(m.id),
        title: m.title,
        year: (m.release_date || '').slice(0, 4),
        rating: typeof m.vote_average === 'number' && m.vote_average > 0 ? `${m.vote_average.toFixed(1)}/10` : undefined,
        overview: (m.overview || '').slice(0, 220),
        posterUrl: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
        sourceUrl: `https://www.themoviedb.org/movie/${m.id}`,
      }));
      const payload = {
        ok: true,
        dataMode: 'live',
        bookingAvailable: false,
        bookingNotice,
        region,
        query: q || 'Now Playing',
        movies,
        sourceLabel: 'TMDB Movie Database',
        updatedAt: nowIso,
      };
      setCached(cacheKey, payload, 10 * 60_000);
      res.json(payload);
      return;
    }
  }

  // Fallback to Wikipedia film reference when searching a specific movie
  if (q) {
    const wiki = (await searchWikipediaVisualCard(`${q} film`)) || (await searchWikipediaVisualCard(q));
    if (wiki) {
      res.json({
        ok: true,
        dataMode: 'reference',
        bookingAvailable: false,
        bookingNotice,
        region,
        query: q,
        movies: [
          {
            id: `wiki_${Date.now()}`,
            title: wiki.title,
            overview: wiki.summary,
            posterUrl: wiki.imageUrl,
            sourceUrl: wiki.sourceUrl,
          },
        ],
        sourceLabel: 'Wikipedia Film Reference',
        updatedAt: nowIso,
      });
      return;
    }
  }

  res.json({
    ok: true,
    dataMode: 'unavailable',
    bookingAvailable: false,
    bookingNotice: tmdbKey
      ? bookingNotice
      : 'Movie listings require TMDB_API_KEY on the server, and live theatre seat booking requires an authorized cinema provider key.',
    region,
    query: q || 'Now Playing',
    movies: [],
    sourceLabel: 'Cinema Intelligence (Unconfigured)',
    updatedAt: nowIso,
  });
});

// 6. Indian Railway Live Intelligence (no fabricated live status!)
intelligenceRouter.get('/intel/railway', async (req: Request, res: Response) => {
  incrementIntelUsage('indian_railway');
  const train =
    typeof req.query['train'] === 'string'
      ? req.query['train'].trim().replace(/\D/g, '').slice(0, 6)
      : '';
  const pnr =
    typeof req.query['pnr'] === 'string'
      ? req.query['pnr'].trim().replace(/\D/g, '').slice(0, 12)
      : '';
  const hasRailCoreKey = Boolean((process.env['RAILCORE_API_KEY'] || '').trim());
  const rapidKey = (process.env['RAPIDAPI_IRCTC_KEY'] || process.env['INDIAN_RAIL_API_KEY'] || '').trim();
  const nowIso = new Date().toISOString();

  // Primary live train tracking via RailCore (source strictly private!)
  if (!pnr && hasRailCoreKey && train) {
    const cacheKey = `rail:live:${train}`;
    const cached = getCached<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const result = await fetchLiveTrainStatus(train);
    if (!result.ok || !result.train) {
      res.json({
        ok: false,
        dataMode: 'unavailable',
        trainNumber: train,
        pnr: null,
        notice: result.notice || 'Unable to retrieve live train status right now.',
        sourceLabel: 'Live Train Status',
        updatedAt: nowIso,
      });
      return;
    }

    const payload = {
      ok: true,
      dataMode: 'live',
      trainNumber: result.train.trainNumber,
      pnr: null,
      live: result.train,
      sourceLabel: 'Live Train Status',
      updatedAt: nowIso,
    };
    setCached(cacheKey, payload, 90_000);
    res.json(payload);
    return;
  }

  if (pnr && !rapidKey) {
    res.json({
      ok: false,
      dataMode: 'unavailable',
      trainNumber: null,
      pnr,
      notice: 'PNR status is currently unavailable. Try checking live running status with a 5-digit train number.',
      sourceLabel: 'Live Train Status',
      updatedAt: nowIso,
    });
    return;
  }

  if (!rapidKey) {
    res.json({
      ok: true,
      dataMode: 'unavailable',
      trainNumber: train || null,
      pnr: pnr || null,
      notice: train
        ? 'Live train status is currently unavailable.'
        : 'Enter a 5-digit train number (e.g. 12625) to view live running status.',
      sourceLabel: 'Live Train Status',
      updatedAt: nowIso,
    });
    return;
  }

  const cacheKey = pnr ? `rail:pnr:${pnr}` : `rail:train:${train}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }

  const endpoint = pnr
    ? `https://irctc1.p.rapidapi.com/api/v3/getPNRStatus?pnrNumber=${encodeURIComponent(pnr)}`
    : `https://irctc1.p.rapidapi.com/api/v1/liveTrainStatus?trainNo=${encodeURIComponent(train)}&startDay=0`;

  const apiRes = await fetchJsonWithStatus<{ status?: boolean; message?: string; data?: Record<string, unknown> }>(
    endpoint,
    {
      timeoutMs: 8000,
      headers: {
        'X-RapidAPI-Key': rapidKey,
        'X-RapidAPI-Host': 'irctc1.p.rapidapi.com',
      },
    },
  );

  if (!apiRes.ok || !apiRes.data?.data) {
    res.json({
      ok: false,
      dataMode: 'unavailable',
      trainNumber: train || null,
      pnr: pnr || null,
      notice: 'Unable to retrieve live train status right now.',
      sourceLabel: 'Live Train Status',
      updatedAt: nowIso,
    });
    return;
  }

  const payload = {
    ok: true,
    dataMode: 'live',
    trainNumber: train || null,
    pnr: pnr || null,
    raw: apiRes.data.data,
    sourceLabel: 'Live Train Status',
    updatedAt: nowIso,
  };
  setCached(cacheKey, payload, 90_000);
  res.json(payload);
});

// 7. Enhanced Live Weather Intelligence (Open-Meteo: rain prob, UV, hourly, 7-day, sunrise/sunset)
intelligenceRouter.get('/intel/weather', async (req: Request, res: Response) => {
  incrementIntelUsage('weather');
  const location = typeof req.query['location'] === 'string' && req.query['location'].trim()
    ? req.query['location'].trim()
    : 'Dubai';
  const cacheKey = `weather:${location.toLowerCase()}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }
  const visual = await buildWeatherVisual({ location, liveDataEnabled: true });
  setCached(cacheKey, visual as unknown as Record<string, unknown>, 5 * 60_000);
  res.json(visual);
});

// 8. Wikipedia & AI Knowledge (Never opens manual browser!)
intelligenceRouter.get('/intel/knowledge', async (req: Request, res: Response) => {
  incrementIntelUsage('wikipedia');
  const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';
  if (!q || q.length < 2) {
    res.status(400).json({ error: 'Provide a knowledge topic query "q".' });
    return;
  }
  const cacheKey = `wiki:${q.toLowerCase()}`;
  const cached = getCached<Record<string, unknown>>(cacheKey);
  if (cached) {
    res.json(cached);
    return;
  }
  const card = await searchWikipediaVisualCard(q);
  if (!card) {
    res.status(404).json({ ok: false, error: 'No Wikipedia article found for that topic.' });
    return;
  }
  const payload = { ok: true, dataMode: 'reference', card, updatedAt: new Date().toISOString() };
  setCached(cacheKey, payload, 15 * 60_000);
  res.json(payload);
});
