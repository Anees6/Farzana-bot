export type MetroLineId = 'red' | 'green';

export interface MetroStation {
  id: string;
  code: string;
  name: string;
  arabicName?: string;
  lines: MetroLineId[];
  interchange?: boolean;
  zone: number;
  branch?: 'main' | 'expo' | 'uae_exchange';
  orderRed?: number;
  orderGreen?: number;
}

export interface MetroLineInfo {
  id: MetroLineId;
  name: string;
  color: string;
  endpoints: string;
  stationCount: number;
  approxFrequencyPeakMin: string;
  approxFrequencyOffPeakMin: string;
  operatingHours: {
    monThu: string;
    friday: string;
    saturday: string;
    sunday: string;
  };
  stations: MetroStation[];
}

export interface MetroRouteResult {
  from: MetroStation;
  to: MetroStation;
  stations: Array<{
    station: MetroStation;
    line: MetroLineId;
    isTransfer?: boolean;
  }>;
  stopsCount: number;
  transfers: string[];
  estimatedMinutes: number;
  linesUsed: MetroLineId[];
  note: string;
}

export interface DubaiMetroResponse {
  dataMode: 'live' | 'scheduled' | 'reference';
  liveFeedConnected: boolean;
  liveFeedNotice: string;
  sourceLabel: string;
  updatedAt: string;
  operatingHours: {
    monThu: string;
    friday: string;
    saturday: string;
    sunday: string;
    disclaimer: string;
  };
  interchanges: Array<{ id: string; name: string; lines: MetroLineId[] }>;
  redLine: MetroLineInfo;
  greenLine: MetroLineInfo;
  route: MetroRouteResult | null;
  announcements: Array<{
    id: string;
    severity: 'info' | 'warning';
    title: string;
    detail: string;
  }>;
}

// Official Dubai Metro station sequence (RTA Red Line & Green Line reference network)
// NOTE: Strictly reference/scheduled topology — never reports fabricated live train positions.
const RED_MAIN_STATIONS: Array<{ code: string; name: string; zone: number; interchange?: boolean; branch?: 'main' | 'expo' | 'uae_exchange' }> = [
  { code: 'R11', name: 'Centrepoint', zone: 5 },
  { code: 'R12', name: 'Emirates', zone: 5 },
  { code: 'R13', name: 'Airport Terminal 3', zone: 5 },
  { code: 'R14', name: 'Airport Terminal 1', zone: 5 },
  { code: 'R15', name: 'GGICO', zone: 5 },
  { code: 'R16', name: 'City Centre Deira', zone: 5 },
  { code: 'R17', name: 'Al Rigga', zone: 5 },
  { code: 'R18', name: 'Union', zone: 5, interchange: true },
  { code: 'R19', name: 'BurJuman', zone: 6, interchange: true },
  { code: 'R20', name: 'ADCB', zone: 6 },
  { code: 'R21', name: 'max', zone: 6 },
  { code: 'R22', name: 'World Trade Centre', zone: 6 },
  { code: 'R23', name: 'Emirates Towers', zone: 6 },
  { code: 'R24', name: 'Financial Centre', zone: 6 },
  { code: 'R25', name: 'Burj Khalifa / Dubai Mall', zone: 6 },
  { code: 'R26', name: 'Business Bay', zone: 6 },
  { code: 'R27', name: 'ONPASSIVE', zone: 2 },
  { code: 'R29', name: 'Equiti', zone: 2 },
  { code: 'R31', name: 'Mall of the Emirates', zone: 2 },
  { code: 'R32', name: 'Mashreq', zone: 2 },
  { code: 'R33', name: 'Dubai Internet City', zone: 2 },
  { code: 'R34', name: 'Al Khail', zone: 2 },
  { code: 'R35', name: 'Sobha Realty', zone: 2 },
  { code: 'R36', name: 'DMCC', zone: 2 },
  { code: 'R38', name: 'Jabal Ali', zone: 2 },
  { code: 'R39', name: 'Ibn Battuta', zone: 2, branch: 'uae_exchange' },
  { code: 'R40', name: 'Energy', zone: 1, branch: 'uae_exchange' },
  { code: 'R41', name: 'Danube', zone: 1, branch: 'uae_exchange' },
  { code: 'R42', name: 'UAE Exchange', zone: 1, branch: 'uae_exchange' },
  { code: 'R70', name: 'The Gardens', zone: 2, branch: 'expo' },
  { code: 'R71', name: 'Discovery Gardens', zone: 2, branch: 'expo' },
  { code: 'R72', name: 'Al Furjan', zone: 2, branch: 'expo' },
  { code: 'R73', name: 'Jumeirah Golf Estates', zone: 1, branch: 'expo' },
  { code: 'R74', name: 'Dubai Investment Park', zone: 1, branch: 'expo' },
  { code: 'R76', name: 'Expo 2020', zone: 1, branch: 'expo' },
];

