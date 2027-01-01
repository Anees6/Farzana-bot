// Server-side proxy for Google Maps Platform Places API (New) and Routes API.
// No Google Maps UI is rendered; structured data is returned for custom cards.
// Per Maps Platform request guardrails: no auto-retry on HTTP 429, 403, or 400.

import {
  fetchJsonWithStatus,
  getCached,
  getLatchedError,
  incrementIntelUsage,
  latchError,
  setCached,
} from './intel-cache.ts';

function getMapsApiKey(): string {
  return (
    process.env['GOOGLE_MAPS_API_KEY'] ||
    process.env['VITE_GOOGLE_MAPS_API_KEY'] ||
    ''
  ).trim();
}

export function isMapsProxyConfigured(): boolean {
  return getMapsApiKey().length > 10;
}

export interface PlaceSummaryItem {
  id: string;
  name: string;
  address: string;
  category?: string;
  rating?: number;
  userRatingCount?: number;
  openNow?: boolean;
  priceLevel?: string;
  lat?: number;
  lng?: number;
  googleMapsUri?: string;
}

export interface RouteAlternativeSummary {
  label: string;
  distanceKm: number;
  durationMinutes: number;
  staticDurationMinutes: number;
  trafficDelayMinutes: number;
  congestionLevel: 'low' | 'moderate' | 'heavy' | 'severe';
  description?: string;
  tollNote?: string;
  routeLabels?: string[];
}

export interface LocationIntelResult {
  ok: boolean;
  dataMode: 'live' | 'unavailable';
  quotaExceeded?: boolean;
  error?: string;
  query: string;
  places: PlaceSummaryItem[];
  sourceLabel: string;
  sourceUrl: string;
  updatedAt: string;
}

export interface TrafficIntelResult {
  ok: boolean;
  dataMode: 'live' | 'unavailable';
  quotaExceeded?: boolean;
  error?: string;
  origin: string;
  destination: string;
  routes: RouteAlternativeSummary[];
  primaryCongestion?: 'low' | 'moderate' | 'heavy' | 'severe';
  incidentsNotice: string;
  sourceLabel: string;
  sourceUrl: string;
  updatedAt: string;
}

function classifyCongestion(durationSec: number, staticSec: number): 'low' | 'moderate' | 'heavy' | 'severe' {
  if (staticSec <= 0) return 'low';
  const ratio = durationSec / staticSec;
  if (ratio >= 1.55) return 'severe';
  if (ratio >= 1.28) return 'heavy';
  if (ratio >= 1.1) return 'moderate';
  return 'low';
}

function parseDurationSeconds(raw?: string): number {
  if (!raw) return 0;
  const match = raw.match(/^([\d.]+)s$/);
  return match ? Math.round(Number(match[1])) : 0;
}

function isQuotaStatus(status: number, errorText?: string): boolean {
  return (
    status === 429 ||
    Boolean(errorText && /RESOURCE_EXHAUSTED|quota|OVER_QUERY_LIMIT/i.test(errorText))
  );
}

