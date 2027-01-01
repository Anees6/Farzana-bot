export interface NormalizedRailStation {
  code: string;
  name: string;
  state: 'passed' | 'current' | 'next' | 'upcoming';
  scheduledTime?: string | null;
  expectedTime?: string | null;
  platform?: string | null;
  delayMinutes: number;
  distanceKm?: number | null;
  day?: number | null;
  haltMinutes?: number | null;
}

export interface NormalizedLiveTrainData {
  trainNumber: string;
  trainName: string;
  journeyDate: string;
  status: string;
  statusText: string;
  isCancelled: boolean;
  currentStationCode?: string | null;
  currentStationName?: string | null;
  previousStationCode?: string | null;
  nextStationCode?: string | null;
  nextStationName?: string | null;
  nextEta?: string | null;
  nextPlatform?: string | null;
  nextDelayMinutes?: number | null;
  nextDistanceKm?: number | null;
  originCode?: string | null;
  originName?: string | null;
  destinationCode?: string | null;
  destinationName?: string | null;
  etaDestination?: string | null;
  delayMinutes: number;
  progressPercent: number;
  speedKmph: number;
  distanceCoveredKm: number;
  totalDistanceKm: number;
  lastReportedAt?: string | null;
  stations: NormalizedRailStation[];
}

interface RailCoreStopRaw {
  station_code?: string;
  station_name?: string;
  eta?: string | null;
  etd?: string | null;
  scheduled_arrival?: string | null;
  scheduled_departure?: string | null;
  actual_arrival?: string | null;
  actual_departure?: string | null;
  delay_arrival_minutes?: number | null;
  delay_departure_minutes?: number | null;
  halt_minutes?: number | null;
  distance_km?: number | null;
  day?: number | null;
  platform_number?: string | null;
  has_arrived?: boolean;
  has_departed?: boolean;
  is_stopping?: boolean;
  stop_type?: string;
}

interface RailCoreLiveRaw {
  success?: boolean;
  message?: string;
  data?: {
    train_number?: string;
    train_name?: string;
    journey_date?: string;
    status?: string;
    status_text?: string;
    cancellation?: {
      fully_cancelled?: boolean;
      message?: string;
    };
    current_station_code?: string | null;
    current_station_name?: string | null;
    previous_station_code?: string | null;
    next_station_code?: string | null;
    delay_minutes?: number | null;
    progress_percent?: number | null;
    last_reported_at?: string | null;
    eta_destination_at?: string | null;
    speed_kmph?: number | null;
    total_distance_km?: number | null;
    distance_covered_km?: number | null;
    next_stop?: RailCoreStopRaw | null;
    stations?: RailCoreStopRaw[];
  };
}

function getIstDateString(offsetDays = 0): string {
  const target = new Date(Date.now() + offsetDays * 86_400_000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target);
  const y = parts.find((p) => p.type === 'year')?.value ?? '2027';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function formatShortTime(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    const m = iso.match(/(\d{2}:\d{2})/);
    return m ? m[1] : null;
  }
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(parsed);
}

