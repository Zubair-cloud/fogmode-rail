import stationsRaw from './stations.json';
import type {
  AlertLogItem,
  AlternativePair,
  CorridorStationTelemetry,
  PaceMinutes,
  RiskEvaluation,
  RiskLevel,
  StationOption,
  TrackedConnection,
  TrainPair,
} from '../types/rail';

export const PACE_OPTIONS: { minutes: PaceMinutes; label: string; shortName: string }[] = [
  { minutes: 5, label: 'Solo · 5m', shortName: 'Solo' },
  { minutes: 10, label: 'Normal · 10m', shortName: 'Normal' },
  { minutes: 18, label: 'Family · 18m', shortName: 'Family' },
];

export const INITIAL_TRAIN_PAIRS: TrainPair[] = [
  {
    id: 'pair-12004-12560',
    title: '12004 Shatabdi → 12560 Shiv Ganga',
    junctionCode: 'CNB',
    junctionName: 'Transfer at Kanpur Central (CNB)',
    schedule: 'NDLS 06:10 → CNB 11:20 / 11:44 → BSB 16:05',
    platforms: 'PF 2 → PF 4 · Leg 1 +12m fog delay',
    platformWalkLabel: 'PF 2 → PF 4',
    leg1Delay: 12,
    scheduledGap: 36,
    rawBuffer: 24,
    visibilityMeters: 180,
    visibilityLabel: '180m · Fog',
    baseScore: 82,
  },
  {
    id: 'pair-12302-12418',
    title: '12302 Rajdhani → 12418 Prayagraj',
    junctionCode: 'CNB',
    junctionName: 'Transfer at Kanpur Central (CNB)',
    schedule: 'NDLS 16:50 → CNB 21:35 / 21:51 → BSB 02:15',
    platforms: 'PF 1 → PF 6 · Leg 1 +26m fog delay',
    platformWalkLabel: 'PF 1 → PF 6',
    leg1Delay: 26,
    scheduledGap: 42,
    rawBuffer: 16,
    visibilityMeters: 140,
    visibilityLabel: '140m · Dense Fog',
    baseScore: 54,
  },
  {
    id: 'pair-12420-12582',
    title: '12420 Gomti Exp → 12582 Banaras SF',
    junctionCode: 'PRYJ',
    junctionName: 'Transfer at Prayagraj Jn (PRYJ)',
    schedule: 'NDLS 12:25 → PRYJ 20:40 / 20:47 → BSB 23:10',
    platforms: 'PF 3 → PF 8 · Leg 1 +42m fog delay',
    platformWalkLabel: 'PF 3 → PF 8',
    leg1Delay: 42,
    scheduledGap: 49,
    rawBuffer: 7,
    visibilityMeters: 90,
    visibilityLabel: '90m · Zero Vis',
    baseScore: 24,
  },
];

export const ALTERNATIVE_PAIRS: AlternativePair[] = [
  {
    id: 'alt-22436-12562',
    title: '22436 Vande Bharat → 12562 Swatantrata',
    junctionCode: 'CNB',
    schedule: 'NDLS 06:00 → CNB 10:08 / 10:56 → BSB 15:10',
    details: 'PF 16 → PF 3 · +48m buffer · 210m visibility',
    rawBuffer: 48,
    visibilityMeters: 210,
    baseScore: 94,
    recommended: true,
  },
  {
    id: 'alt-12004-15160',
    title: '12004 Shatabdi → 15160 Sarnath Exp',
    junctionCode: 'CNB',
    schedule: 'NDLS 06:10 → CNB 11:20 / 11:55 → BSB 16:40',
    details: 'PF 2 → PF 5 · +35m buffer · 180m visibility',
    rawBuffer: 35,
    visibilityMeters: 180,
    baseScore: 88,
    recommended: false,
  },
  {
    id: 'alt-12314-12560',
    title: '12314 Sealdah Raj → 12560 Shiv Ganga',
    junctionCode: 'CNB',
    schedule: 'NDLS 16:30 → CNB 21:12 / 21:40 → BSB 01:55',
    details: 'PF 4 → PF 4 (Same PF) · +28m buffer',
    rawBuffer: 28,
    visibilityMeters: 195,
    baseScore: 81,
    recommended: false,
  },
];