export async function searchPlacesViaProxy(params: {
  query: string;
  lat?: number;
  lng?: number;
  radiusMeters?: number;
  includedType?: string;
  maxResults?: number;
}): Promise<LocationIntelResult> {
  const apiKey = getMapsApiKey();
  const nowIso = new Date().toISOString();
  const cleanQuery = params.query.trim().slice(0, 160);

  if (!apiKey) {
    return {
      ok: false,
      dataMode: 'unavailable',
      error: 'Google Maps API key is not configured on the server.',
      query: cleanQuery,
      places: [],
      sourceLabel: 'Google Places API (New) — Unconfigured',
      sourceUrl: 'https://developers.google.com/maps/documentation/places/web-service/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio',
      updatedAt: nowIso,
    };
  }

  const maxResults = Math.max(1, Math.min(8, params.maxResults ?? 6));
  const useNearby =
    typeof params.lat === 'number' &&
    typeof params.lng === 'number' &&
    Number.isFinite(params.lat) &&
    Number.isFinite(params.lng) &&
    Boolean(params.includedType);

  const cacheKey = useNearby
    ? `places:nearby:${params.lat!.toFixed(3)}:${params.lng!.toFixed(3)}:${params.includedType}:${maxResults}`
    : `places:text:${cleanQuery.toLowerCase()}:${maxResults}`;

  const latched = getLatchedError(cacheKey);
  if (latched) {
    return {
      ok: false,
      dataMode: 'unavailable',
      quotaExceeded: isQuotaStatus(latched.status, latched.message),
      error: latched.message,
      query: cleanQuery,
      places: [],
      sourceLabel: 'Google Places API (New)',
      sourceUrl: 'https://developers.google.com/maps/documentation/places/web-service/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio',
      updatedAt: nowIso,
    };
  }

  const cached = getCached<LocationIntelResult>(cacheKey);
  if (cached) return cached;

  incrementIntelUsage('google_places');

  const endpoint = useNearby
    ? 'https://places.googleapis.com/v1/places:searchNearby'
    : 'https://places.googleapis.com/v1/places:searchText';

  const body = useNearby
    ? {
        includedTypes: [params.includedType!],
        maxResultCount: maxResults,
        languageCode: 'en',
        locationRestriction: {
          circle: {
            center: { latitude: params.lat!, longitude: params.lng! },
            radius: Math.max(500, Math.min(25_000, params.radiusMeters ?? 5000)),
          },
        },
      }
    : {
        textQuery: cleanQuery,
        maxResultCount: maxResults,
        languageCode: 'en',
      };

  const res = await fetchJsonWithStatus<{
    places?: Array<{
      id?: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      primaryTypeDisplayName?: { text?: string };
      rating?: number;
      userRatingCount?: number;
      currentOpeningHours?: { openNow?: boolean };
      priceLevel?: string;
      location?: { latitude?: number; longitude?: number };
      googleMapsUri?: string;
    }>;
  }>(endpoint, {
    method: 'POST',
    timeoutMs: 7500,
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask':
        'places.id,places.displayName,places.formattedAddress,places.primaryTypeDisplayName,places.rating,places.userRatingCount,places.currentOpeningHours.openNow,places.priceLevel,places.location,places.googleMapsUri',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const quotaHit = isQuotaStatus(res.status, res.errorText);
    const msg = quotaHit
      ? 'Google Maps Platform quota reached for place search.'
      : res.status === 403
        ? 'Places API (New) access denied. Verify API enablement and key restrictions.'
        : res.status === 400
          ? 'Invalid place search request.'
          : 'Unable to load place information right now.';
    if (res.status === 429 || res.status === 403 || res.status === 400) {
      latchError(cacheKey, res.status, msg, 90_000);
    }
    return {
      ok: false,
      dataMode: 'unavailable',
      quotaExceeded: quotaHit,
      error: msg,
      query: cleanQuery,
      places: [],
      sourceLabel: 'Google Places API (New)',
      sourceUrl: 'https://developers.google.com/maps/documentation/places/web-service/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio',
      updatedAt: nowIso,
    };
  }

  const places: PlaceSummaryItem[] = (res.data?.places ?? []).map((p, idx) => ({
    id: p.id || `place_${idx}`,
    name: p.displayName?.text || 'Unnamed Place',
    address: p.formattedAddress || '',
    category: p.primaryTypeDisplayName?.text,
    rating: typeof p.rating === 'number' ? p.rating : undefined,
    userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
    openNow: p.currentOpeningHours?.openNow,
    priceLevel: p.priceLevel,
    lat: p.location?.latitude,
    lng: p.location?.longitude,
    googleMapsUri: p.googleMapsUri,
  }));

  const result: LocationIntelResult = {
    ok: true,
    dataMode: 'live',
    query: cleanQuery,
    places,
    sourceLabel: 'Google Places API (New)',
    sourceUrl: 'https://developers.google.com/maps/documentation/places/web-service/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio',
    updatedAt: nowIso,
  };

  setCached(cacheKey, result, 5 * 60_000);
  return result;
}

export async function computeTrafficRouteViaProxy(params: {
  origin: string;
  destination: string;
  travelMode?: 'DRIVE' | 'TRANSIT' | 'WALK' | 'TWO_WHEELER';
  avoidTolls?: boolean;
}): Promise<TrafficIntelResult> {
  const apiKey = getMapsApiKey();
  const nowIso = new Date().toISOString();
  const origin = params.origin.trim().slice(0, 160);
  const destination = params.destination.trim().slice(0, 160);
  const travelMode = params.travelMode || 'DRIVE';
  const incidentsNotice =
    'Routes API provides live traffic-aware ETA, distance, and alternatives where supported. Real-time accident/closure feeds require an authorized municipal or incident feed.';

  if (!apiKey) {
    return {
      ok: false,
      dataMode: 'unavailable',
      error: 'Google Maps API key is not configured on the server.',
      origin,
      destination,
      routes: [],
      incidentsNotice,
      sourceLabel: 'Google Routes API — Unconfigured',
      sourceUrl: 'https://developers.google.com/maps/documentation/routes/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio',
      updatedAt: nowIso,
    };
  }

  const cacheKey = `routes:${travelMode}:${origin.toLowerCase()}:${destination.toLowerCase()}:${params.avoidTolls ? 'nt' : 't'}`;
  const latched = getLatchedError(cacheKey);
  if (latched) {
    return {
      ok: false,
      dataMode: 'unavailable',
      quotaExceeded: isQuotaStatus(latched.status, latched.message),
      error: latched.message,
      origin,
      destination,
      routes: [],
      incidentsNotice,
      sourceLabel: 'Google Routes API',
      sourceUrl: 'https://developers.google.com/maps/documentation/routes/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio',
      updatedAt: nowIso,
    };
  }

  const cached = getCached<TrafficIntelResult>(cacheKey);
  if (cached) return cached;

  incrementIntelUsage('google_routes');

  const body: Record<string, unknown> = {
    origin: { address: origin },
    destination: { address: destination },
    travelMode,
    computeAlternativeRoutes: true,
    languageCode: 'en-US',
    units: 'METRIC',
  };

  if (travelMode === 'DRIVE' || travelMode === 'TWO_WHEELER') {
    body['routingPreference'] = 'TRAFFIC_AWARE_OPTIMAL';
    if (params.avoidTolls) {
      body['routeModifiers'] = { avoidTolls: true };
    }
  }

  const res = await fetchJsonWithStatus<{
    routes?: Array<{
      description?: string;
      distanceMeters?: number;
      duration?: string;
      staticDuration?: string;
      routeLabels?: string[];
      travelAdvisory?: {
        tollInfo?: {
          estimatedPrice?: Array<{ currencyCode?: string; units?: string }>;
        };
      };
    }>;
  }>('https://routes.googleapis.com/directions/v2:computeRoutes', {
    method: 'POST',
    timeoutMs: 8000,
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask':
        'routes.description,routes.distanceMeters,routes.duration,routes.staticDuration,routes.routeLabels,routes.travelAdvisory.tollInfo',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const quotaHit = isQuotaStatus(res.status, res.errorText);
    const msg = quotaHit
      ? 'Google Maps Platform quota reached for traffic routing.'
      : res.status === 403
        ? 'Routes API access denied. Verify API enablement and key restrictions.'
        : res.status === 400
          ? 'Could not compute route for those addresses.'
          : 'Unable to load traffic & route data right now.';
    if (res.status === 429 || res.status === 403 || res.status === 400) {
      latchError(cacheKey, res.status, msg, 90_000);
    }
    return {
      ok: false,
      dataMode: 'unavailable',
      quotaExceeded: quotaHit,
      error: msg,
      origin,
      destination,
      routes: [],
      incidentsNotice,
      sourceLabel: 'Google Routes API',
      sourceUrl: 'https://developers.google.com/maps/documentation/routes/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio',
      updatedAt: nowIso,
    };
  }

  const routes: RouteAlternativeSummary[] = (res.data?.routes ?? []).slice(0, 3).map((r, idx) => {
    const durationSec = parseDurationSeconds(r.duration);
    const staticSec = parseDurationSeconds(r.staticDuration) || durationSec;
    const delayMin = Math.max(0, Math.round((durationSec - staticSec) / 60));
    const tollPrices = r.travelAdvisory?.tollInfo?.estimatedPrice;
    const tollNote =
      tollPrices && tollPrices.length > 0
        ? `Toll est. ${tollPrices[0].currencyCode || ''} ${tollPrices[0].units || ''}`.trim()
        : undefined;
    return {
      label: idx === 0 ? 'Fastest Route' : `Alternative ${idx}`,
      distanceKm: Number(((r.distanceMeters ?? 0) / 1000).toFixed(1)),
      durationMinutes: Math.max(1, Math.round(durationSec / 60)),
      staticDurationMinutes: Math.max(1, Math.round(staticSec / 60)),
      trafficDelayMinutes: delayMin,
      congestionLevel: classifyCongestion(durationSec, staticSec),
      description: r.description || undefined,
      tollNote,
      routeLabels: r.routeLabels,
    };
  });

  const result: TrafficIntelResult = {
    ok: routes.length > 0,
    dataMode: routes.length > 0 ? 'live' : 'unavailable',
    origin,
    destination,
    routes,
    primaryCongestion: routes[0]?.congestionLevel,
    incidentsNotice,
    sourceLabel: 'Google Routes API (Traffic-Aware)',
    sourceUrl: 'https://developers.google.com/maps/documentation/routes/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio',
    updatedAt: nowIso,
    ...(routes.length === 0 ? { error: 'No route found between those locations.' } : {}),
  };

  setCached(cacheKey, result, 2 * 60_000);
  return result;
}
