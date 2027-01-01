import { searchWikipediaVisualCard } from './wikipedia.ts';
import {
  computeTrafficRouteViaProxy,
  searchPlacesViaProxy,
  type LocationIntelResult,
  type TrafficIntelResult,
} from './google-maps-proxy.ts';
import {
  buildDubaiMetroResponse,
  type DubaiMetroResponse,
} from './dubai-metro-data.ts';
import {
  fetchLiveTrainStatus,
  type NormalizedLiveTrainData,
} from './railcore.ts';

export type VisualKind =
  | 'currency'
  | 'weather'
  | 'flight'
  | 'datetime'
  | 'math'
  | 'chart'
  | 'medical'
  | 'science_diagram'
  | 'movie'
  | 'cinema'
  | 'location'
  | 'traffic'
  | 'dubai_metro'
  | 'railway'
  | 'flowchart'
  | 'timeline'
  | 'educational'
  | 'comparison_table'
  | 'data_table'
  | 'pdf'
  | 'zip'
  | 'file'
  | 'image_studio';

export interface VisualSeriesPoint {
  label: string;
  value: number;
  secondary?: number;
}

export interface UniversalVisualPayload {
  id: string;
  kind: VisualKind;
  topic: string;
  title: string;
  subtitle: string;
  summary: string;
  imageUrl?: string | null;
  sourceLabel: string;
  sourceUrl?: string | null;
  dataMode: 'live' | 'scheduled' | 'reference' | 'calculated' | 'unavailable';
  quotaExceeded?: boolean;
  updatedAt: string;
  disclaimer?: string | null;
  facts?: Array<{ label: string; value: string }>;
  steps?: string[];
  chart?: {
    chartType: 'bar' | 'line' | 'area' | 'pie';
    unit?: string;
    primaryLabel: string;
    secondaryLabel?: string;
    data: VisualSeriesPoint[];
  };
  currency?: {
    fromCode: string;
    fromName: string;
    fromSymbol: string;
    fromFlag: string;
    toCode: string;
    toName: string;
    toSymbol: string;
    toFlag: string;
    amount: number;
    convertedAmount: number;
    rate: number;
  };
  weather?: {
    locationName: string;
    temperatureC: number;
    feelsLikeC: number;
    humidityPct: number;
    windKmh: number;
    condition: string;
    uvIndex?: number | null;
    rainProbabilityPct?: number | null;
    sunrise?: string | null;
    sunset?: string | null;
    hourly?: Array<{
      time: string;
      tempC: number;
      rainProbPct: number;
      condition: string;
    }>;
    daily?: Array<{
      date: string;
      minC: number;
      maxC: number;
      rainProbPct: number;
      uvMax?: number | null;
      condition: string;
      sunrise?: string;
      sunset?: string;
    }>;
  };
  flight?: {
    flightNumber: string;
    airline?: string;
    departureAirport?: string;
    arrivalAirport?: string;
    departureCity?: string;
    arrivalCity?: string;
    scheduledDeparture?: string;
    estimatedDeparture?: string;
    actualDeparture?: string;
    scheduledArrival?: string;
    estimatedArrival?: string;
    delayMinutes?: number | null;
    progressPercent?: number | null;
    durationMinutes?: number | null;
    status: string;
    terminal?: string;
    gate?: string;
    arrivalTerminal?: string;
    arrivalGate?: string;
    baggageBelt?: string;
    aircraft?: string;
    isLiveStatus: boolean;
    airportCode?: string;
    direction?: 'departure' | 'arrival';
    board?: Array<{
      flightNumber: string;
      airline: string;
      status: string;
      departureAirport: string;
      arrivalAirport: string;
      departureCity?: string;
      arrivalCity?: string;
      scheduledDeparture?: string;
      estimatedDeparture?: string;
      scheduledArrival?: string;
      estimatedArrival?: string;
      terminal?: string;
      gate?: string;
      arrivalTerminal?: string;
      arrivalGate?: string;
      baggageBelt?: string;
      progressPercent?: number | null;
      delayMinutes?: number | null;
    }>;
  };
  location?: LocationIntelResult;
  traffic?: TrafficIntelResult;
  dubaiMetro?: DubaiMetroResponse;
  railway?: {
    ok: boolean;
    dataMode: 'live' | 'unavailable';
    trainNumber?: string | null;
    pnr?: string | null;
    notice?: string;
    live?: NormalizedLiveTrainData;
    raw?: Record<string, unknown>;
  };
  cinema?: {
    ok: boolean;
    dataMode: 'live' | 'reference' | 'unavailable';
    region: string;
    query: string;
    bookingAvailable: boolean;
    bookingNotice: string;
    movies: Array<{
      id: string;
      title: string;
      year?: string;
      rating?: string;
      overview: string;
      posterUrl?: string | null;
      sourceUrl?: string | null;
    }>;
  };
  clocks?: Array<{
    city: string;
    zone: string;
    time: string;
    date: string;
    weekday: string;
    offsetLabel: string;
  }>;
  math?: {
    expression: string;
    result: string;
    formula?: string;
  };
  movie?: {
    year?: string;
    director?: string;
    cast?: string[];
    genre?: string;
    runtime?: string;
    rating?: string;
    ratingSource?: string;
    trailerUrl?: string | null;
  };
  diagramKey?:
    | 'solar_system'
    | 'atom'
    | 'cell'
    | 'water_cycle'
    | 'human_heart'
    | 'human_body'
    | 'world_route'
    | null;
  timeline?: Array<{ period: string; event: string }>;
  table?: {
    caption?: string;
    headers: string[];
    rows: string[][];
  };
  highlights?: Array<{
    title: string;
    text: string;
    tone?: 'info' | 'tip' | 'warning' | 'success';
  }>;
  fileCard?: {
    id: string;
    filename: string;
    format: string;
    mimeType: string;
    category: string;
    sizeBytes: number;
    pageCount?: number | null;
    fileCount?: number | null;
    downloadUrl: string;
    previewUrl?: string | null;
    expiresAt?: string;
    title?: string;
    subtitle?: string;
    entries?: Array<{ name: string; sizeBytes: number }>;
  };
  imageStudio?: {
    initialPrompt?: string;
    initialMode?: 'generate' | 'edit';
  };
}

const CURRENCY_META: Record<string, { name: string; symbol: string; flag: string }> = {
  USD: { name: 'US Dollar', symbol: '$', flag: '🇺🇸' },
  INR: { name: 'Indian Rupee', symbol: '₹', flag: '🇮🇳' },
  AED: { name: 'UAE Dirham', symbol: 'د.إ', flag: '🇦🇪' },
  SAR: { name: 'Saudi Riyal', symbol: '﷼', flag: '🇸🇦' },
  QAR: { name: 'Qatari Riyal', symbol: '﷼', flag: '🇶🇦' },
  KWD: { name: 'Kuwaiti Dinar', symbol: 'KD', flag: '🇰🇼' },
  OMR: { name: 'Omani Rial', symbol: 'OMR', flag: '🇴🇲' },
  BHD: { name: 'Bahraini Dinar', symbol: 'BD', flag: '🇧🇭' },
  EUR: { name: 'Euro', symbol: '€', flag: '🇪🇺' },
  GBP: { name: 'British Pound', symbol: '£', flag: '🇬🇧' },
  JPY: { name: 'Japanese Yen', symbol: '¥', flag: '🇯🇵' },
  CNY: { name: 'Chinese Yuan', symbol: '¥', flag: '🇨🇳' },
  SGD: { name: 'Singapore Dollar', symbol: 'S$', flag: '🇸🇬' },
  MYR: { name: 'Malaysian Ringgit', symbol: 'RM', flag: '🇲🇾' },
  CAD: { name: 'Canadian Dollar', symbol: 'C$', flag: '🇨🇦' },
  AUD: { name: 'Australian Dollar', symbol: 'A$', flag: '🇦🇺' },
  CHF: { name: 'Swiss Franc', symbol: 'CHF', flag: '🇨🇭' },
  PKR: { name: 'Pakistani Rupee', symbol: 'Rs', flag: '🇵🇰' },
  BDT: { name: 'Bangladeshi Taka', symbol: '৳', flag: '🇧🇩' },
  LKR: { name: 'Sri Lankan Rupee', symbol: 'Rs', flag: '🇱🇰' },
  THB: { name: 'Thai Baht', symbol: '฿', flag: '🇹🇭' },
  KRW: { name: 'South Korean Won', symbol: '₩', flag: '🇰🇷' },
  RUB: { name: 'Russian Ruble', symbol: '₽', flag: '🇷🇺' },
  TRY: { name: 'Turkish Lira', symbol: '₺', flag: '🇹🇷' },
};