const GREEN_STATIONS_RAW: Array<{ code: string; name: string; zone: number; interchange?: boolean }> = [
  { code: 'G11', name: 'etisalat by e&', zone: 5 },
  { code: 'G12', name: 'Al Qusais', zone: 5 },
  { code: 'G13', name: 'Dubai Airport Free Zone', zone: 5 },
  { code: 'G14', name: 'Al Nahda', zone: 5 },
  { code: 'G15', name: 'Stadium', zone: 5 },
  { code: 'G16', name: 'Al Qiyadah', zone: 5 },
  { code: 'G17', name: 'Abu Hail', zone: 5 },
  { code: 'G18', name: 'Abu Baker Al Siddique', zone: 5 },
  { code: 'G19', name: 'Salah Al Din', zone: 5 },
  { code: 'G20', name: 'Union', zone: 5, interchange: true },
  { code: 'G21', name: 'Baniyas Square', zone: 5 },
  { code: 'G22', name: 'Gold Souq', zone: 5 },
  { code: 'G23', name: 'Al Ras', zone: 5 },
  { code: 'G24', name: 'Al Ghubaiba', zone: 6 },
  { code: 'G25', name: 'Sharaf DG', zone: 6 },
  { code: 'G26', name: 'BurJuman', zone: 6, interchange: true },
  { code: 'G27', name: 'Oud Metha', zone: 6 },
  { code: 'G28', name: 'Dubai Healthcare City', zone: 6 },
  { code: 'G29', name: 'Al Jadaf', zone: 6 },
  { code: 'G30', name: 'Creek', zone: 6 },
];

