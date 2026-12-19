import {
  ArrowsDownUp,
  Bell,
  BellSimple,
  FlagCheckered,
  MapPin,
} from '@phosphor-icons/react';
import {
  CORRIDOR_TELEMETRY,
  PACE_OPTIONS,
  POPULAR_STATIONS,
  evaluatePairRisk,
  formatMinutesSigned,
} from '../data/corridorData';
import type {
  AppRoute,
  CorridorStationTelemetry,
  PaceMinutes,
  TrackedConnection,
  TrainPair,
} from '../types/rail';
import { StatusBadge, getRiskBarColor, getRiskTextColor } from './StatusBadge';

interface HomeViewProps {
  pairs: TrainPair[];
  selectedPairId: string;
  onSelectPair: (pairId: string) => void;
  startStation: string;
  endStation: string;
  junctionStation: string;
  onChangeStartStation: (value: string) => void;
  onChangeEndStation: (value: string) => void;
  onChangeJunctionStation: (value: string) => void;
  onSwapStations: () => void;
  pace: PaceMinutes;
  onChangePace: (pace: PaceMinutes) => void;
  trackedConnections: TrackedConnection[];
  onToggleTrackPair: (pair: TrainPair) => void;
  onNavigate: (route: AppRoute) => void;
  telemetry?: CorridorStationTelemetry[];
  isLoadingRoutes?: boolean;
  dataSource?: 'dynamodb-live' | 'fallback-local';
}