const WEATHER_CODE_LABELS: Record<number, string> = {
  0: 'Clear Sky',
  1: 'Mainly Clear',
  2: 'Partly Cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Rime Fog',
  51: 'Light Drizzle',
  53: 'Moderate Drizzle',
  55: 'Dense Drizzle',
  61: 'Light Rain',
  63: 'Moderate Rain',
  65: 'Heavy Rain',
  71: 'Light Snow',
  73: 'Moderate Snow',
  75: 'Heavy Snow',
  80: 'Rain Showers',
  81: 'Heavy Showers',
  82: 'Violent Showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm & Hail',
};

function makeId(kind: string): string {
  return `vis_${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 5500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'FarsanaVoiceAssistant/1.0' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function normalizeCurrencyCode(raw: string | undefined, fallback: string): string {
  const cleaned = (raw || '').trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(cleaned)) return cleaned;
  const aliases: Record<string, string> = {
    DOLLAR: 'USD',
    RUPEE: 'INR',
    RUPEES: 'INR',
    DIRHAM: 'AED',
    RIYAL: 'SAR',
    EURO: 'EUR',
    POUND: 'GBP',
    DINAR: 'KWD',
    YEN: 'JPY',
  };
  return aliases[cleaned] || fallback;
}

export async function buildCurrencyVisual(params: {
  amount?: number;
  fromCurrency?: string;
  toCurrency?: string;
  liveDataEnabled?: boolean;
}): Promise<UniversalVisualPayload> {
  const fromCode = normalizeCurrencyCode(params.fromCurrency, 'USD');
  const toCode = normalizeCurrencyCode(params.toCurrency, 'INR');
  const amount =
    typeof params.amount === 'number' && Number.isFinite(params.amount) && params.amount > 0
      ? params.amount
      : 100;
  const fromMeta = CURRENCY_META[fromCode] || { name: fromCode, symbol: fromCode, flag: '💱' };
  const toMeta = CURRENCY_META[toCode] || { name: toCode, symbol: toCode, flag: '💱' };

  if (params.liveDataEnabled === false) {
    return {
      id: makeId('currency'),
      kind: 'currency',
      topic: `${amount} ${fromCode} to ${toCode}`,
      title: `${fromCode} → ${toCode} Conversion`,
      subtitle: 'Live data integration disabled',
      summary: 'Live exchange-rate fetching is currently turned off by the administrator.',
      sourceLabel: 'Admin Live Data Setting',
      dataMode: 'unavailable',
      updatedAt: new Date().toISOString(),
    };
  }

  const rateJson = await fetchJsonWithTimeout<{
    result?: string;
    time_last_update_utc?: string;
    rates?: Record<string, number>;
  }>(`https://open.er-api.com/v6/latest/${encodeURIComponent(fromCode)}`);

  const rate = rateJson?.rates?.[toCode];
  if (typeof rate !== 'number' || !Number.isFinite(rate)) {
    return {
      id: makeId('currency'),
      kind: 'currency',
      topic: `${amount} ${fromCode} to ${toCode}`,
      title: `${fromCode} → ${toCode}`,
      subtitle: 'Live rate temporarily unavailable',
      summary: `Could not retrieve a verified live exchange rate for ${fromCode} to ${toCode} right now.`,
      sourceLabel: 'ExchangeRate-API (unavailable)',
      dataMode: 'unavailable',
      updatedAt: new Date().toISOString(),
    };
  }

  const convertedAmount = Number((amount * rate).toFixed(2));
  const updatedAt = rateJson?.time_last_update_utc
    ? new Date(rateJson.time_last_update_utc).toISOString()
    : new Date().toISOString();

  // Attempt real 7-day historical trend via Frankfurter API (only render chart if real data returns)
  let chart: UniversalVisualPayload['chart'];
  try {
    const end = new Date();
    const start = new Date(end.getTime() - 10 * 24 * 60 * 60 * 1000);
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    const hist = await fetchJsonWithTimeout<{
      rates?: Record<string, Record<string, number>>;
    }>(
      `https://api.frankfurter.app/${fmt(start)}..${fmt(end)}?from=${encodeURIComponent(fromCode)}&to=${encodeURIComponent(toCode)}`,
      3800,
    );
    if (hist?.rates) {
      const points = Object.entries(hist.rates)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([dateStr, obj]) => ({
          label: dateStr.slice(5),
          value: Number((obj[toCode] ?? 0).toFixed(3)),
        }))
        .filter((p) => p.value > 0);
      if (points.length >= 2) {
        chart = {
          chartType: 'line',
          unit: toCode,
          primaryLabel: `1 ${fromCode} in ${toCode}`,
          data: points,
        };
      }
    }
  } catch {
    // No historical chart if Frankfurter does not cover this currency pair
  }

  return {
    id: makeId('currency'),
    kind: 'currency',
    topic: `${amount} ${fromCode} to ${toCode}`,
    title: `${fromMeta.flag} ${amount.toLocaleString('en-IN')} ${fromCode} = ${toMeta.flag} ${convertedAmount.toLocaleString('en-IN')} ${toCode}`,
    subtitle: `Live Rate · 1 ${fromCode} = ${rate.toFixed(4)} ${toCode}`,
    summary: `${fromMeta.symbol}${amount.toLocaleString('en-IN')} ${fromMeta.name} converts to ${toMeta.symbol}${convertedAmount.toLocaleString('en-IN')} ${toMeta.name} at the verified exchange rate.`,
    sourceLabel: 'ExchangeRate-API (open.er-api.com)',
    sourceUrl: 'https://open.er-api.com',
    dataMode: 'live',
    updatedAt,
    currency: {
      fromCode,
      fromName: fromMeta.name,
      fromSymbol: fromMeta.symbol,
      fromFlag: fromMeta.flag,
      toCode,
      toName: toMeta.name,
      toSymbol: toMeta.symbol,
      toFlag: toMeta.flag,
      amount,
      convertedAmount,
      rate,
    },
    chart,
    facts: [
      { label: 'Original Amount', value: `${fromMeta.symbol}${amount.toLocaleString('en-IN')} ${fromCode}` },
      { label: 'Converted Amount', value: `${toMeta.symbol}${convertedAmount.toLocaleString('en-IN')} ${toCode}` },
      { label: 'Exchange Rate', value: `1 ${fromCode} = ${rate.toFixed(4)} ${toCode}` },
      { label: 'Inverse Rate', value: `1 ${toCode} = ${(1 / rate).toFixed(5)} ${fromCode}` },
    ],
  };
}