function slugifyStation(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

const stationMap = new Map<string, MetroStation>();
const redStations: MetroStation[] = [];
const greenStations: MetroStation[] = [];

RED_MAIN_STATIONS.forEach((s, idx) => {
  const id = slugifyStation(s.name);
  const st: MetroStation = {
    id,
    code: s.code,
    name: s.name,
    lines: s.interchange ? ['red', 'green'] : ['red'],
    interchange: s.interchange,
    zone: s.zone,
    branch: s.branch ?? 'main',
    orderRed: idx,
  };
  stationMap.set(id, st);
  redStations.push(st);
});

GREEN_STATIONS_RAW.forEach((s, idx) => {
  const id = slugifyStation(s.name);
  const existing = stationMap.get(id);
  if (existing) {
    existing.lines = ['red', 'green'];
    existing.interchange = true;
    existing.orderGreen = idx;
    greenStations.push({ ...existing, code: s.code, orderGreen: idx });
  } else {
    const st: MetroStation = {
      id,
      code: s.code,
      name: s.name,
      lines: ['green'],
      zone: s.zone,
      orderGreen: idx,
    };
    stationMap.set(id, st);
    greenStations.push(st);
  }
});

// Build undirected graph with edge weights (approx 2.2 min per stop)
const adjacency = new Map<string, Array<{ to: string; line: MetroLineId }>>();
function addEdge(a: string, b: string, line: MetroLineId) {
  if (!adjacency.has(a)) adjacency.set(a, []);
  if (!adjacency.has(b)) adjacency.set(b, []);
  adjacency.get(a)!.push({ to: b, line });
  adjacency.get(b)!.push({ to: a, line });
}

const redMain = redStations.filter((s) => s.branch === 'main');
for (let i = 0; i < redMain.length - 1; i += 1) {
  addEdge(redMain[i].id, redMain[i + 1].id, 'red');
}
const jabalAli = redMain[redMain.length - 1];
const redUae = redStations.filter((s) => s.branch === 'uae_exchange');
if (redUae.length > 0 && jabalAli) {
  addEdge(jabalAli.id, redUae[0].id, 'red');
  for (let i = 0; i < redUae.length - 1; i += 1) {
    addEdge(redUae[i].id, redUae[i + 1].id, 'red');
  }
}
const redExpo = redStations.filter((s) => s.branch === 'expo');
if (redExpo.length > 0 && jabalAli) {
  addEdge(jabalAli.id, redExpo[0].id, 'red');
  for (let i = 0; i < redExpo.length - 1; i += 1) {
    addEdge(redExpo[i].id, redExpo[i + 1].id, 'red');
  }
}
for (let i = 0; i < greenStations.length - 1; i += 1) {
  addEdge(greenStations[i].id, greenStations[i + 1].id, 'green');
}

export const OPERATING_HOURS = {
  monThu: '05:00 AM – 12:00 AM',
  friday: '05:00 AM – 01:00 AM (next day)',
  saturday: '05:00 AM – 12:00 AM',
  sunday: '08:00 AM – 12:00 AM',
  disclaimer:
    'Standard published RTA reference hours. Exact first/last train timings vary slightly by station and public holidays.',
};

const STATION_ALIASES: Record<string, string> = {
  dubai_mall: 'burj_khalifa_/_dubai_mall',
  burj_khalifa: 'burj_khalifa_/_dubai_mall',
  dxb: 'airport_terminal_3',
  terminal_3: 'airport_terminal_3',
  terminal_1: 'airport_terminal_1',
  airport: 'airport_terminal_3',
  moe: 'mall_of_the_emirates',
  deira: 'city_centre_deira',
  marina: 'dmcc',
  etisalat: 'etisalat_by_e&',
  al_ghubaiba: 'al_ghubaiba',
  sharaf_dg: 'sharaf_dg',
  burjuman: 'burjuman',
  union: 'union',
  creek: 'creek',
  expo: 'expo_2020',
  jebel_ali: 'jabal_ali',
  jabal_ali: 'jabal_ali',
};

export function findMetroStation(query?: string): MetroStation | null {
  if (!query || !query.trim()) return null;
  const q = query.trim().toLowerCase();
  const slug = slugifyStation(q);

  for (const [alias, target] of Object.entries(STATION_ALIASES)) {
    if (q.includes(alias.replace(/_/g, ' ')) || slug === alias) {
      const targetId = slugifyStation(target);
      const found = stationMap.get(targetId);
      if (found) return found;
    }
  }

  const exact = stationMap.get(slug);
  if (exact) return exact;

  for (const st of stationMap.values()) {
    if (
      st.code.toLowerCase() === q ||
      st.name.toLowerCase().includes(q) ||
      q.includes(st.name.toLowerCase())
    ) {
      return st;
    }
  }
  return null;
}

export function planDubaiMetroRoute(fromQuery: string, toQuery: string): MetroRouteResult | null {
  const from = findMetroStation(fromQuery);
  const to = findMetroStation(toQuery);
  if (!from || !to || from.id === to.id) return null;

  // Dijkstra/BFS favoring fewest transfers then fewest stops
  interface NodeState {
    id: string;
    line: MetroLineId | null;
    cost: number;
    path: Array<{ id: string; line: MetroLineId }>;
  }
  const queue: NodeState[] = [{ id: from.id, line: null, cost: 0, path: [] }];
  const best = new Map<string, number>();

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift()!;
    const stateKey = `${cur.id}:${cur.line || 'start'}`;
    if (best.has(stateKey) && best.get(stateKey)! <= cur.cost) continue;
    best.set(stateKey, cur.cost);

    if (cur.id === to.id) {
      const resultStations: MetroRouteResult['stations'] = [];
      const transfers: string[] = [];
      const linesSet = new Set<MetroLineId>();

      const firstLine = cur.path[0]?.line || from.lines[0];
      linesSet.add(firstLine);
      resultStations.push({ station: from, line: firstLine });

      for (let i = 0; i < cur.path.length; i += 1) {
        const step = cur.path[i];
        const st = stationMap.get(step.id)!;
        const prevLine = i === 0 ? firstLine : cur.path[i - 1].line;
        linesSet.add(step.line);
        const isTransfer = prevLine !== step.line;
        if (isTransfer) {
          const prevSt = resultStations[resultStations.length - 1];
          if (prevSt) {
            prevSt.isTransfer = true;
            transfers.push(prevSt.station.name);
          }
        }
        resultStations.push({ station: st, line: step.line });
      }

      const stopsCount = Math.max(1, resultStations.length - 1);
      const transferMinutes = transfers.length * 4;
      const estimatedMinutes = Math.round(stopsCount * 2.25 + transferMinutes + 2);

      return {
        from,
        to,
        stations: resultStations,
        stopsCount,
        transfers,
        estimatedMinutes,
        linesUsed: Array.from(linesSet),
        note: transfers.length
          ? `Change trains at ${transfers.join(', ')}. Estimated duration based on average stop spacing — not live train arrival data.`
          : 'Direct journey with no line change required. Duration is an estimate based on average stop spacing.',
      };
    }

    const neighbors = adjacency.get(cur.id) || [];
    for (const edge of neighbors) {
      const switchPenalty = cur.line && cur.line !== edge.line ? 5 : 0;
      const nextCost = cur.cost + 1 + switchPenalty;
      const nextKey = `${edge.to}:${edge.line}`;
      if (!best.has(nextKey) || best.get(nextKey)! > nextCost) {
        queue.push({
          id: edge.to,
          line: edge.line,
          cost: nextCost,
          path: [...cur.path, { id: edge.to, line: edge.line }],
        });
      }
    }
  }
  return null;
}