async function fetchRailCoreSingle(
  trainNumber: string,
  journeyDate: string,
  apiKey: string,
): Promise<RailCoreLiveRaw | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8500);
  try {
    const res = await fetch(
      `https://ir.railcore.tech/v1/trains/${encodeURIComponent(trainNumber)}/live?date=${encodeURIComponent(journeyDate)}`,
      {
        signal: ctrl.signal,
        headers: {
          Accept: 'application/json',
          'X-RailCore-Key': apiKey,
        },
      },
    );
    if (!res.ok) return null;
    return (await res.json()) as RailCoreLiveRaw;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLiveTrainStatus(
  rawTrainNumber: string,
  requestedDate?: string,
): Promise<{
  ok: boolean;
  configured: boolean;
  train?: NormalizedLiveTrainData;
  notice?: string;
}> {
  const apiKey = (process.env['RAILCORE_API_KEY'] || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      configured: false,
      notice: 'Live train status is currently unavailable.',
    };
  }

  const trainNumber = rawTrainNumber.replace(/\D/g, '').slice(0, 6);
  if (!/^\d{4,6}$/.test(trainNumber)) {
    return {
      ok: false,
      configured: true,
      notice: 'Please enter a valid 5-digit train number (e.g. 12625).',
    };
  }

  const datesToTry =
    requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
      ? [requestedDate]
      : [getIstDateString(0), getIstDateString(-1)];

  let chosen: RailCoreLiveRaw['data'] | null = null;
  for (const d of datesToTry) {
    const raw = await fetchRailCoreSingle(trainNumber, d, apiKey);
    if (raw?.success && raw.data) {
      chosen = raw.data;
      // Prefer an active/running train; if today's run hasn't started yet, check yesterday's overnight run.
      const status = (raw.data.status || '').toUpperCase();
      if (datesToTry.length > 1 && d === datesToTry[0] && status === 'NOT_STARTED') {
        const prev = await fetchRailCoreSingle(trainNumber, datesToTry[1], apiKey);
        if (
          prev?.success &&
          prev.data &&
          ['RUNNING', 'AT_STATION', 'DELAYED', 'ARRIVING'].includes(
            (prev.data.status || '').toUpperCase(),
          )
        ) {
          chosen = prev.data;
        }
      }
      break;
    }
  }

  if (!chosen) {
    return {
      ok: false,
      configured: true,
      notice: `No active running status was found for train ${trainNumber} right now.`,
    };
  }

  const allStations = Array.isArray(chosen.stations) ? chosen.stations : [];
  const halts = allStations.filter(
    (s) => s.is_stopping !== false || s.stop_type === 'ORIGIN' || s.stop_type === 'DESTINATION',
  );
  const workingList = halts.length >= 2 ? halts : allStations;

  const origin = workingList[0] ?? allStations[0];
  const destination = workingList[workingList.length - 1] ?? allStations[allStations.length - 1];

  const currentCode = (chosen.current_station_code || '').toUpperCase();
  const nextCode = (chosen.next_stop?.station_code || chosen.next_station_code || '').toUpperCase();

  let currentIdx = workingList.findIndex(
    (s) => (s.station_code || '').toUpperCase() === currentCode,
  );
  if (currentIdx === -1) {
    // Fallback to last station arrived/departed
    for (let i = workingList.length - 1; i >= 0; i--) {
      if (workingList[i].has_arrived || workingList[i].has_departed) {
        currentIdx = i;
        break;
      }
    }
  }
  const nextIdx = workingList.findIndex(
    (s) => (s.station_code || '').toUpperCase() === nextCode,
  );

  // Build compact high-clarity timeline around current & next station
  const anchor = currentIdx >= 0 ? currentIdx : Math.max(0, nextIdx - 1);
  const start = Math.max(0, anchor - 2);
  const end = Math.min(workingList.length, anchor + 5);
  const sliced = workingList.slice(start, end);

  const stations: NormalizedRailStation[] = sliced.map((s) => {
    const code = (s.station_code || '').toUpperCase();
    let state: NormalizedRailStation['state'] = 'upcoming';
    if (code && code === currentCode) state = 'current';
    else if (code && code === nextCode) state = 'next';
    else if (s.has_departed || s.has_arrived) state = 'passed';
    const sched = s.scheduled_arrival || s.scheduled_departure || null;
    const exp = s.actual_arrival || s.actual_departure || s.eta || s.etd || null;
    return {
      code: code || '—',
      name: s.station_name || code || 'Station',
      state,
      scheduledTime: formatShortTime(sched),
      expectedTime: formatShortTime(exp),
      platform: s.platform_number || null,
      delayMinutes: Number(s.delay_arrival_minutes ?? s.delay_departure_minutes ?? 0) || 0,
      distanceKm: typeof s.distance_km === 'number' ? Math.round(s.distance_km) : null,
      day: typeof s.day === 'number' ? s.day : null,
      haltMinutes: typeof s.halt_minutes === 'number' ? s.halt_minutes : null,
    };
  });

  // Resolve next station name even if next_stop didn't match a halt
  const nextHaltObj = nextIdx >= 0 ? workingList[nextIdx] : chosen.next_stop ?? null;
  const totalDist = Number(chosen.total_distance_km ?? destination?.distance_km ?? 0) || 0;
  const coveredDist = Number(chosen.distance_covered_km ?? 0) || 0;
  const rawProgress =
    typeof chosen.progress_percent === 'number'
      ? chosen.progress_percent
      : totalDist > 0
        ? (coveredDist / totalDist) * 100
        : 0;
  const progressPercent = Math.min(100, Math.max(0, Number(rawProgress.toFixed(1))));

  const train: NormalizedLiveTrainData = {
    trainNumber: chosen.train_number || trainNumber,
    trainName: chosen.train_name || `Train ${trainNumber}`,
    journeyDate: chosen.journey_date || datesToTry[0],
    status: (chosen.status || 'RUNNING').toUpperCase(),
    statusText: chosen.status_text || chosen.status || 'Live status available',
    isCancelled: Boolean(chosen.cancellation?.fully_cancelled),
    currentStationCode: chosen.current_station_code || origin?.station_code || null,
    currentStationName: chosen.current_station_name || origin?.station_name || null,
    previousStationCode: chosen.previous_station_code || null,
    nextStationCode: nextHaltObj?.station_code || chosen.next_station_code || null,
    nextStationName: nextHaltObj?.station_name || chosen.next_station_code || null,
    nextEta: formatShortTime(nextHaltObj?.eta || nextHaltObj?.scheduled_arrival || null),
    nextPlatform: nextHaltObj?.platform_number || null,
    nextDelayMinutes:
      typeof nextHaltObj?.delay_arrival_minutes === 'number'
        ? nextHaltObj.delay_arrival_minutes
        : null,
    nextDistanceKm:
      typeof nextHaltObj?.distance_km === 'number' ? Math.round(nextHaltObj.distance_km) : null,
    originCode: origin?.station_code || null,
    originName: origin?.station_name || null,
    destinationCode: destination?.station_code || null,
    destinationName: destination?.station_name || null,
    etaDestination: formatShortTime(chosen.eta_destination_at),
    delayMinutes: Number(chosen.delay_minutes ?? 0) || 0,
    progressPercent,
    speedKmph: Math.max(0, Math.round(Number(chosen.speed_kmph ?? 0) || 0)),
    distanceCoveredKm: Math.max(0, Math.round(coveredDist)),
    totalDistanceKm: Math.max(0, Math.round(totalDist)),
    lastReportedAt: formatShortTime(chosen.last_reported_at),
    stations,
  };

  return {
    ok: true,
    configured: true,
    train,
  };
}
