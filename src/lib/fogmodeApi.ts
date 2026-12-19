import type {
  AlternativePair,
  CorridorStationTelemetry,
  DirectTrainOption,
  PaceMinutes,
  RiskEvaluation,
  TrainPair,
} from '../types/rail';

const DEFAULT_API_BASE = 'https://v49cyyfmt8.execute-api.ap-south-1.amazonaws.com';

export const FOGMODE_API_URL = (
  (import.meta.env.VITE_FOGMODE_API_URL as string | undefined) || DEFAULT_API_BASE
).replace(/\/+$/, '');

export interface RoutesApiResponse {
  corridor: string;
  start: string;
  end: string;
  travelDate?: string;
  weekday?: string;
  junctionFilter: string;
  junctionsChecked?: string[];
  directTrains?: DirectTrainOption[];
  pairs: TrainPair[];
  alternatives: AlternativePair[];
  telemetry: CorridorStationTelemetry[];
  counts: {
    startTrains: number;
    endTrains: number;
    directTrains?: number;
    pairsReturned: number;
    alternativesReturned: number;
  };
  dataSource: string;
  generatedAt: string;
}

export interface RiskRequestPayload {
  pairId: string;
  pairTitle: string;
  junctionCode: string;
  scheduledGap: number;
  delay: number;
  pace: PaceMinutes;
  visibility?: number;
  patchyData: boolean;
  dispatchSns?: boolean;
  tripId?: string;
}

export interface RiskApiResponse {
  mode: 'risk' | 'simulate';
  pairId: string;
  junctionCode: string;
  visibilityMeters: number;
  visibilityLabel: string;
  visibilitySource: string;
  evaluation: RiskEvaluation;
  message: string;
  snsDispatched: boolean;
  snsMessageId: string | null;
  snsNote: string | null;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = 12000
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchCorridorRoutes(params: {
  start: string;
  end: string;
  junction?: string;
  pace: PaceMinutes;
  date?: string;
}): Promise<RoutesApiResponse> {
  const qs = new URLSearchParams({
    start: params.start,
    end: params.end,
    pace: String(params.pace),
  });
  if (params.date) {
    qs.set('date', params.date);
  }
  if (params.junction && !params.junction.toLowerCase().includes('(auto)')) {
    qs.set('junction', params.junction);
  }
  return fetchJsonWithTimeout<RoutesApiResponse>(`${FOGMODE_API_URL}/routes?${qs.toString()}`);
}

export async function evaluateRiskRemote(payload: RiskRequestPayload): Promise<RiskApiResponse> {
  return fetchJsonWithTimeout<RiskApiResponse>(`${FOGMODE_API_URL}/risk`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function simulateRiskRemote(payload: RiskRequestPayload): Promise<RiskApiResponse> {
  return fetchJsonWithTimeout<RiskApiResponse>(`${FOGMODE_API_URL}/simulate`, {
    method: 'POST',
    body: JSON.stringify({ ...payload, dispatchSns: true }),
  });
}
