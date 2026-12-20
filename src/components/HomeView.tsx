import {
  ArrowsDownUp,
  Bell,
  BellSimple,
  CalendarBlank,
  FlagCheckered,
  MagnifyingGlass,
  MapPin,
  Train,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  PACE_OPTIONS,
  addDaysIso,
  evaluatePairRisk,
  extractStationCode,
  formatDateShort,
  formatMinutesSigned,
  getTodayIstIso,
} from '../data/corridorData';
import type {
  AppRoute,
  CorridorStationTelemetry,
  DirectTrainOption,
  PaceMinutes,
  TrackedConnection,
  TrainPair,
} from '../types/rail';
import { StationInput } from './StationInput';
import { StatusBadge, getRiskBarColor, getRiskTextColor } from './StatusBadge';

interface HomeViewProps {
  pairs: TrainPair[];
  directTrains?: DirectTrainOption[];
  selectedPairId: string;
  onSelectPair: (pairId: string) => void;
  startStation: string;
  endStation: string;
  junctionStation: string;
  travelDate: string;
  onChangeStartStation: (value: string) => void;
  onChangeEndStation: (value: string) => void;
  onChangeJunctionStation: (value: string) => void;
  onChangeTravelDate: (value: string) => void;
  onSwapStations: () => void;
  onSearch: () => void;
  pace: PaceMinutes;
  onChangePace: (pace: PaceMinutes) => void;
  trackedConnections: TrackedConnection[];
  onToggleTrackPair: (pair: TrainPair) => void;
  onNavigate: (route: AppRoute) => void;
  telemetry?: CorridorStationTelemetry[];
  activeCorridor?: { start: string; end: string };
  routesError?: string | null;
  isLoadingRoutes?: boolean;
  dataSource?: 'dynamodb-live' | 'fallback-local';
}