export async function buildWeatherVisual(params: {
  location?: string;
  liveDataEnabled?: boolean;
}): Promise<UniversalVisualPayload> {
  const query = (params.location || 'Kozhikode').trim();
  if (params.liveDataEnabled === false) {
    return {
      id: makeId('weather'),
      kind: 'weather',
      topic: query,
      title: `Weather · ${query}`,
      subtitle: 'Live data disabled',
      summary: 'Live weather updates are disabled by the administrator.',
      sourceLabel: 'Admin Live Data Setting',
      dataMode: 'unavailable',
      updatedAt: new Date().toISOString(),
    };
  }

  const geo = await fetchJsonWithTimeout<{
    results?: Array<{
      name: string;
      country?: string;
      admin1?: string;
      latitude: number;
      longitude: number;
      timezone?: string;
    }>;
  }>(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=1&language=en&format=json`,
  );

  const place = geo?.results?.[0];
  if (!place) {
    return {
      id: makeId('weather'),
      kind: 'weather',
      topic: query,
      title: `Weather · ${query}`,
      subtitle: 'Location not found',
      summary: `Could not locate "${query}" for a verified live weather reading.`,
      sourceLabel: 'Open-Meteo Geocoding',
      dataMode: 'unavailable',
      updatedAt: new Date().toISOString(),
    };
  }

  const forecast = await fetchJsonWithTimeout<{
    current?: {
      time?: string;
      temperature_2m: number;
      relative_humidity_2m: number;
      apparent_temperature: number;
      wind_speed_10m: number;
      weather_code: number;
      uv_index?: number;
    };
    hourly?: {
      time: string[];
      temperature_2m: number[];
      precipitation_probability: number[];
      weather_code: number[];
    };
    daily?: {
      time: string[];
      weather_code?: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max?: number[];
      uv_index_max?: number[];
      sunrise?: string[];
      sunset?: string[];
    };
  }>(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code,uv_index&hourly=temperature_2m,precipitation_probability,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset&timezone=auto&forecast_days=7`,
    6500,
  );

  if (!forecast?.current) {
    return {
      id: makeId('weather'),
      kind: 'weather',
      topic: query,
      title: `Weather · ${place.name}`,
      subtitle: 'Live forecast unavailable',
      summary: `Live weather data for ${place.name} could not be fetched right now.`,
      sourceLabel: 'Open-Meteo (unavailable)',
      dataMode: 'unavailable',
      updatedAt: new Date().toISOString(),
    };
  }

  const condition = WEATHER_CODE_LABELS[forecast.current.weather_code] || 'Current Conditions';
  const locationName = [place.name, place.admin1, place.country].filter(Boolean).join(', ');
  const chartData: VisualSeriesPoint[] =
    forecast.daily?.time?.map((d, idx) => ({
      label: d.slice(5),
      value: Math.round(forecast.daily!.temperature_2m_max[idx] ?? 0),
      secondary: Math.round(forecast.daily!.temperature_2m_min[idx] ?? 0),
    })) || [];

  const currentHourKey = (forecast.current.time || '').slice(0, 13);
  const startHourIdx = Math.max(
    0,
    forecast.hourly?.time?.findIndex((t) => t.slice(0, 13) >= currentHourKey) ?? 0,
  );
  const hourly =
    forecast.hourly?.time?.slice(startHourIdx, startHourIdx + 12).map((t, i) => {
      const idx = startHourIdx + i;
      return {
        time: t.slice(11, 16),
        tempC: Math.round(forecast.hourly!.temperature_2m[idx] ?? 0),
        rainProbPct: Math.round(forecast.hourly!.precipitation_probability[idx] ?? 0),
        condition: WEATHER_CODE_LABELS[forecast.hourly!.weather_code[idx]] || 'Clear',
      };
    }) || [];

  const daily =
    forecast.daily?.time?.map((d, idx) => ({
      date: d,
      maxC: Math.round(forecast.daily!.temperature_2m_max[idx] ?? 0),
      minC: Math.round(forecast.daily!.temperature_2m_min[idx] ?? 0),
      rainProbPct: Math.round(forecast.daily!.precipitation_probability_max?.[idx] ?? 0),
      uvMax:
        typeof forecast.daily!.uv_index_max?.[idx] === 'number'
          ? Number(forecast.daily!.uv_index_max[idx].toFixed(1))
          : null,
      condition:
        WEATHER_CODE_LABELS[forecast.daily!.weather_code?.[idx] ?? forecast.current!.weather_code] ||
        'Fair',
      sunrise: forecast.daily!.sunrise?.[idx]?.slice(11, 16),
      sunset: forecast.daily!.sunset?.[idx]?.slice(11, 16),
    })) || [];

  const rainProbabilityPct =
    hourly[0]?.rainProbPct ?? daily[0]?.rainProbPct ?? null;
  const uvIndex =
    typeof forecast.current.uv_index === 'number'
      ? Number(forecast.current.uv_index.toFixed(1))
      : daily[0]?.uvMax ?? null;
  const sunrise = daily[0]?.sunrise || null;
  const sunset = daily[0]?.sunset || null;

  return {
    id: makeId('weather'),
    kind: 'weather',
    topic: locationName,
    title: `${place.name} · ${Math.round(forecast.current.temperature_2m)}°C`,
    subtitle: `${condition} · ${place.country || ''}`,
    summary: `Currently ${Math.round(forecast.current.temperature_2m)}°C in ${locationName} (feels like ${Math.round(forecast.current.apparent_temperature)}°C), humidity ${forecast.current.relative_humidity_2m}%, wind ${Math.round(forecast.current.wind_speed_10m)} km/h${rainProbabilityPct !== null ? `, rain chance ${rainProbabilityPct}%` : ''}${uvIndex !== null ? `, UV ${uvIndex}` : ''}.`,
    sourceLabel: 'Open-Meteo Live Weather',
    sourceUrl: 'https://open-meteo.com',
    dataMode: 'live',
    updatedAt: new Date().toISOString(),
    weather: {
      locationName,
      temperatureC: Math.round(forecast.current.temperature_2m),
      feelsLikeC: Math.round(forecast.current.apparent_temperature),
      humidityPct: forecast.current.relative_humidity_2m,
      windKmh: Math.round(forecast.current.wind_speed_10m),
      condition,
      uvIndex,
      rainProbabilityPct,
      sunrise,
      sunset,
      hourly,
      daily,
    },
    chart:
      chartData.length >= 2
        ? {
            chartType: 'area',
            unit: '°C',
            primaryLabel: 'Max °C',
            secondaryLabel: 'Min °C',
            data: chartData,
          }
        : undefined,
    facts: [
      { label: 'Feels Like', value: `${Math.round(forecast.current.apparent_temperature)}°C` },
      { label: 'Rain Prob.', value: rainProbabilityPct !== null ? `${rainProbabilityPct}%` : '—' },
      { label: 'UV Index', value: uvIndex !== null ? `${uvIndex}` : '—' },
      { label: 'Humidity', value: `${forecast.current.relative_humidity_2m}%` },
      { label: 'Wind', value: `${Math.round(forecast.current.wind_speed_10m)} km/h` },
      ...(sunrise && sunset ? [{ label: 'Sun', value: `↑ ${sunrise} · ↓ ${sunset}` }] : []),
    ],
  };
}