export const INITIAL_TRACKED_CONNECTIONS: TrackedConnection[] = [
  {
    id: 'track-12004-12560',
    pairId: 'pair-12004-12560',
    title: '12004 Shatabdi → 12560 Shiv Ganga',
    junctionCode: 'CNB',
    rawBuffer: 24,
    snsEnabled: true,
    status: 'safe',
  },
  {
    id: 'track-12302-12418',
    pairId: 'pair-12302-12418',
    title: '12302 Rajdhani → 12418 Prayagraj',
    junctionCode: 'CNB',
    rawBuffer: 16,
    snsEnabled: true,
    status: 'caution',
  },
];

export const INITIAL_ALERT_HISTORY: AlertLogItem[] = [
  {
    id: 'alert-1',
    title: 'PRYJ Visibility Drop (90m)',
    description: '12420 Gomti Exp flagged AT RISK · SNS sent',
    time: '09:42',
    level: 'danger',
    icon: 'danger',
  },
  {
    id: 'alert-2',
    title: '12302 Rajdhani +26m Delay',
    description: 'CNB transfer buffer narrowed to +16m',
    time: '09:15',
    level: 'caution',
    icon: 'warning',
  },
  {
    id: 'alert-3',
    title: 'Patchy GPS Telemetry',
    description: '12420 Gomti Exp last ping 28m ago near Aligarh',
    time: '08:30',
    level: 'caution',
    icon: 'wifi-slash',
  },
  {
    id: 'alert-4',
    title: '12004 Shatabdi Departed NDLS',
    description: 'Connection at CNB verified SAFE (+24m)',
    time: '06:15',
    level: 'safe',
    icon: 'safe',
  },
];

export const CORRIDOR_TELEMETRY: CorridorStationTelemetry[] = [
  { code: 'CNB', label: 'Kanpur (CNB)', visibilityText: '180m · Fog', level: 'caution' },
  { code: 'PRYJ', label: 'Prayagraj (PRYJ)', visibilityText: '90m · Dense Fog', level: 'danger' },
  { code: 'SYNC', label: 'Telemetry Sync', visibilityText: '1 min ago', level: 'safe' },
];

export const ALL_STATIONS: StationOption[] = (stationsRaw as [string, string][]).map(
  ([code, name]) => ({
    code,
    name,
    label: `${code} · ${name}`,
  })
);

const STATION_BY_CODE = new Map<string, StationOption>(
  ALL_STATIONS.map((station) => [station.code, station])
);

const POPULAR_STATION_CODES = [
  'NDLS',
  'CNB',
  'PRYJ',
  'BSB',
  'DDU',
  'ALJN',
  'LKO',
  'HWH',
  'CSTM',
  'MAS',
  'SBC',
  'BCT',
];

export const POPULAR_STATIONS = POPULAR_STATION_CODES.map(
  (code) => STATION_BY_CODE.get(code)?.label
).filter((label): label is string => Boolean(label));

const POPULAR_STATION_OPTIONS: StationOption[] = POPULAR_STATION_CODES.map((code) =>
  STATION_BY_CODE.get(code)
).filter((s): s is StationOption => Boolean(s));

export function searchStations(query: string, limit = 25): StationOption[] {
  const cleaned = query.split('·')[0]?.trim() ?? '';
  const raw = query.trim();
  const q = (cleaned && raw.includes('·') ? cleaned : raw).toUpperCase();
  if (!q) {
    return POPULAR_STATION_OPTIONS.slice(0, limit);
  }

  const scored: { station: StationOption; rank: number }[] = [];
  for (let i = 0; i < ALL_STATIONS.length; i += 1) {
    const station = ALL_STATIONS[i];
    const codeUp = station.code;
    const nameUp = station.name.toUpperCase();

    let rank = -1;
    if (codeUp === q) {
      rank = 0;
    } else if (codeUp.startsWith(q)) {
      rank = 1;
    } else if (nameUp.startsWith(q)) {
      rank = 2;
    } else if (nameUp.includes(` ${q}`)) {
      rank = 3;
    } else if (codeUp.includes(q)) {
      rank = 4;
    } else if (nameUp.includes(q)) {
      rank = 5;
    }

    if (rank !== -1) {
      scored.push({ station, rank });
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.station.name.length !== b.station.name.length) {
      return a.station.name.length - b.station.name.length;
    }
    return a.station.code.localeCompare(b.station.code);
  });

  return scored.slice(0, limit).map((item) => item.station);
}