export function HomeView({
  pairs,
  directTrains = [],
  selectedPairId,
  onSelectPair,
  startStation,
  endStation,
  junctionStation,
  travelDate,
  onChangeStartStation,
  onChangeEndStation,
  onChangeJunctionStation,
  onChangeTravelDate,
  onSwapStations,
  onSearch,
  pace,
  onChangePace,
  trackedConnections,
  onToggleTrackPair,
  onNavigate,
  telemetry,
  activeCorridor,
  routesError = null,
  isLoadingRoutes = false,
  dataSource = 'fallback-local',
}: HomeViewProps) {
  const telemetryItems = telemetry ?? [];
  const selectedPair = pairs.find((p) => p.id === selectedPairId) ?? pairs[0] ?? null;
  const evaluation = selectedPair ? evaluatePairRisk(selectedPair, pace) : null;

  const normalizedJunction = junctionStation.trim().toLowerCase();
  const junctionCodeFilter = extractStationCode(junctionStation, '').toLowerCase();
  const isDefaultAutoJunction =
    !normalizedJunction || normalizedJunction.includes('(auto)');

  const filteredPairs = isDefaultAutoJunction
    ? pairs
    : pairs.filter(
        (pair) =>
          pair.junctionCode.toLowerCase() === junctionCodeFilter ||
          pair.junctionCode.toLowerCase().includes(normalizedJunction) ||
          pair.junctionName.toLowerCase().includes(normalizedJunction) ||
          pair.title.toLowerCase().includes(normalizedJunction)
      );

  const displayPairs = filteredPairs.length > 0 ? filteredPairs : pairs;
  const isSelectedTracked = selectedPair
    ? trackedConnections.some((t) => t.pairId === selectedPair.id)
    : false;
  const corridorText = activeCorridor
    ? `${activeCorridor.start} → ${activeCorridor.end}`
    : 'selected corridor';
  const todayIst = getTodayIstIso();
  const maxDateIst = addDaysIso(todayIst, 120);
  const travelDateLabel = formatDateShort(travelDate);
  const isWithinForecastWindow = travelDate <= addDaysIso(todayIst, 15);

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start">
      {/* LEFT COLUMN: SAFETY SUMMARY + ROUTE SEARCH */}
      <div className="md:col-span-5 flex flex-col gap-4 md:gap-6">
        {/* CONNECTION SAFETY SUMMARY */}
        <section
          aria-label="Connection Safety Summary"
          className="nb-card bg-surface-container border border-outline rounded-lg p-5 shadow-card flex flex-col gap-3"
        >
          {selectedPair && evaluation ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <StatusBadge level={evaluation.level} label={evaluation.statusLabel} showIcon />
                <span
                  className={`font-display text-[22px] leading-7 tracking-[-0.02em] font-bold tabular-nums ${getRiskTextColor(evaluation.level)}`}
                >
                  {evaluation.score}%
                </span>
              </div>

              <div className="nb-progress-track w-full h-1.5 rounded-full bg-surface-container-low overflow-hidden">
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
                  onClick={() =>
                    onNavigate(evaluation.level === 'danger' ? 'alternatives' : 'simulate')
                  }
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-sm px-1 py-0.5"
                >
                  {evaluation.level === 'danger' ? 'View fallbacks →' : 'Stress-test risk →'}
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-2 py-2">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.04em]">
                {corridorText}
              </span>
              <h2 className="font-title text-[16px] leading-[22px] font-semibold text-on-surface">
                {isLoadingRoutes
                  ? 'Checking AWS schedules...'
                  : routesError
                    ? 'Live schedule fetch failed'
                    : 'No transfer connection selected'}
              </h2>
              <p className="text-xs text-on-surface-muted">
                {isLoadingRoutes
                  ? 'Querying FogModeSchedules in DynamoDB and fetching Open-Meteo visibility.'
                  : routesError
                    ? routesError
                    : 'Choose valid stations and click Find Connections, or pick a specific junction.'}
              </p>
            </div>
          )}
        </section>

        {/* ROUTE SEARCH & TRANSFER PACE CARD */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSearch();
          }}
          aria-label="Route Search"
          className="nb-card bg-surface-container border border-outline rounded-lg p-5 shadow-card flex flex-col gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-[18px] leading-6 tracking-[-0.01em] font-bold text-on-surface">
              Plan Connection
            </h2>
            <button
              type="button"
              aria-label="Swap start and end stations"
              onClick={onSwapStations}
              className="nb-btn-neutral inline-flex items-center justify-center w-9 h-9 rounded-DEFAULT bg-surface-container-low border border-outline text-on-surface-muted hover:text-primary hover:border-primary/40 active:scale-[0.97] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              <ArrowsDownUp weight="bold" className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                Start Station
              </span>
              <StationInput
                ariaLabel="Start Station"
                value={startStation}
                onChange={onChangeStartStation}
                placeholder="City or code"
                icon={<MapPin weight="fill" className="w-3.5 h-3.5 text-primary" />}
              />
            </div>

            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                End Station
              </span>
              <StationInput
                ariaLabel="End Station"
                value={endStation}
                onChange={onChangeEndStation}
                placeholder="City or code"
                icon={<FlagCheckered weight="fill" className="w-3.5 h-3.5 text-safe" />}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                  Junction (Optional)
                </span>
                {!isDefaultAutoJunction && (
                  <button
                    type="button"
                    onClick={() => onChangeJunctionStation('')}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Clear (Auto)
                  </button>
                )}
              </div>
              <StationInput
                ariaLabel="Junction (Optional)"
                value={junctionStation}
                onChange={onChangeJunctionStation}
                placeholder="Auto (best hub)"
              />
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                Travel Date
              </span>
              <div className="relative flex items-center">
                <CalendarBlank
                  weight="fill"
                  className="w-3.5 h-3.5 text-primary absolute left-3 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="date"
                  aria-label="Travel Date"
                  value={travelDate}
                  min={todayIst}
                  max={maxDateIst}
                  onChange={(e) => {
                    if (e.target.value) onChangeTravelDate(e.target.value);
                  }}
                  className="nb-input w-full pl-8 pr-2 py-2 rounded-DEFAULT bg-surface-container-low border border-outline-bright text-on-surface text-xs font-normal focus:bg-surface-container focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-colors"
                />
              </div>
              <span className="text-[11px] text-on-surface-muted">
                {isWithinForecastWindow
                  ? `${travelDateLabel} · Live fog forecast`
                  : `${travelDateLabel} · Weekday schedule only`}
              </span>
            </label>
          </div>

          {/* Transfer Pace Selector */}
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
              Transfer Pace
            </span>
            <div
              role="tablist"
              aria-label="Transfer pace"
              className="nb-tablist grid grid-cols-3 gap-1 p-1 rounded-DEFAULT bg-surface-container-low border border-outline"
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
                        ? 'nb-tab-active bg-primary dark:bg-blue-600 text-on-primary dark:text-white'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoadingRoutes}
            className="nb-btn-primary w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-primary dark:bg-blue-600 text-on-primary dark:text-white text-sm font-semibold leading-[18px] tracking-[0.01em] hover:opacity-95 active:scale-[0.98] disabled:opacity-60 disabled:cursor-wait transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            <MagnifyingGlass weight="bold" className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isLoadingRoutes ? 'Searching AWS...' : 'Find Connections'}</span>
          </button>
        </form>
      </div>

      {/* RIGHT COLUMN: CONNECTING PAIRS + CORRIDOR TELEMETRY */}
      <div className="md:col-span-7 flex flex-col gap-4 md:gap-6">
        <section
          aria-label="Connecting Train Pairs"
          className="nb-card-md md:bg-surface-container md:border md:border-outline md:rounded-lg md:p-5 md:shadow-card flex flex-col gap-3 md:gap-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-[18px] leading-6 tracking-[-0.01em] font-bold text-on-surface">
                Connecting Pairs
              </h2>
              <p className="hidden md:block text-xs text-on-surface-muted mt-0.5">
                {corridorText} · {travelDateLabel} · Filtered by train running days
              </p>
            </div>
            <span className="font-mono text-xs text-on-surface-muted tabular-nums whitespace-nowrap shrink-0">
              {isLoadingRoutes
                ? 'Syncing AWS...'
                : `${displayPairs.length} ${displayPairs.length === 1 ? 'match' : 'matches'}${dataSource === 'dynamodb-live' ? ' · live' : ''}`}
            </span>
          </div>

          {routesError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 text-xs text-danger bg-danger/10 border border-danger/25 rounded-DEFAULT px-3 py-2.5"
            >
              <WarningCircle weight="fill" className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold">Unable to load live routes for {corridorText}</p>
                <p className="text-on-surface-muted mt-0.5">{routesError}</p>
              </div>
              <button
                type="button"
                onClick={onSearch}
                className="font-semibold text-primary hover:underline cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {!isDefaultAutoJunction && pairs.length > 0 && filteredPairs.length === 0 && (
            <p className="text-xs text-caution bg-caution/10 border border-caution/25 rounded-DEFAULT px-3 py-2">
              No exact match for &ldquo;{junctionStation}&rdquo;. Showing all corridor pairs.
            </p>
          )}

          {directTrains.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-DEFAULT bg-safe/5 border border-safe/20 px-3 py-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-safe">
                <Train weight="fill" className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {directTrains.length} direct {directTrains.length === 1 ? 'train' : 'trains'} (no transfer needed)
                </span>
              </div>
              <div className="flex flex-col gap-1">
                {directTrains.slice(0, 3).map((dt) => (
                  <div
                    key={dt.trainNumber}
                    className="flex items-center justify-between gap-2 text-xs text-on-surface"
                  >
                    <span className="truncate font-medium">
                      {dt.title}
                      {dt.runningDays && (
                        <span className="ml-1.5 text-[11px] font-normal text-on-surface-muted">
                          ({dt.runningDays})
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-on-surface-muted tabular-nums shrink-0">
                      {dt.schedule}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {displayPairs.length === 0 ? (
            <div className="rounded-DEFAULT border border-dashed border-outline-bright bg-surface-container-low px-4 py-8 text-center flex flex-col items-center gap-2">
              <p className="text-sm font-semibold text-on-surface">
                {isLoadingRoutes
                  ? `Searching connections for ${corridorText}...`
                  : routesError
                    ? `No live data loaded for ${corridorText}`
                    : `No transfer pairs found for ${corridorText}`}
              </p>
              <p className="text-xs text-on-surface-muted max-w-md">
                {isLoadingRoutes
                  ? 'Checking nearest corridor junctions in DynamoDB.'
                  : routesError
                    ? 'Fix the connection error above and click Retry.'
                    : 'Try clearing or changing the optional Junction filter (for example, pick a major hub along your route).'}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {displayPairs.map((pair) => {
                const pairEval = evaluatePairRisk(pair, pace);
                const isSelected = selectedPair?.id === pair.id;
                return (
                  <button
                    key={pair.id}
                    type="button"
                    onClick={() => onSelectPair(pair.id)}
                    aria-pressed={isSelected}
                    className={`w-full text-left p-4 rounded-lg md:rounded-DEFAULT transition-colors duration-150 cursor-pointer flex flex-col gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                      isSelected
                        ? 'nb-subcard nb-subcard-active bg-surface-container md:bg-surface border border-primary ring-1 ring-primary/20 shadow-card md:shadow-none'
                        : 'nb-subcard bg-surface-container md:bg-surface border border-outline hover:border-outline-bright shadow-card md:shadow-none'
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
                        <span className="text-xs text-on-surface-muted">
                          {pair.platforms}
                          {pair.runningDaysLabel ? ` · ${pair.runningDaysLabel}` : ''}
                        </span>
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
          )}
        </section>

        {/* CORRIDOR TELEMETRY BAR */}
        {telemetryItems.length > 0 && (
          <section
            aria-label="Corridor Visibility Telemetry"
            className="nb-card bg-surface-container border border-outline rounded-lg p-4 shadow-card grid grid-cols-1 sm:grid-cols-3 gap-4"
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
        )}
      </div>
    </div>
  );
}