export async function buildFlightVisual(params: {
  flightNumber?: string;
  airline?: string;
  departureAirport?: string;
  arrivalAirport?: string;
  liveDataEnabled?: boolean;
}): Promise<UniversalVisualPayload> {
  const flightNumber = (params.flightNumber || '').trim().toUpperCase().replace(/\s+/g, '');
  const airLabsKey = (process.env['AIRLABS_API_KEY'] || '').trim();
  const aviationStackKey = (process.env['AVIATIONSTACK_API_KEY'] || '').trim();

  if (params.liveDataEnabled !== false && airLabsKey && /^[A-Z0-9]{2,8}$/.test(flightNumber)) {
    const data = await fetchJsonWithTimeout<{
      response?: {
        airline_name?: string;
        airline_iata?: string;
        flight_iata?: string;
        dep_iata?: string;
        dep_name?: string;
        dep_city?: string;
        dep_terminal?: string | null;
        dep_gate?: string | null;
        dep_time?: string | null;
        dep_estimated?: string | null;
        dep_actual?: string | null;
        dep_delayed?: number | null;
        arr_iata?: string;
        arr_name?: string;
        arr_city?: string;
        arr_terminal?: string | null;
        arr_gate?: string | null;
        arr_baggage?: string | null;
        arr_time?: string | null;
        arr_estimated?: string | null;
        arr_actual?: string | null;
        arr_delayed?: number | null;
        delayed?: number | null;
        status?: string | null;
        duration?: number | null;
        percent?: number | null;
        aircraft_icao?: string | null;
        reg_number?: string | null;
      } | null;
      error?: { message?: string };
    }>(
      `https://airlabs.co/api/v9/flight?flight_iata=${encodeURIComponent(flightNumber)}&api_key=${encodeURIComponent(airLabsKey)}`,
      7000,
    );

    const f = data?.response;
    if (f && (f.dep_iata || f.arr_iata || f.flight_iata)) {
      const code = f.flight_iata || flightNumber;
      const statusText = (f.status || 'scheduled').toUpperCase();
      const delayMin = f.dep_delayed ?? f.arr_delayed ?? f.delayed ?? null;
      const depCode = f.dep_iata || f.dep_name || 'DEP';
      const arrCode = f.arr_iata || f.arr_name || 'ARR';
      const airline = f.airline_name || f.airline_iata || params.airline || 'Airline';
      const computedPercent =
        typeof f.percent === 'number' && Number.isFinite(f.percent)
          ? Math.min(100, Math.max(0, Math.round(f.percent)))
          : statusText === 'LANDED'
            ? 100
            : statusText === 'ACTIVE' || statusText === 'EN-ROUTE'
              ? 50
              : 0;
      return {
        id: makeId('flight'),
        kind: 'flight',
        topic: `Flight ${code}`,
        title: `Flight ${code}`,
        subtitle: `${airline} · Live Status`,
        summary: `${depCode} (${f.dep_city || f.dep_name || depCode}) → ${arrCode} (${f.arr_city || f.arr_name || arrCode}) · ${statusText} · ${computedPercent}% complete${delayMin && delayMin > 0 ? ` · Delayed ${delayMin} min` : ''}.`,
        sourceLabel: 'Live Flight Status',
        dataMode: 'live',
        updatedAt: new Date().toISOString(),
        diagramKey: 'world_route',
        flight: {
          flightNumber: code,
          airline,
          departureAirport: depCode,
          arrivalAirport: arrCode,
          departureCity: f.dep_city || f.dep_name || depCode,
          arrivalCity: f.arr_city || f.arr_name || arrCode,
          scheduledDeparture: f.dep_time ?? undefined,
          estimatedDeparture: f.dep_estimated ?? undefined,
          actualDeparture: f.dep_actual ?? f.dep_estimated ?? undefined,
          scheduledArrival: f.arr_time ?? undefined,
          estimatedArrival: f.arr_estimated ?? f.arr_actual ?? undefined,
          delayMinutes: delayMin,
          progressPercent: computedPercent,
          durationMinutes: typeof f.duration === 'number' ? f.duration : null,
          status: statusText,
          terminal: f.dep_terminal ?? undefined,
          gate: f.dep_gate ?? undefined,
          arrivalTerminal: f.arr_terminal ?? undefined,
          arrivalGate: f.arr_gate ?? undefined,
          baggageBelt: f.arr_baggage ?? undefined,
          aircraft: f.aircraft_icao || f.reg_number || undefined,
          isLiveStatus: true,
        },
        facts: [
          { label: 'Status', value: statusText },
          { label: 'Progress', value: `${computedPercent}%` },
          { label: 'Route', value: `${depCode} → ${arrCode}` },
          { label: 'Departure', value: f.dep_actual || f.dep_estimated || f.dep_time || '—' },
          { label: 'Arrival', value: f.arr_actual || f.arr_estimated || f.arr_time || '—' },
          {
            label: 'Terminal / Gate',
            value: `${f.dep_terminal || '—'} / ${f.dep_gate || '—'}`,
          },
          {
            label: 'Delay',
            value: delayMin && delayMin > 0 ? `${delayMin} min` : 'On time',
          },
          ...(f.arr_baggage ? [{ label: 'Baggage Belt', value: f.arr_baggage }] : []),
        ],
      };
    }
  }

  if (params.liveDataEnabled !== false && aviationStackKey && /^[A-Z0-9]{2,8}$/.test(flightNumber)) {
    const data = await fetchJsonWithTimeout<{
      data?: Array<{
        flight_status?: string;
        airline?: { name?: string };
        departure?: {
          airport?: string;
          iata?: string;
          scheduled?: string;
          actual?: string;
          terminal?: string;
          gate?: string;
          delay?: number | null;
        };
        arrival?: {
          airport?: string;
          iata?: string;
          scheduled?: string;
          actual?: string;
          terminal?: string;
          gate?: string;
          delay?: number | null;
        };
        aircraft?: { iata?: string; registration?: string };
      }>;
    }>(
      `http://api.aviationstack.com/v1/flights?access_key=${encodeURIComponent(aviationStackKey)}&flight_iata=${encodeURIComponent(flightNumber)}&limit=1`,
      6000,
    );

    const f = data?.data?.[0];
    if (f) {
      const statusText = (f.flight_status || 'scheduled').toUpperCase();
      const computedPercent =
        statusText === 'LANDED' ? 100 : statusText === 'ACTIVE' ? 50 : 0;
      return {
        id: makeId('flight'),
        kind: 'flight',
        topic: `Flight ${flightNumber}`,
        title: `Flight ${flightNumber}`,
        subtitle: `${f.airline?.name || 'Airline'} · Live Status`,
        summary: `${f.departure?.iata || f.departure?.airport || 'DEP'} → ${f.arrival?.iata || f.arrival?.airport || 'ARR'} · Status: ${statusText}.`,
        sourceLabel: 'Live Flight Status',
        dataMode: 'live',
        updatedAt: new Date().toISOString(),
        diagramKey: 'world_route',
        flight: {
          flightNumber,
          airline: f.airline?.name,
          departureAirport: f.departure?.iata || f.departure?.airport,
          arrivalAirport: f.arrival?.iata || f.arrival?.airport,
          scheduledDeparture: f.departure?.scheduled,
          actualDeparture: f.departure?.actual,
          scheduledArrival: f.arrival?.scheduled,
          delayMinutes: f.departure?.delay ?? f.arrival?.delay ?? null,
          progressPercent: computedPercent,
          status: statusText,
          terminal: f.departure?.terminal,
          gate: f.departure?.gate,
          aircraft: f.aircraft?.iata || f.aircraft?.registration,
          isLiveStatus: true,
        },
        facts: [
          { label: 'Status', value: statusText },
          { label: 'Route', value: `${f.departure?.iata || '—'} → ${f.arrival?.iata || '—'}` },
          { label: 'Terminal / Gate', value: `${f.departure?.terminal || '—'} / ${f.departure?.gate || '—'}` },
          { label: 'Delay', value: f.departure?.delay ? `${f.departure.delay} min` : 'On time / N/A' },
        ],
      };
    }
  }

  const hasAnyKey = Boolean(airLabsKey || aviationStackKey);
  return {
    id: makeId('flight'),
    kind: 'flight',
    topic: flightNumber ? `Flight ${flightNumber}` : 'Flight Status',
    title: flightNumber ? `Flight ${flightNumber}` : 'Flight Status Lookup',
    subtitle: hasAnyKey ? 'No active flight found' : 'Live status unavailable',
    summary: hasAnyKey
      ? `No active live flight record was returned for ${flightNumber || 'that flight number'} right now. Live delays, terminals, and gates are not estimated.`
      : 'Live flight status is currently unavailable. Showing route reference only.',
    sourceLabel: 'Live Flight Status',
    dataMode: 'unavailable',
    updatedAt: new Date().toISOString(),
    diagramKey: 'world_route',
    flight: {
      flightNumber: flightNumber || 'N/A',
      airline: params.airline,
      departureAirport: params.departureAirport || 'DEP',
      arrivalAirport: params.arrivalAirport || 'ARR',
      status: 'LIVE DATA UNAVAILABLE',
      progressPercent: null,
      isLiveStatus: false,
    },
    facts: [
      { label: 'Flight', value: flightNumber || 'Not specified' },
      { label: 'Mode', value: hasAnyKey ? 'No active record right now' : 'Currently unavailable' },
      ...(params.departureAirport && params.arrivalAirport
        ? [{ label: 'Requested Route', value: `${params.departureAirport} → ${params.arrivalAirport}` }]
        : []),
    ],
  };
}

const DEFAULT_WORLD_CLOCKS: Array<{ city: string; zone: string }> = [
  { city: 'Kerala / India (IST)', zone: 'Asia/Kolkata' },
  { city: 'Dubai (GST)', zone: 'Asia/Dubai' },
  { city: 'Riyadh (AST)', zone: 'Asia/Riyadh' },
  { city: 'London (GMT/BST)', zone: 'Europe/London' },
  { city: 'New York (ET)', zone: 'America/New_York' },
  { city: 'Singapore (SGT)', zone: 'Asia/Singapore' },
];

