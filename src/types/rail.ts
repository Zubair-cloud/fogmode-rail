export type AppRoute = 'home' | 'simulate' | 'alternatives' | 'alerts';

export type ThemeId = 'light' | 'dark' | 'neo-soft' | 'neo-dark';

export type RiskLevel = 'safe' | 'caution' | 'danger';

export type PaceMinutes = 5 | 10 | 18;

export interface TrainPair {
  id: string;
  title: string;
  junctionCode: string;
  junctionName: string;
  schedule: string;
  platforms: string;
  platformWalkLabel: string;
  leg1Delay: number;
  scheduledGap: number;
  rawBuffer: number;
  visibilityMeters: number;
  visibilityLabel: string;
  baseScore: number;
  isSamePlatform?: boolean;
  runningDaysLabel?: string;
  leg1RunningDays?: string;
  leg2RunningDays?: string;
  visibilitySource?: string;
}

export interface AlternativePair {
  id: string;
  title: string;
  junctionCode: string;
  schedule: string;
  details: string;
  rawBuffer: number;
  visibilityMeters: number;
  baseScore: number;
  recommended: boolean;
  runningDaysLabel?: string;
}

export interface TrackedConnection {
  id: string;
  pairId: string;
  title: string;
  junctionCode: string;
  rawBuffer: number;
  snsEnabled: boolean;
  status: RiskLevel;
}

export interface AlertLogItem {
  id: string;
  title: string;
  description: string;
  time: string;
  level: RiskLevel;
  icon: 'danger' | 'warning' | 'wifi-slash' | 'safe' | 'sns';
  isUserGenerated?: boolean;
}

export interface SimulatorState {
  pairId: string;
  visibility: number;
  delay: number;
  patchyData: boolean;
}

export interface RiskEvaluation {
  netMargin: number;
  score: number;
  level: RiskLevel;
  statusLabel: string;
  shortLabel: string;
}

export interface CorridorStationTelemetry {
  code: string;
  label: string;
  visibilityText: string;
  level: RiskLevel;
}

export interface StationOption {
  code: string;
  name: string;
  label: string;
}

export interface DirectTrainOption {
  trainNumber: string;
  title: string;
  schedule: string;
  durationMin: number;
  runningDays?: string;
}