export function resolveStationCode(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  // Format: "CODE · Station Name"
  if (trimmed.includes('·')) {
    const codePart = trimmed.split('·')[0]?.trim().toUpperCase();
    if (codePart && STATION_BY_CODE.has(codePart)) return codePart;
    if (codePart && codePart.length >= 2 && codePart.length <= 5 && /^[A-Z0-9-]+$/.test(codePart)) {
      return codePart;
    }
    return null;
  }

  const upper = trimmed.toUpperCase();
  if (STATION_BY_CODE.has(upper)) return upper;

  // Match exact station name only (avoid bogus fallback during partial typing)
  const exactName = ALL_STATIONS.find((s) => s.name.toUpperCase() === upper);
  if (exactName) return exactName.code;

  return null;
}

export function extractStationCode(value: string, fallback: string): string {
  const resolved = resolveStationCode(value);
  if (resolved) return resolved;

  const trimmed = value.trim();
  if (!trimmed) return fallback;
  const upper = trimmed.toUpperCase();

  const prefixMatch = ALL_STATIONS.find((s) => s.name.toUpperCase().startsWith(upper));
  if (prefixMatch && upper.length >= 3) return prefixMatch.code;

  if (upper.length >= 2 && upper.length <= 5 && /^[A-Z0-9-]+$/.test(upper)) return upper;
  return fallback;
}

export function getVisibilityCategory(meters: number): string {
  if (meters <= 100) return 'Zero Vis';
  if (meters <= 250) return 'Dense Fog';
  if (meters <= 500) return 'Moderate Fog';
  return 'Clear';
}

export function evaluatePairRisk(pair: TrainPair, paceMinutes: PaceMinutes): RiskEvaluation {
  const netMargin = pair.rawBuffer - paceMinutes;
  const score = Math.max(12, Math.min(96, pair.baseScore + (10 - paceMinutes) * 2));

  if (netMargin >= 10) {
    return {
      netMargin,
      score,
      level: 'safe',
      statusLabel: 'SAFE CONNECTION',
      shortLabel: 'SAFE',
    };
  }
  if (netMargin >= 0) {
    return {
      netMargin,
      score,
      level: 'caution',
      statusLabel: 'TIGHT TRANSFER',
      shortLabel: 'TIGHT',
    };
  }
  return {
    netMargin,
    score,
    level: 'danger',
    statusLabel: 'AT RISK',
    shortLabel: 'AT RISK',
  };
}

export function evaluateSimulation(
  pair: TrainPair,
  visibility: number,
  delay: number,
  paceMinutes: PaceMinutes,
  patchyData: boolean
): RiskEvaluation {
  const netMargin = pair.scheduledGap - delay - paceMinutes - (patchyData ? 6 : 0);
  const visPenalty = visibility < 200 ? 18 : visibility < 400 ? 8 : 0;
  const score = Math.max(8, Math.min(96, 72 + netMargin - visPenalty));

  if (netMargin >= 10 && visibility > 200) {
    return {
      netMargin,
      score,
      level: 'safe',
      statusLabel: 'SAFE CONNECTION',
      shortLabel: 'SAFE',
    };
  }
  if (netMargin >= 0) {
    return {
      netMargin,
      score,
      level: 'caution',
      statusLabel: 'TIGHT TRANSFER',
      shortLabel: 'TIGHT',
    };
  }
  return {
    netMargin,
    score,
    level: 'danger',
    statusLabel: 'AT RISK',
    shortLabel: 'AT RISK',
  };
}

export function formatMinutesSigned(minutes: number): string {
  return `${minutes >= 0 ? '+' : ''}${minutes}m`;
}

export function getRiskLevelFromBuffer(rawBuffer: number, paceMinutes: PaceMinutes): RiskLevel {
  const net = rawBuffer - paceMinutes;
  if (net >= 10) return 'safe';
  if (net >= 0) return 'caution';
  return 'danger';
}

export function getCurrentTime24h(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function getTodayIstIso(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function formatDateShort(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(dt);
}