export function buildDateTimeVisual(params: {
  topic?: string;
  timezones?: string[];
  targetDate?: string;
}): UniversalVisualPayload {
  const now = new Date();
  const zones =
    params.timezones && params.timezones.length > 0
      ? params.timezones
          .map((z) => {
            try {
              Intl.DateTimeFormat('en-US', { timeZone: z }).format(now);
              return { city: z.split('/').pop()?.replace(/_/g, ' ') || z, zone: z };
            } catch {
              return null;
            }
          })
          .filter((x): x is { city: string; zone: string } => Boolean(x))
      : DEFAULT_WORLD_CLOCKS;

  const list = zones.length > 0 ? zones : DEFAULT_WORLD_CLOCKS;
  const clocks = list.slice(0, 6).map((item) => {
    const time = new Intl.DateTimeFormat('en-US', {
      timeZone: item.zone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(now);
    const date = new Intl.DateTimeFormat('en-IN', {
      timeZone: item.zone,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(now);
    const weekday = new Intl.DateTimeFormat('en-US', {
      timeZone: item.zone,
      weekday: 'long',
    }).format(now);
    const offsetPart =
      new Intl.DateTimeFormat('en-US', {
        timeZone: item.zone,
        timeZoneName: 'shortOffset',
      })
        .formatToParts(now)
        .find((p) => p.type === 'timeZoneName')?.value || item.zone;
    return { city: item.city, zone: item.zone, time, date, weekday, offsetLabel: offsetPart };
  });

  const primary = clocks[0];
  const facts: Array<{ label: string; value: string }> = [
    { label: 'India Time (IST)', value: `${primary.time}` },
    { label: 'Date', value: `${primary.weekday}, ${primary.date}` },
  ];

  if (params.targetDate) {
    const parsed = new Date(params.targetDate);
    if (!Number.isNaN(parsed.getTime())) {
      const diffMs = parsed.getTime() - now.getTime();
      const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
      facts.push({
        label: diffDays >= 0 ? `Days until ${params.targetDate}` : `Days since ${params.targetDate}`,
        value: `${Math.abs(diffDays)} days`,
      });
    }
  }

  return {
    id: makeId('datetime'),
    kind: 'datetime',
    topic: params.topic || 'Date, Time & World Clocks',
    title: `${primary.time}`,
    subtitle: `${primary.weekday}, ${primary.date}`,
    summary: `Accurate timezone-synchronized date and live world clocks anchored to ${primary.city}.`,
    sourceLabel: 'System Timezone Database (IANA)',
    dataMode: 'live',
    updatedAt: now.toISOString(),
    clocks,
    facts,
  };
}

/**
 * Safe recursive-descent math expression evaluator (NO eval / NO new Function!).
 * Supports +, -, *, /, ^, %, parentheses, constants (pi, e), variable x,
 * and functions (sin, cos, tan, sqrt, abs, log, ln, round, floor, ceil).
 */
function safeEvalMath(exprRaw: string, xVal = 0): number {
  const expr = exprRaw
    .toLowerCase()
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');

  let pos = 0;

  const peek = () => expr[pos] || '';
  const consume = () => expr[pos++] || '';

  const parseExpression = (): number => {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      val = op === '+' ? val + right : val - right;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      const right = parsePower();
      if (op === '*') val *= right;
      else if (op === '/') val = right === 0 ? NaN : val / right;
      else val = val % right;
    }
    return val;
  };

  const parsePower = (): number => {
    let base = parseUnary();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      base = Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (peek() === '(') {
      consume();
      const val = parseExpression();
      if (peek() === ')') consume();
      return val;
    }
    if (/[0-9.]/.test(peek())) {
      let numStr = '';
      while (/[0-9.]/.test(peek())) numStr += consume();
      return Number(numStr);
    }
    if (/[a-z]/.test(peek())) {
      let ident = '';
      while (/[a-z]/.test(peek())) ident += consume();
      if (ident === 'pi') return Math.PI;
      if (ident === 'e') return Math.E;
      if (ident === 'x') return xVal;
      if (peek() === '(') {
        consume();
        const arg = parseExpression();
        if (peek() === ')') consume();
        switch (ident) {
          case 'sin':
            return Math.sin(arg);
          case 'cos':
            return Math.cos(arg);
          case 'tan':
            return Math.tan(arg);
          case 'sqrt':
            return Math.sqrt(arg);
          case 'abs':
            return Math.abs(arg);
          case 'log':
            return Math.log10(arg);
          case 'ln':
            return Math.log(arg);
          case 'round':
            return Math.round(arg);
          case 'floor':
            return Math.floor(arg);
          case 'ceil':
            return Math.ceil(arg);
          default:
            return NaN;
        }
      }
      return NaN;
    }
    return NaN;
  };

  const result = parseExpression();
  if (pos < expr.length) return NaN;
  return result;
}

export function buildMathVisual(params: {
  expression?: string;
  title?: string;
  steps?: string[];
  formula?: string;
  plotFunction?: boolean;
}): UniversalVisualPayload {
  const expr = (params.expression || '').trim();
  const hasVariableX = /\bx\b/i.test(expr);
  let resultStr = 'Visual Derivation';
  let chart: UniversalVisualPayload['chart'];

  if (expr && !hasVariableX) {
    const val = safeEvalMath(expr);
    if (Number.isFinite(val)) {
      resultStr = Number.isInteger(val) ? String(val) : val.toFixed(6).replace(/\.?0+$/, '');
    } else {
      resultStr = 'See steps below';
    }
  } else if (expr && hasVariableX) {
    const pts: VisualSeriesPoint[] = [];
    for (let x = -5; x <= 5; x += 1) {
      const y = safeEvalMath(expr, x);
      if (Number.isFinite(y)) {
        pts.push({ label: String(x), value: Number(y.toFixed(2)) });
      }
    }
    if (pts.length >= 2) {
      resultStr = `Plotted f(x) = ${expr}`;
      chart = {
        chartType: 'line',
        primaryLabel: `f(x)`,
        data: pts,
      };
    }
  } else if (params.plotFunction) {
    const pts: VisualSeriesPoint[] = [];
    for (let x = -5; x <= 5; x += 1) {
      pts.push({ label: String(x), value: x * x });
    }
    chart = { chartType: 'line', primaryLabel: 'x²', data: pts };
  }

  return {
    id: makeId('math'),
    kind: 'math',
    topic: params.title || expr || 'Mathematics',
    title: params.title || (expr ? `${expr}` : 'Math Explanation'),
    subtitle: resultStr !== 'Visual Derivation' ? `Result: ${resultStr}` : 'Step-by-step calculation',
    summary: expr ? `Calculated safely with verified step-by-step breakdown.` : 'Visual mathematical derivation.',
    sourceLabel: 'Verified Math Engine',
    dataMode: 'calculated',
    updatedAt: new Date().toISOString(),
    math: {
      expression: expr || params.formula || params.title || '',
      result: resultStr,
      formula: params.formula,
    },
    steps: (params.steps || []).slice(0, 8),
    chart,
  };
}

export async function buildMovieVisual(params: {
  title: string;
  year?: string;
  director?: string;
  cast?: string[];
  genre?: string;
  runtime?: string;
  rating?: string;
  ratingSource?: string;
  liveDataEnabled?: boolean;
}): Promise<UniversalVisualPayload> {
  const movieQuery = params.title.trim();
  const tmdbKey = process.env['TMDB_API_KEY'] || '';

  if (params.liveDataEnabled !== false && tmdbKey) {
    const search = await fetchJsonWithTimeout<{
      results?: Array<{
        id: number;
        title: string;
        release_date?: string;
        overview?: string;
        vote_average?: number;
        poster_path?: string | null;
      }>;
    }>(
      `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(movieQuery)}&include_adult=false`,
    );
    const m = search?.results?.[0];
    if (m) {
      const details = await fetchJsonWithTimeout<{
        runtime?: number;
        genres?: Array<{ name: string }>;
        credits?: {
          cast?: Array<{ name: string }>;
          crew?: Array<{ name: string; job: string }>;
        };
      }>(
        `https://api.themoviedb.org/3/movie/${m.id}?api_key=${encodeURIComponent(tmdbKey)}&append_to_response=credits`,
      );
      const director = details?.credits?.crew?.find((c) => c.job === 'Director')?.name;
      const cast = details?.credits?.cast?.slice(0, 4).map((c) => c.name);
      const genre = details?.genres?.map((g) => g.name).slice(0, 3).join(', ');
      return {
        id: makeId('movie'),
        kind: 'movie',
        topic: m.title,
        title: m.title,
        subtitle: `${(m.release_date || '').slice(0, 4) || 'Movie'} ${genre ? `· ${genre}` : ''}`,
        summary: m.overview || 'Verified movie overview from TMDB.',
        imageUrl: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
        sourceLabel: 'TMDB Movie Database',
        sourceUrl: `https://www.themoviedb.org/movie/${m.id}`,
        dataMode: 'live',
        updatedAt: new Date().toISOString(),
        movie: {
          year: (m.release_date || '').slice(0, 4),
          director,
          cast,
          genre,
          runtime: details?.runtime ? `${details.runtime} min` : undefined,
          rating: typeof m.vote_average === 'number' && m.vote_average > 0 ? `${m.vote_average.toFixed(1)}/10` : undefined,
          ratingSource: 'TMDB',
        },
        facts: [
          ...(director ? [{ label: 'Director', value: director }] : []),
          ...(details?.runtime ? [{ label: 'Runtime', value: `${details.runtime} min` }] : []),
          ...(m.vote_average ? [{ label: 'Rating (TMDB)', value: `${m.vote_average.toFixed(1)}/10` }] : []),
          ...(cast?.length ? [{ label: 'Cast', value: cast.slice(0, 3).join(', ') }] : []),
        ],
      };
    }
  }

  // Fallback to real Wikipedia movie article & poster
  const wiki = await searchWikipediaVisualCard(`${movieQuery} film`);
  const fallbackWiki = wiki || (await searchWikipediaVisualCard(movieQuery));

  return {
    id: makeId('movie'),
    kind: 'movie',
    topic: movieQuery,
    title: fallbackWiki?.title || movieQuery,
    subtitle: [params.year, params.genre || fallbackWiki?.subtitle].filter(Boolean).join(' · ') || 'Cinema Reference',
    summary: fallbackWiki?.summary || `Movie information for "${movieQuery}".`,
    imageUrl: fallbackWiki?.imageUrl || null,
    sourceLabel: fallbackWiki?.sourceLabel || 'Wikipedia Film Reference',
    sourceUrl: fallbackWiki?.sourceUrl || null,
    dataMode: 'reference',
    updatedAt: new Date().toISOString(),
    movie: {
      year: params.year,
      director: params.director,
      cast: params.cast,
      genre: params.genre,
      runtime: params.runtime,
      rating: params.rating,
      ratingSource: params.ratingSource,
    },
    facts: [
      ...(params.director ? [{ label: 'Director', value: params.director }] : []),
      ...(params.year ? [{ label: 'Year', value: params.year }] : []),
      ...(params.runtime ? [{ label: 'Runtime', value: params.runtime }] : []),
      ...(params.rating ? [{ label: `Rating${params.ratingSource ? ` (${params.ratingSource})` : ''}`, value: params.rating }] : []),
      ...(fallbackWiki?.facts || []).slice(0, 2),
    ].slice(0, 6),
  };
}

function detectDiagramKey(topic: string, requested?: string | null): UniversalVisualPayload['diagramKey'] {
  const allowed = new Set([
    'solar_system',
    'atom',
    'cell',
    'water_cycle',
    'human_heart',
    'human_body',
    'world_route',
  ]);
  if (requested && allowed.has(requested)) {
    return requested as UniversalVisualPayload['diagramKey'];
  }
  const t = topic.toLowerCase();
  if (/solar system|planet|സൗരയൂഥം|ഗ്രഹ/.test(t)) return 'solar_system';
  if (/atom|electron|proton|ആറ്റം/.test(t)) return 'atom';
  if (/\bcell\b|mitochondria|nucleus|കോശം/.test(t)) return 'cell';
  if (/water cycle|evaporation|rain cycle|ജലചക്രം/.test(t)) return 'water_cycle';
  if (/heart|cardiac|ഹൃദയം/.test(t)) return 'human_heart';
  if (/human body|anatomy|organ|ശരീരം|അവയവ/.test(t)) return 'human_body';
  return null;
}

export async function buildLocationVisual(params: {
  query: string;
  placeType?: string;
  liveDataEnabled?: boolean;
}): Promise<UniversalVisualPayload> {
  if (params.liveDataEnabled === false) {
    return {
      id: makeId('location'),
      kind: 'location',
      topic: params.query,
      title: params.query,
      subtitle: 'Live location intelligence disabled',
      summary: 'Live Google Places lookup is turned off by the administrator.',
      sourceLabel: 'Admin Live Data Setting',
      dataMode: 'unavailable',
      updatedAt: new Date().toISOString(),
    };
  }
  const result = await searchPlacesViaProxy({
    query: params.placeType ? `${params.placeType} in ${params.query}` : params.query,
    maxResults: 6,
  });
  const top = result.places[0];
  return {
    id: makeId('location'),
    kind: 'location',
    topic: params.query,
    title: top ? top.name : params.query,
    subtitle: result.ok
      ? `${result.places.length} verified place${result.places.length === 1 ? '' : 's'} via Places API`
      : result.error || 'Place lookup unavailable',
    summary: top
      ? `${top.name}${top.address ? ` — ${top.address}` : ''}${top.rating ? ` (Rating ${top.rating}★)` : ''}.`
      : result.error || `No places found for "${params.query}".`,
    sourceLabel: result.sourceLabel,
    sourceUrl: result.sourceUrl,
    dataMode: result.dataMode,
    quotaExceeded: result.quotaExceeded,
    updatedAt: result.updatedAt,
    location: result,
    facts: top
      ? [
          ...(top.category ? [{ label: 'Category', value: top.category }] : []),
          ...(top.rating ? [{ label: 'Rating', value: `${top.rating} ★` }] : []),
          ...(typeof top.openNow === 'boolean'
            ? [{ label: 'Status', value: top.openNow ? 'Open Now' : 'Closed' }]
            : []),
        ]
      : undefined,
  };
}

export async function buildTrafficVisual(params: {
  origin?: string;
  destination?: string;
  avoidTolls?: boolean;
  liveDataEnabled?: boolean;
}): Promise<UniversalVisualPayload> {
  const origin = (params.origin || 'Dubai International Airport (DXB), Dubai').trim();
  const destination = (params.destination || 'Dubai Mall, Downtown Dubai').trim();

  if (params.liveDataEnabled === false) {
    return {
      id: makeId('traffic'),
      kind: 'traffic',
      topic: `${origin} → ${destination}`,
      title: 'Traffic & Route Intelligence',
      subtitle: 'Live traffic disabled',
      summary: 'Live Google Routes API traffic lookup is turned off by the administrator.',
      sourceLabel: 'Admin Live Data Setting',
      dataMode: 'unavailable',
      updatedAt: new Date().toISOString(),
    };
  }

  const result = await computeTrafficRouteViaProxy({
    origin,
    destination,
    avoidTolls: params.avoidTolls,
  });
  const best = result.routes[0];
  return {
    id: makeId('traffic'),
    kind: 'traffic',
    topic: `${origin} → ${destination}`,
    title: best
      ? `${best.durationMinutes} min · ${best.distanceKm} km`
      : 'Traffic & Route Intelligence',
    subtitle: best
      ? `${best.congestionLevel.toUpperCase()} Traffic${best.trafficDelayMinutes > 0 ? ` (+${best.trafficDelayMinutes} min delay)` : ''}`
      : result.error || 'Traffic data unavailable',
    summary: best
      ? `Fastest route from ${origin} to ${destination} takes ${best.durationMinutes} min (${best.distanceKm} km), currently ${best.congestionLevel} traffic.`
      : result.error || 'Could not compute live route right now.',
    sourceLabel: result.sourceLabel,
    sourceUrl: result.sourceUrl,
    dataMode: result.dataMode,
    quotaExceeded: result.quotaExceeded,
    updatedAt: result.updatedAt,
    disclaimer: result.incidentsNotice,
    traffic: result,
    facts: best
      ? [
          { label: 'Duration', value: `${best.durationMinutes} min` },
          { label: 'Distance', value: `${best.distanceKm} km` },
          { label: 'Congestion', value: best.congestionLevel.toUpperCase() },
          { label: 'Delay', value: `+${best.trafficDelayMinutes} min` },
        ]
      : undefined,
  };
}

export function buildDubaiMetroVisual(params: {
  fromStation?: string;
  toStation?: string;
}): UniversalVisualPayload {
  const data = buildDubaiMetroResponse({
    from: params.fromStation,
    to: params.toStation,
  });
  const route = data.route;
  return {
    id: makeId('dubai_metro'),
    kind: 'dubai_metro',
    topic: route ? `Dubai Metro: ${route.from.name} → ${route.to.name}` : 'Dubai Metro Red & Green Line',
    title: route ? `${route.from.name} → ${route.to.name}` : 'Dubai Metro Network',
    subtitle: route
      ? `${route.stopsCount} stops · ~${route.estimatedMinutes} min${route.transfers.length ? ` · Transfer at ${route.transfers.join(', ')}` : ' · Direct'}`
      : 'Red Line (35) · Green Line (20) · Union & BurJuman Interchanges',
    summary: route
      ? `Dubai Metro route from ${route.from.name} to ${route.to.name}: ${route.stopsCount} stops, approx ${route.estimatedMinutes} minutes (${route.transfers.length ? `change at ${route.transfers.join(', ')}` : 'direct'}). ${data.liveFeedNotice}`
      : data.liveFeedNotice,
    sourceLabel: data.sourceLabel,
    dataMode: data.dataMode,
    updatedAt: data.updatedAt,
    disclaimer: data.liveFeedNotice,
    dubaiMetro: data,
    facts: [
      { label: 'Red Line', value: `${data.redLine.stationCount} stations` },
      { label: 'Green Line', value: `${data.greenLine.stationCount} stations` },
      { label: 'Interchanges', value: 'Union · BurJuman' },
      { label: 'Mon–Thu', value: data.operatingHours.monThu },
    ],
  };
}

export async function buildRailwayVisual(params: {
  trainNumber?: string;
  pnr?: string;
  liveDataEnabled?: boolean;
}): Promise<UniversalVisualPayload> {
  const trainNumber = (params.trainNumber || '').trim().replace(/\D/g, '').slice(0, 6);
  const pnr = (params.pnr || '').trim().replace(/\D/g, '').slice(0, 12);
  const hasRailCoreKey = Boolean((process.env['RAILCORE_API_KEY'] || '').trim());
  const rapidKey = (process.env['RAPIDAPI_IRCTC_KEY'] || process.env['INDIAN_RAIL_API_KEY'] || '').trim();
  const nowIso = new Date().toISOString();

  // Primary live train tracking (when train number is given)
  if (params.liveDataEnabled !== false && !pnr && hasRailCoreKey && trainNumber) {
    const result = await fetchLiveTrainStatus(trainNumber);
    if (result.ok && result.train) {
      const t = result.train;
      const delayPart =
        t.delayMinutes > 0 ? ` · ${t.delayMinutes} min late` : ' · On time';
      return {
        id: makeId('railway'),
        kind: 'railway',
        topic: `${t.trainNumber} ${t.trainName}`,
        title: `${t.trainNumber} · ${t.trainName}`,
        subtitle: `${t.currentStationName || t.currentStationCode || 'En route'}${delayPart}`,
        summary: `${t.statusText}. Currently at ${t.currentStationName || t.currentStationCode || '—'}${t.nextStationName ? `, next stop ${t.nextStationName}${t.nextEta ? ` (ETA ${t.nextEta})` : ''}${t.nextPlatform ? ` PF ${t.nextPlatform}` : ''}` : ''}. Progress: ${t.progressPercent}% (${t.distanceCoveredKm}/${t.totalDistanceKm} km).`,
        sourceLabel: 'Live Train Status',
        dataMode: 'live',
        updatedAt: nowIso,
        railway: {
          ok: true,
          dataMode: 'live',
          trainNumber: t.trainNumber,
          pnr: null,
          live: t,
        },
        facts: [
          { label: 'Status', value: t.status.replace(/_/g, ' ') },
          { label: 'Current Station', value: `${t.currentStationName || '—'} (${t.currentStationCode || '—'})` },
          { label: 'Next Stop', value: t.nextStationName ? `${t.nextStationName} (${t.nextStationCode || ''})` : '—' },
          { label: 'Next ETA / PF', value: `${t.nextEta || '—'}${t.nextPlatform ? ` · PF ${t.nextPlatform}` : ''}` },
          { label: 'Progress', value: `${t.progressPercent}% (${t.distanceCoveredKm}/${t.totalDistanceKm} km)` },
          { label: 'Speed', value: `${t.speedKmph} km/h` },
        ],
      };
    }

    const notice = result.notice || 'Unable to retrieve live train status right now.';
    return {
      id: makeId('railway'),
      kind: 'railway',
      topic: `Train ${trainNumber}`,
      title: `Train ${trainNumber}`,
      subtitle: 'Live status unavailable',
      summary: notice,
      sourceLabel: 'Live Train Status',
      dataMode: 'unavailable',
      updatedAt: nowIso,
      railway: { ok: false, dataMode: 'unavailable', trainNumber, pnr: null, notice },
    };
  }

  if (params.liveDataEnabled === false || (!rapidKey && !hasRailCoreKey)) {
    const notice = pnr
      ? 'Live PNR status lookup is currently unavailable.'
      : 'Enter a valid 5-digit train number to check live running status.';
    return {
      id: makeId('railway'),
      kind: 'railway',
      topic: pnr ? `PNR ${pnr}` : trainNumber ? `Train ${trainNumber}` : 'Indian Railways',
      title: pnr ? `PNR ${pnr}` : trainNumber ? `Train ${trainNumber}` : 'Train Live Status',
      subtitle: pnr ? 'PNR lookup unavailable' : 'Live train lookup ready',
      summary: notice,
      sourceLabel: 'Live Train Status',
      dataMode: 'unavailable',
      updatedAt: nowIso,
      railway: {
        ok: true,
        dataMode: 'unavailable',
        trainNumber: trainNumber || null,
        pnr: pnr || null,
        notice,
      },
    };
  }

  if (pnr && !rapidKey) {
    const notice = 'PNR status checking is currently unavailable. Try checking live running status by train number.';
    return {
      id: makeId('railway'),
      kind: 'railway',
      topic: `PNR ${pnr}`,
      title: `PNR ${pnr}`,
      subtitle: 'PNR status unavailable',
      summary: notice,
      sourceLabel: 'Live Train Status',
      dataMode: 'unavailable',
      updatedAt: nowIso,
      railway: { ok: false, dataMode: 'unavailable', trainNumber: null, pnr, notice },
    };
  }

  if (!trainNumber && !pnr) {
    const notice = 'Enter a 5-digit train number (e.g. 12625) to see live station tracking.';
    return {
      id: makeId('railway'),
      kind: 'railway',
      topic: 'Indian Railways',
      title: 'Train Live Status',
      subtitle: 'Search by train number',
      summary: notice,
      sourceLabel: 'Live Train Status',
      dataMode: 'unavailable',
      updatedAt: nowIso,
      railway: { ok: true, dataMode: 'unavailable', trainNumber: null, pnr: null, notice },
    };
  }

  const endpoint = pnr
    ? `https://irctc1.p.rapidapi.com/api/v3/getPNRStatus?pnrNumber=${encodeURIComponent(pnr)}`
    : `https://irctc1.p.rapidapi.com/api/v1/liveTrainStatus?trainNo=${encodeURIComponent(trainNumber)}&startDay=0`;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 7500);
    const res = await fetch(endpoint, {
      signal: ctrl.signal,
      headers: {
        Accept: 'application/json',
        'X-RapidAPI-Key': rapidKey,
        'X-RapidAPI-Host': 'irctc1.p.rapidapi.com',
      },
    });
    clearTimeout(t);
    const json = (await res.json()) as { status?: boolean; message?: string; data?: Record<string, unknown> };
    if (res.ok && json?.data) {
      return {
        id: makeId('railway'),
        kind: 'railway',
        topic: pnr ? `PNR ${pnr}` : `Train ${trainNumber}`,
        title: pnr ? `PNR ${pnr}` : `Train ${trainNumber}`,
        subtitle: 'Live status updated',
        summary: `Retrieved live train data for ${pnr ? `PNR ${pnr}` : `train ${trainNumber}`}.`,
        sourceLabel: 'Live Train Status',
        dataMode: 'live',
        updatedAt: nowIso,
        railway: {
          ok: true,
          dataMode: 'live',
          trainNumber: trainNumber || null,
          pnr: pnr || null,
          raw: json.data,
        },
      };
    }
    const notice = 'Unable to retrieve live train status right now.';
    return {
      id: makeId('railway'),
      kind: 'railway',
      topic: pnr ? `PNR ${pnr}` : `Train ${trainNumber}`,
      title: pnr ? `PNR ${pnr}` : `Train ${trainNumber}`,
      subtitle: 'Live status unavailable',
      summary: notice,
      sourceLabel: 'Live Train Status',
      dataMode: 'unavailable',
      updatedAt: nowIso,
      railway: { ok: false, dataMode: 'unavailable', trainNumber: trainNumber || null, pnr: pnr || null, notice },
    };
  } catch {
    const notice = 'Live train status request timed out.';
    return {
      id: makeId('railway'),
      kind: 'railway',
      topic: pnr ? `PNR ${pnr}` : `Train ${trainNumber}`,
      title: pnr ? `PNR ${pnr}` : `Train ${trainNumber}`,
      subtitle: 'Live status unavailable',
      summary: notice,
      sourceLabel: 'Live Train Status',
      dataMode: 'unavailable',
      updatedAt: nowIso,
      railway: { ok: false, dataMode: 'unavailable', trainNumber: trainNumber || null, pnr: pnr || null, notice },
    };
  }
}

export async function buildCinemaVisual(params: {
  query?: string;
  region?: string;
  liveDataEnabled?: boolean;
}): Promise<UniversalVisualPayload> {
  const q = (params.query || '').trim();
  const region = (params.region || 'AE').trim().toUpperCase().slice(0, 2);
  const tmdbKey = (process.env['TMDB_API_KEY'] || '').trim();
  const bookingNotice =
    'Live theatre showtimes, ticket prices, and seat availability require an authorized cinema booking provider API. Showing verified movie catalogue only — seats are never fabricated.';

  if (params.liveDataEnabled !== false && tmdbKey) {
    const url = q
      ? `https://api.themoviedb.org/3/search/movie?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(q)}&include_adult=false`
      : `https://api.themoviedb.org/3/movie/now_playing?api_key=${encodeURIComponent(tmdbKey)}&region=${encodeURIComponent(region)}&page=1`;
    const data = await fetchJsonWithTimeout<{
      results?: Array<{
        id: number;
        title: string;
        release_date?: string;
        overview?: string;
        vote_average?: number;
        poster_path?: string | null;
      }>;
    }>(url, 6500);

    if (data?.results?.length) {
      const movies = data.results.slice(0, 8).map((m) => ({
        id: String(m.id),
        title: m.title,
        year: (m.release_date || '').slice(0, 4),
        rating: typeof m.vote_average === 'number' && m.vote_average > 0 ? `${m.vote_average.toFixed(1)}/10` : undefined,
        overview: (m.overview || '').slice(0, 200),
        posterUrl: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
        sourceUrl: `https://www.themoviedb.org/movie/${m.id}`,
      }));
      return {
        id: makeId('cinema'),
        kind: 'cinema',
        topic: q || `Now Playing (${region})`,
        title: q ? `Cinema: ${q}` : `Now Playing · ${region}`,
        subtitle: `${movies.length} movies via TMDB`,
        summary: `Showing ${movies.length} verified movies${q ? ` matching "${q}"` : ` currently in cinemas (${region})`}. ${bookingNotice}`,
        imageUrl: movies[0]?.posterUrl || null,
        sourceLabel: 'TMDB Movie Database',
        dataMode: 'live',
        updatedAt: new Date().toISOString(),
        disclaimer: bookingNotice,
        cinema: {
          ok: true,
          dataMode: 'live',
          region,
          query: q || 'Now Playing',
          bookingAvailable: false,
          bookingNotice,
          movies,
        },
      };
    }
  }

  if (q) {
    const wiki = (await searchWikipediaVisualCard(`${q} film`)) || (await searchWikipediaVisualCard(q));
    if (wiki) {
      return {
        id: makeId('cinema'),
        kind: 'cinema',
        topic: q,
        title: wiki.title,
        subtitle: 'Cinema Reference (Wikipedia)',
        summary: wiki.summary,
        imageUrl: wiki.imageUrl || null,
        sourceLabel: 'Wikipedia Film Reference',
        sourceUrl: wiki.sourceUrl || null,
        dataMode: 'reference',
        updatedAt: new Date().toISOString(),
        disclaimer: bookingNotice,
        cinema: {
          ok: true,
          dataMode: 'reference',
          region,
          query: q,
          bookingAvailable: false,
          bookingNotice,
          movies: [
            {
              id: `wiki_${Date.now()}`,
              title: wiki.title,
              overview: wiki.summary,
              posterUrl: wiki.imageUrl,
              sourceUrl: wiki.sourceUrl,
            },
          ],
        },
      };
    }
  }

  return {
    id: makeId('cinema'),
    kind: 'cinema',
    topic: q || `Cinema (${region})`,
    title: q ? `Cinema: ${q}` : `Cinema Listings (${region})`,
    subtitle: 'Movie feed not connected',
    summary: 'Movie listings require TMDB_API_KEY on the server, and live theatre seat booking requires an authorized cinema booking provider key.',
    sourceLabel: 'Cinema Intelligence (Unconfigured)',
    dataMode: 'unavailable',
    updatedAt: new Date().toISOString(),
    disclaimer: bookingNotice,
    cinema: {
      ok: true,
      dataMode: 'unavailable',
      region,
      query: q || 'Now Playing',
      bookingAvailable: false,
      bookingNotice,
      movies: [],
    },
  };
}

export interface BuildUniversalVisualInput {
  kind: VisualKind;
  topic: string;
  title?: string;
  subtitle?: string;
  summary?: string;
  amount?: number;
  fromCurrency?: string;
  toCurrency?: string;
  location?: string;
  origin?: string;
  destination?: string;
  placeType?: string;
  avoidTolls?: boolean;
  fromStation?: string;
  toStation?: string;
  trainNumber?: string;
  pnr?: string;
  region?: string;
  flightNumber?: string;
  airline?: string;
  departureAirport?: string;
  arrivalAirport?: string;
  timezones?: string[];
  targetDate?: string;
  expression?: string;
  formula?: string;
  steps?: string[];
  plotFunction?: boolean;
  chartType?: 'bar' | 'line' | 'area' | 'pie';
  chartUnit?: string;
  chartPrimaryLabel?: string;
  chartData?: VisualSeriesPoint[];
  facts?: Array<{ label: string; value: string }>;
  diagramKey?: string;
  movieYear?: string;
  movieDirector?: string;
  movieCast?: string[];
  movieGenre?: string;
  movieRuntime?: string;
  movieRating?: string;
  movieRatingSource?: string;
  timeline?: Array<{ period: string; event: string }>;
  liveDataEnabled?: boolean;
  chartsEnabled?: boolean;
  diagramsEnabled?: boolean;
  illustrationsEnabled?: boolean;
}

export async function buildUniversalVisualPayload(
  input: BuildUniversalVisualInput,
): Promise<UniversalVisualPayload> {
  if (input.kind === 'location') {
    return buildLocationVisual({
      query: input.location || input.topic,
      placeType: input.placeType,
      liveDataEnabled: input.liveDataEnabled,
    });
  }
  if (input.kind === 'traffic') {
    return buildTrafficVisual({
      origin: input.origin || input.location,
      destination: input.destination,
      avoidTolls: input.avoidTolls,
      liveDataEnabled: input.liveDataEnabled,
    });
  }
  if (input.kind === 'dubai_metro') {
    return buildDubaiMetroVisual({
      fromStation: input.fromStation || input.origin,
      toStation: input.toStation || input.destination,
    });
  }
  if (input.kind === 'railway') {
    return buildRailwayVisual({
      trainNumber: input.trainNumber,
      pnr: input.pnr,
      liveDataEnabled: input.liveDataEnabled,
    });
  }
  if (input.kind === 'cinema') {
    return buildCinemaVisual({
      query: input.topic === 'Now Playing' ? '' : input.topic,
      region: input.region,
      liveDataEnabled: input.liveDataEnabled,
    });
  }
  if (input.kind === 'currency') {
    return buildCurrencyVisual({
      amount: input.amount,
      fromCurrency: input.fromCurrency,
      toCurrency: input.toCurrency,
      liveDataEnabled: input.liveDataEnabled,
    });
  }
  if (input.kind === 'weather') {
    return buildWeatherVisual({
      location: input.location || input.topic,
      liveDataEnabled: input.liveDataEnabled,
    });
  }
  if (input.kind === 'flight') {
    return buildFlightVisual({
      flightNumber: input.flightNumber || input.topic,
      airline: input.airline,
      departureAirport: input.departureAirport,
      arrivalAirport: input.arrivalAirport,
      liveDataEnabled: input.liveDataEnabled,
    });
  }
  if (input.kind === 'datetime') {
    return buildDateTimeVisual({
      topic: input.topic,
      timezones: input.timezones,
      targetDate: input.targetDate,
    });
  }
  if (input.kind === 'math') {
    return buildMathVisual({
      expression: input.expression,
      title: input.title || input.topic,
      formula: input.formula,
      steps: input.steps,
      plotFunction: input.plotFunction,
    });
  }
  if (input.kind === 'movie') {
    return buildMovieVisual({
      title: input.title || input.topic,
      year: input.movieYear,
      director: input.movieDirector,
      cast: input.movieCast,
      genre: input.movieGenre,
      runtime: input.movieRuntime,
      rating: input.movieRating,
      ratingSource: input.movieRatingSource,
      liveDataEnabled: input.liveDataEnabled,
    });
  }
  if (input.kind === 'chart' && input.chartsEnabled !== false && input.chartData?.length) {
    return {
      id: makeId('chart'),
      kind: 'chart',
      topic: input.topic,
      title: input.title || input.topic,
      subtitle: input.subtitle || 'Data Visualization',
      summary: input.summary || `Visual chart for ${input.topic}.`,
      sourceLabel: input.facts?.find((f) => f.label.toLowerCase() === 'source')?.value || 'Verified Session Data',
      dataMode: 'reference',
      updatedAt: new Date().toISOString(),
      chart: {
        chartType: input.chartType || 'bar',
        unit: input.chartUnit,
        primaryLabel: input.chartPrimaryLabel || 'Value',
        data: input.chartData.slice(0, 16),
      },
      facts: input.facts?.slice(0, 6),
      steps: input.steps?.slice(0, 6),
    };
  }

  // Science, medical, educational, flowchart, timeline -> enrich with Wikipedia reference image & summary
  const wiki =
    input.illustrationsEnabled !== false
      ? await searchWikipediaVisualCard(input.topic)
      : null;
  const diagramKey =
    input.diagramsEnabled !== false ? detectDiagramKey(input.topic, input.diagramKey) : null;

  const isMedical = input.kind === 'medical';

  return {
    id: makeId(input.kind),
    kind: input.kind,
    topic: input.topic,
    title: input.title || wiki?.title || input.topic,
    subtitle: input.subtitle || wiki?.subtitle || (isMedical ? 'Educational Health Guide' : 'Visual Explanation'),
    summary: input.summary || wiki?.summary || `Visual guide to ${input.topic}.`,
    imageUrl: wiki?.imageUrl || null,
    sourceLabel: wiki?.sourceLabel || 'Farsana Visual Knowledge',
    sourceUrl: wiki?.sourceUrl || null,
    dataMode: 'reference',
    updatedAt: new Date().toISOString(),
    disclaimer: isMedical
      ? 'General educational information only — not a personal medical diagnosis or prescription. Consult a qualified doctor for medical advice.'
      : null,
    diagramKey,
    steps: input.steps?.slice(0, 8),
    timeline: input.timeline?.slice(0, 8),
    facts: (input.facts?.length ? input.facts : wiki?.facts || []).slice(0, 6),
    chart:
      input.chartsEnabled !== false && input.chartData?.length
        ? {
            chartType: input.chartType || 'bar',
            unit: input.chartUnit,
            primaryLabel: input.chartPrimaryLabel || 'Value',
            data: input.chartData.slice(0, 12),
          }
        : undefined,
  };
}