export function HomeView({
  pairs,
  selectedPairId,
  onSelectPair,
  startStation,
  endStation,
  junctionStation,
  onChangeStartStation,
  onChangeEndStation,
  onChangeJunctionStation,
  onSwapStations,
  pace,
  onChangePace,
  trackedConnections,
  onToggleTrackPair,
  onNavigate,
  telemetry,
  isLoadingRoutes = false,
  dataSource = 'fallback-local',
}: HomeViewProps) {
  const telemetryItems = telemetry && telemetry.length > 0 ? telemetry : CORRIDOR_TELEMETRY;
  const selectedPair = pairs.find((p) => p.id === selectedPairId) ?? pairs[0];
  const evaluation = evaluatePairRisk(selectedPair, pace);

  const normalizedJunction = junctionStation.trim().toLowerCase();
  const isDefaultAutoJunction =
    !normalizedJunction || normalizedJunction.includes('(auto)');

  const filteredPairs = isDefaultAutoJunction
    ? pairs
    : pairs.filter(
        (pair) =>
          pair.junctionCode.toLowerCase().includes(normalizedJunction) ||
          pair.junctionName.toLowerCase().includes(normalizedJunction) ||
          pair.title.toLowerCase().includes(normalizedJunction)
      );

  const displayPairs = filteredPairs.length > 0 ? filteredPairs : pairs;
  const isSelectedTracked = trackedConnections.some((t) => t.pairId === selectedPair.id);

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start">
      {/* LEFT COLUMN: SAFETY SUMMARY + ROUTE SEARCH */}
      <div className="md:col-span-5 flex flex-col gap-4 md:gap-6">
        {/* CONNECTION SAFETY SUMMARY */}
        <section
          aria-label="Connection Safety Summary"
          className="bg-surface-container border border-outline rounded-lg p-5 shadow-card flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <StatusBadge level={evaluation.level} label={evaluation.statusLabel} showIcon />
            <span
              className={`font-display text-[22px] leading-7 tracking-[-0.02em] font-bold tabular-nums ${getRiskTextColor(evaluation.level)}`}
            >
              {evaluation.score}%
            </span>
          </div>

          <div className="w-full h-1.5 rounded-full bg-surface-container-low overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-150 ease-out ${getRiskBarColor(evaluation.level)}`}
              style={{ width: `${evaluation.score}%` }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <h2 className="font-title text-[16px] leading-[22px] font-semibold text-on-surface text-balance">
              {selectedPair.title}
            </h2>
            <p className="text-xs text-on-surface-muted text-balance">
              {selectedPair.junctionName}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-outline">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                Visibility
              </span>
              <span
                className={`font-mono text-[13px] leading-[18px] font-semibold tabular-nums ${
                  selectedPair.visibilityMeters <= 100
                    ? 'text-danger'
                    : selectedPair.visibilityMeters <= 250
                      ? 'text-caution'
                      : 'text-safe'
                }`}
              >
                {selectedPair.visibilityLabel}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                Transfer Buffer
              </span>
              <span
                className={`font-mono text-[13px] leading-[18px] font-semibold tabular-nums ${getRiskTextColor(evaluation.level)}`}
              >
                {formatMinutesSigned(evaluation.netMargin)} net
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline">
            <button
              type="button"
              onClick={() => onToggleTrackPair(selectedPair)}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-sm px-1 py-0.5 ${
                isSelectedTracked
                  ? 'text-safe hover:text-safe/80'
                  : 'text-on-surface-muted hover:text-primary'
              }`}
            >
              {isSelectedTracked ? (
                <Bell weight="fill" className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <BellSimple className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{isSelectedTracked ? 'Tracking alert on' : 'Track connection'}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate(evaluation.level === 'danger' ? 'alternatives' : 'simulate')}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-sm px-1 py-0.5"
            >
              {evaluation.level === 'danger' ? 'View fallbacks →' : 'Stress-test risk →'}
            </button>
          </div>
        </section>

        {/* ROUTE SEARCH & TRANSFER PACE CARD */}
        <section
          aria-label="Route Search"
          className="bg-surface-container border border-outline rounded-lg p-5 shadow-card flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-[18px] leading-6 tracking-[-0.01em] font-bold text-on-surface">
              Plan Connection
            </h2>
            <button
              type="button"
              aria-label="Swap start and end stations"
              onClick={onSwapStations}
              className="inline-flex items-center justify-center w-9 h-9 rounded-DEFAULT bg-surface-container-low border border-outline text-on-surface-muted hover:text-primary hover:border-primary/40 active:scale-[0.97] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <ArrowsDownUp weight="bold" className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <datalist id="fogmode-stations">
            {POPULAR_STATIONS.map((station) => (
              <option key={station} value={station} />
            ))}
          </datalist>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                Start Station
              </span>
              <div className="relative flex items-center">
                <span aria-hidden="true" className="absolute left-3 text-primary pointer-events-none">
                  <MapPin weight="fill" className="w-3.5 h-3.5" />
                </span>
                <input
                  type="text"
                  list="fogmode-stations"
                  value={startStation}
                  onChange={(e) => onChangeStartStation(e.target.value)}
                  className="w-full pl-8 pr-2 py-2 rounded-DEFAULT bg-surface-container-low border border-outline-bright text-on-surface text-xs font-normal focus:bg-surface-container focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-colors"
                />
              </div>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                End Station
              </span>
              <div className="relative flex items-center">
                <span aria-hidden="true" className="absolute left-3 text-safe pointer-events-none">
                  <FlagCheckered weight="fill" className="w-3.5 h-3.5" />
                </span>
                <input
                  type="text"
                  list="fogmode-stations"
                  value={endStation}
                  onChange={(e) => onChangeEndStation(e.target.value)}
                  className="w-full pl-8 pr-2 py-2 rounded-DEFAULT bg-surface-container-low border border-outline-bright text-on-surface text-xs font-normal focus:bg-surface-container focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-colors"
                />
              </div>
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                Junction (Optional)
              </span>
              {!isDefaultAutoJunction && (
                <button
                  type="button"
                  onClick={() => onChangeJunctionStation('CNB · Kanpur Central (Auto)')}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  Reset filter
                </button>
              )}
            </div>
            <input
              type="text"
              value={junctionStation}
              onChange={(e) => onChangeJunctionStation(e.target.value)}
              placeholder="e.g. CNB or PRYJ"
              className="w-full px-3 py-2 rounded-DEFAULT bg-surface-container-low border border-outline-bright text-on-surface text-xs font-normal focus:bg-surface-container focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-colors"
            />
          </label>

          {/* Transfer Pace Selector */}
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
              Transfer Pace
            </span>
            <div
              role="tablist"
              aria-label="Transfer pace"
              className="grid grid-cols-3 gap-1 p-1 rounded-DEFAULT bg-surface-container-low border border-outline"
            >
              {PACE_OPTIONS.map((option) => {
                const isActive = pace === option.minutes;
                return (
                  <button
                    key={option.minutes}
                    role="tab"
                    type="button"
                    aria-selected={isActive}
                    onClick={() => onChangePace(option.minutes)}
                    className={`py-2 px-2 rounded-sm text-xs font-semibold leading-none tracking-[0.02em] transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                      isActive
                        ? 'bg-primary dark:bg-blue-600 text-on-primary dark:text-white'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {/* RIGHT COLUMN: CONNECTING PAIRS + CORRIDOR TELEMETRY */}
      <div className="md:col-span-7 flex flex-col gap-4 md:gap-6">
        <section
          aria-label="Connecting Train Pairs"
          className="md:bg-surface-container md:border md:border-outline md:rounded-lg md:p-5 md:shadow-card flex flex-col gap-3 md:gap-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-[18px] leading-6 tracking-[-0.01em] font-bold text-on-surface">
                Connecting Pairs
              </h2>
              <p className="hidden md:block text-xs text-on-surface-muted mt-0.5">
                Select a Leg 1 → Leg 2 pair to inspect junction transfer risk
              </p>
            </div>
            <span className="font-mono text-xs text-on-surface-muted tabular-nums whitespace-nowrap shrink-0">
              {isLoadingRoutes
                ? 'Syncing AWS...'
                : `${displayPairs.length} ${displayPairs.length === 1 ? 'match' : 'matches'}${dataSource === 'dynamodb-live' ? ' · live' : ''}`}
            </span>
          </div>

          {!isDefaultAutoJunction && filteredPairs.length === 0 && (
            <p className="text-xs text-caution bg-caution/10 border border-caution/25 rounded-DEFAULT px-3 py-2">
              No exact match for &ldquo;{junctionStation}&rdquo;. Showing all corridor pairs.
            </p>
          )}

          <div className="flex flex-col gap-3">
            {displayPairs.map((pair) => {
              const pairEval = evaluatePairRisk(pair, pace);
              const isSelected = pair.id === selectedPair.id;
              return (
                <button
                  key={pair.id}
                  type="button"
                  onClick={() => onSelectPair(pair.id)}
                  aria-pressed={isSelected}
                  className={`w-full text-left p-4 rounded-lg md:rounded-DEFAULT transition-colors duration-150 cursor-pointer flex flex-col gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                    isSelected
                      ? 'bg-surface-container md:bg-surface border border-primary ring-1 ring-primary/20 shadow-card md:shadow-none'
                      : 'bg-surface-container md:bg-surface border border-outline hover:border-outline-bright shadow-card md:shadow-none'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 w-full">
                    <h3 className="font-title text-[14px] md:text-[16px] leading-5 md:leading-[22px] font-semibold text-on-surface truncate">
                      {pair.title}
                    </h3>
                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`font-mono text-xs font-medium tabular-nums ${getRiskTextColor(pairEval.level)}`}
                      >
                        {formatMinutesSigned(pair.rawBuffer)}
                      </span>
                      <span className="hidden md:inline-flex">
                        <StatusBadge level={pairEval.level} label={pairEval.shortLabel} />
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-1 md:gap-3 w-full">
                    <span className="font-mono text-xs text-on-surface-muted tabular-nums">
                      {pair.schedule}
                    </span>
                    <div className="flex items-center justify-between gap-2 pt-1.5 md:pt-0 border-t md:border-t-0 border-outline">
                      <span className="text-xs text-on-surface-muted">{pair.platforms}</span>
                      <span
                        className={`md:hidden text-xs font-semibold tracking-[0.04em] ${getRiskTextColor(pairEval.level)}`}
                      >
                        {pairEval.shortLabel}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* CORRIDOR TELEMETRY BAR */}
        <section
          aria-label="Corridor Visibility Telemetry"
          className="bg-surface-container border border-outline rounded-lg p-4 shadow-card grid grid-cols-1 sm:grid-cols-3 gap-4"
        >
          {telemetryItems.map((station) => (
            <div key={station.code} className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                {station.label}
              </span>
              <span
                className={`font-mono text-[13px] leading-[18px] font-semibold tabular-nums ${
                  station.level === 'danger'
                    ? 'text-danger'
                    : station.level === 'caution'
                      ? 'text-caution'
                      : 'text-on-surface'
                }`}
              >
                {station.visibilityText}
              </span>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