export function buildDubaiMetroResponse(params?: {
  from?: string;
  to?: string;
}): DubaiMetroResponse {
  const hasLiveFeed = Boolean(process.env['DUBAI_RTA_API_KEY']);
  const route =
    params?.from && params?.to ? planDubaiMetroRoute(params.from, params.to) : null;

  return {
    dataMode: hasLiveFeed ? 'scheduled' : 'reference',
    liveFeedConnected: false,
    liveFeedNotice: hasLiveFeed
      ? 'Authorized RTA live telemetry endpoint is not wired in this runtime. Showing official reference network & published schedule hours — no live train positions are fabricated.'
      : 'Live train positions & service disruption alerts require an authorized RTA live feed. Showing complete official Dubai Metro Red Line & Green Line map, interchange stations, route planner, and standard operating hours.',
    sourceLabel: 'Dubai Metro Red & Green Line Reference Schedule (RTA)',
    updatedAt: new Date().toISOString(),
    operatingHours: OPERATING_HOURS,
    interchanges: [
      { id: 'union', name: 'Union', lines: ['red', 'green'] },
      { id: 'burjuman', name: 'BurJuman', lines: ['red', 'green'] },
    ],
    redLine: {
      id: 'red',
      name: 'Red Line',
      color: '#ef4444',
      endpoints: 'Centrepoint ↔ UAE Exchange / Expo 2020',
      stationCount: redStations.length,
      approxFrequencyPeakMin: '3 – 4 min',
      approxFrequencyOffPeakMin: '5 – 7 min',
      operatingHours: {
        monThu: OPERATING_HOURS.monThu,
        friday: OPERATING_HOURS.friday,
        saturday: OPERATING_HOURS.saturday,
        sunday: OPERATING_HOURS.sunday,
      },
      stations: redStations,
    },
    greenLine: {
      id: 'green',
      name: 'Green Line',
      color: '#10b981',
      endpoints: 'etisalat by e& ↔ Creek',
      stationCount: greenStations.length,
      approxFrequencyPeakMin: '4 – 5 min',
      approxFrequencyOffPeakMin: '6 – 8 min',
      operatingHours: {
        monThu: OPERATING_HOURS.monThu,
        friday: OPERATING_HOURS.friday,
        saturday: OPERATING_HOURS.saturday,
        sunday: OPERATING_HOURS.sunday,
      },
      stations: greenStations,
    },
    route,
    announcements: [
      {
        id: 'interchange_note',
        severity: 'info',
        title: 'Two Official Interchange Stations',
        detail: 'Transfer between Red Line and Green Line at Union (R18 / G20) or BurJuman (R19 / G26).',
      },
      {
        id: 'jabal_ali_branch',
        severity: 'info',
        title: 'Red Line Branching at Jabal Ali',
        detail: 'Southbound Red Line trains branch at Jabal Ali (R38) towards either UAE Exchange (R42) or Expo 2020 (R76).',
      },
    ],
  };
}
