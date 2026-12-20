import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertsView } from './components/AlertsView';
import { AlternativesView } from './components/AlternativesView';
import { AppShell } from './components/AppShell';
import { HomeView } from './components/HomeView';
import { SimulatorView } from './components/SimulatorView';
import {
  ALTERNATIVE_PAIRS,
  CORRIDOR_TELEMETRY,
  INITIAL_ALERT_HISTORY,
  INITIAL_TRACKED_CONNECTIONS,
  INITIAL_TRAIN_PAIRS,
  evaluateSimulation,
  extractStationCode,
  formatDateShort,
  formatMinutesSigned,
  getCurrentTime24h,
  getRiskLevelFromBuffer,
  getTodayIstIso,
  resolveStationCode,
} from './data/corridorData';
import { fetchCorridorRoutes, simulateRiskRemote } from './lib/fogmodeApi';
import type {
  AlertLogItem,
  AlternativePair,
  AppRoute,
  CorridorStationTelemetry,
  DirectTrainOption,
  PaceMinutes,
  SimulatorState,
  ThemeId,
  TrackedConnection,
  TrainPair,
} from './types/rail';

const STORAGE_KEY = 'fogmode_rail_state_v1';
const THEME_STORAGE_KEY = 'fogmode_rail_theme';
const VALID_THEMES: ThemeId[] = ['light', 'dark', 'neo-soft', 'neo-dark'];

function readInitialTheme(): ThemeId {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw && (VALID_THEMES as string[]).includes(raw)) {
      return raw as ThemeId;
    }
    return 'light';
  } catch {
    return 'light';
  }
}

interface PersistedState {
  selectedPairId: string;
  startStation: string;
  endStation: string;
  junctionStation: string;
  travelDate: string;
  pace: PaceMinutes;
  selectedFallbackId: string | null;
  trackedConnections: TrackedConnection[];
  alertHistory: AlertLogItem[];
  simulator: SimulatorState;
}

const DEFAULT_SIMULATOR: SimulatorState = {
  pairId: 'pair-12302-12418',
  visibility: 180,
  delay: 26,
  patchyData: false,
};

const DEFAULT_STATE: PersistedState = {
  selectedPairId: INITIAL_TRAIN_PAIRS[0].id,
  startStation: 'NDLS · New Delhi',
  endStation: 'BSB · Varanasi',
  junctionStation: '',
  travelDate: getTodayIstIso(),
  pace: 10,
  selectedFallbackId: null,
  trackedConnections: INITIAL_TRACKED_CONNECTIONS,
  alertHistory: INITIAL_ALERT_HISTORY,
  simulator: DEFAULT_SIMULATOR,
};

function readInitialRoute(): AppRoute {
  const hash = window.location.hash.replace('#', '').toLowerCase();
  if (hash === 'simulate' || hash === 'alternatives' || hash === 'alerts' || hash === 'home') {
    return hash;
  }
  return 'home';
}

function loadPersistedState(): PersistedState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const rawJunction = parsed.junctionStation ?? '';
    const cleanedJunction = rawJunction.toLowerCase().includes('(auto)') ? '' : rawJunction;
    const todayIst = getTodayIstIso();
    const rawDate = typeof parsed.travelDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.travelDate)
      ? parsed.travelDate
      : todayIst;
    const validDate = rawDate < todayIst ? todayIst : rawDate;
    return {
      ...DEFAULT_STATE,
      ...parsed,
      junctionStation: cleanedJunction,
      travelDate: validDate,
      simulator: {
        ...DEFAULT_SIMULATOR,
        ...(parsed.simulator ?? {}),
      },
      trackedConnections: Array.isArray(parsed.trackedConnections)
        ? parsed.trackedConnections
        : DEFAULT_STATE.trackedConnections,
      alertHistory: Array.isArray(parsed.alertHistory)
        ? parsed.alertHistory
        : DEFAULT_STATE.alertHistory,
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(readInitialRoute);
  const [state, setState] = useState<PersistedState>(loadPersistedState);
  const [theme, setTheme] = useState<ThemeId>(readInitialTheme);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [livePairs, setLivePairs] = useState<TrainPair[]>(INITIAL_TRAIN_PAIRS);
  const [liveAlternatives, setLiveAlternatives] = useState<AlternativePair[]>(ALTERNATIVE_PAIRS);
  const [liveDirectTrains, setLiveDirectTrains] = useState<DirectTrainOption[]>([]);
  const [liveTelemetry, setLiveTelemetry] = useState<CorridorStationTelemetry[]>(CORRIDOR_TELEMETRY);
  const [activeCorridor, setActiveCorridor] = useState<{ start: string; end: string }>({
    start: 'NDLS',
    end: 'BSB',
  });
  const [routesError, setRoutesError] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<'dynamodb-live' | 'fallback-local'>('fallback-local');
  const [isLoadingRoutes, setIsLoadingRoutes] = useState<boolean>(false);
  const [isDispatching, setIsDispatching] = useState<boolean>(false);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.classList.toggle('dark', theme === 'dark' || theme === 'neo-dark');
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in restricted browsing contexts
    }
  }, [state]);

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(readInitialRoute());
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const runRouteSearch = useCallback(
    async (opts?: {
      startInput?: string;
      endInput?: string;
      junctionInput?: string;
      dateOverride?: string;
      paceOverride?: PaceMinutes;
      manual?: boolean;
    }) => {
      const startInput = opts?.startInput ?? state.startStation;
      const endInput = opts?.endInput ?? state.endStation;
      const junctionInput = (opts?.junctionInput ?? state.junctionStation).trim();
      const travelDateValue = opts?.dateOverride ?? state.travelDate;
      const paceValue = opts?.paceOverride ?? state.pace;
      const isManual = Boolean(opts?.manual);

      const startCode = resolveStationCode(startInput);
      const endCode = resolveStationCode(endInput);

      if (!startCode || !endCode) {
        if (isManual) {
          setRoutesError(
            'Please choose valid Start and End stations from the dropdown (or enter exact station codes like TPJ, KRNT).'
          );
        }
        return;
      }

      if (startCode === endCode) {
        if (isManual) {
          setRoutesError('Start and End stations must be different.');
        }
        return;
      }

      let junctionCode: string | undefined;
      if (junctionInput && !junctionInput.toLowerCase().includes('(auto)')) {
        const resolvedJ = resolveStationCode(junctionInput);
        if (!resolvedJ) {
          if (isManual) {
            setRoutesError(
              `Unknown junction "${junctionInput}". Pick a station from the list or clear it for Auto.`
            );
          }
          return;
        }
        junctionCode = resolvedJ;
      }

      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      setIsLoadingRoutes(true);
      setRoutesError(null);

      try {
        const res = await fetchCorridorRoutes({
          start: startCode,
          end: endCode,
          junction: junctionCode,
          pace: paceValue,
          date: travelDateValue,
        });
        if (requestSeqRef.current !== seq) return;

        const nextPairs = Array.isArray(res.pairs) ? res.pairs : [];
        const nextAlts = Array.isArray(res.alternatives) ? res.alternatives : [];
        const nextDirect = Array.isArray(res.directTrains) ? res.directTrains : [];
        const nextTelemetry = Array.isArray(res.telemetry) ? res.telemetry : [];

        setActiveCorridor({ start: startCode, end: endCode });
        setLivePairs(nextPairs);
        setLiveAlternatives(nextAlts);
        setLiveDirectTrains(nextDirect);
        setLiveTelemetry(nextTelemetry);
        setDataSource('dynamodb-live');
        setRoutesError(null);

        if (nextPairs.length > 0) {
          setState((prev) => {
            const keepSelected = nextPairs.some((p) => p.id === prev.selectedPairId);
            const keepSim = nextPairs.some((p) => p.id === prev.simulator.pairId);
            return {
              ...prev,
              selectedPairId: keepSelected ? prev.selectedPairId : nextPairs[0].id,
              simulator: keepSim
                ? prev.simulator
                : {
                    ...prev.simulator,
                    pairId: nextPairs[0].id,
                    delay: nextPairs[0].leg1Delay,
                    visibility: Math.min(1000, nextPairs[0].visibilityMeters),
                  },
            };
          });
        }
      } catch (err) {
        if (requestSeqRef.current !== seq) return;
        const isDefaultCorridor = startCode === 'NDLS' && endCode === 'BSB' && !junctionCode;
        const detail =
          err instanceof Error && err.name === 'AbortError'
            ? 'Request timed out waiting for AWS API.'
            : 'Could not reach FogMode AWS API (check network or CORS origin).';

        setActiveCorridor({ start: startCode, end: endCode });
        setDataSource('fallback-local');
        setRoutesError(detail);

        // Never masquerade NDLS dummy data as another corridor's results
        if (isDefaultCorridor) {
          setLivePairs(INITIAL_TRAIN_PAIRS);
          setLiveAlternatives(ALTERNATIVE_PAIRS);
          setLiveDirectTrains([]);
          setLiveTelemetry(CORRIDOR_TELEMETRY);
        } else {
          setLivePairs([]);
          setLiveAlternatives([]);
          setLiveDirectTrains([]);
          setLiveTelemetry([]);
        }
      } finally {
        if (requestSeqRef.current === seq) {
          setIsLoadingRoutes(false);
        }
      }
    },
    [state.startStation, state.endStation, state.junctionStation, state.travelDate, state.pace]
  );

  // Auto-fetch when user selects valid stations, clears junction, changes date, or changes pace
  useEffect(() => {
    const startCode = resolveStationCode(state.startStation);
    const endCode = resolveStationCode(state.endStation);
    if (!startCode || !endCode || startCode === endCode) return;

    const junctionInput = state.junctionStation.trim();
    if (
      junctionInput &&
      !junctionInput.toLowerCase().includes('(auto)') &&
      !resolveStationCode(junctionInput)
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      void runRouteSearch();
    }, 300);

    return () => {
      window.clearTimeout(timer);
    };
  }, [state.startStation, state.endStation, state.junctionStation, state.travelDate, state.pace, runRouteSearch]);

  const handleNavigate = (nextRoute: AppRoute) => {
    setRoute(nextRoute);
    if (window.location.hash !== `#${nextRoute}`) {
      window.history.replaceState(null, '', `#${nextRoute}`);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSwapStations = () => {
    setState((prev) => ({
      ...prev,
      startStation: prev.endStation,
      endStation: prev.startStation,
    }));
  };

  const handleSelectPair = (pairId: string) => {
    setState((prev) => ({ ...prev, selectedPairId: pairId }));
  };

  const handleChangePace = (pace: PaceMinutes) => {
    setState((prev) => ({ ...prev, pace }));
  };

  const handleToggleTrackPair = (pair: TrainPair) => {
    setState((prev) => {
      const exists = prev.trackedConnections.some((t) => t.pairId === pair.id);
      if (exists) {
        return {
          ...prev,
          trackedConnections: prev.trackedConnections.filter((t) => t.pairId !== pair.id),
        };
      }
      const nextTracked: TrackedConnection = {
        id: `track-${pair.id}`,
        pairId: pair.id,
        title: pair.title,
        junctionCode: pair.junctionCode,
        rawBuffer: pair.rawBuffer,
        snsEnabled: true,
        status: getRiskLevelFromBuffer(pair.rawBuffer, prev.pace),
      };
      return {
        ...prev,
        trackedConnections: [nextTracked, ...prev.trackedConnections],
      };
    });
  };

  const handleUpdateSimulator = (patch: Partial<SimulatorState>) => {
    setState((prev) => ({
      ...prev,
      simulator: { ...prev.simulator, ...patch },
    }));
  };

  const handleDispatchAlert = async () => {
    const activePair =
      livePairs.find((p) => p.id === state.simulator.pairId) ?? livePairs[1] ?? livePairs[0];
    if (!activePair) return;
    setIsDispatching(true);
    try {
      const remote = await simulateRiskRemote({
        pairId: activePair.id,
        pairTitle: activePair.title,
        junctionCode: activePair.junctionCode,
        scheduledGap: activePair.scheduledGap,
        delay: state.simulator.delay,
        pace: state.pace,
        visibility: state.simulator.visibility,
        patchyData: state.simulator.patchyData,
      });

      const evaluation = remote.evaluation;
      const snsTag = remote.snsDispatched ? 'SNS sent via AWS' : 'Logged to DynamoDB';
      setToastMessage(`${remote.message} (${snsTag})`);

      const newLog: AlertLogItem = {
        id: `alert-sim-${Date.now()}`,
        title: `${activePair.title.split('→')[0].trim()} · ${evaluation.shortLabel}`,
        description: `${activePair.junctionCode} ${formatMinutesSigned(evaluation.netMargin)} net at ${remote.visibilityMeters}m vis · ${snsTag}`,
        time: getCurrentTime24h(),
        level: evaluation.level,
        icon: evaluation.level === 'danger' ? 'danger' : evaluation.level === 'caution' ? 'warning' : 'safe',
        isUserGenerated: true,
      };

      setState((prev) => ({
        ...prev,
        alertHistory: [newLog, ...prev.alertHistory],
      }));
    } catch {
      const evaluation = evaluateSimulation(
        activePair,
        state.simulator.visibility,
        state.simulator.delay,
        state.pace,
        state.simulator.patchyData
      );
      const msg = `Connection at ${activePair.junctionCode} evaluated locally as ${evaluation.statusLabel} (${formatMinutesSigned(evaluation.netMargin)} net, ${state.simulator.visibility}m vis). API unreachable.`;
      setToastMessage(msg);

      const newLog: AlertLogItem = {
        id: `alert-sim-${Date.now()}`,
        title: `${activePair.title.split('→')[0].trim()} · ${evaluation.shortLabel}`,
        description: `${activePair.junctionCode} ${formatMinutesSigned(evaluation.netMargin)} net at ${state.simulator.visibility}m vis · Local fallback`,
        time: getCurrentTime24h(),
        level: evaluation.level,
        icon: evaluation.level === 'danger' ? 'danger' : evaluation.level === 'caution' ? 'warning' : 'safe',
        isUserGenerated: true,
      };

      setState((prev) => ({
        ...prev,
        alertHistory: [newLog, ...prev.alertHistory],
      }));
    } finally {
      setIsDispatching(false);
    }
  };

  const handleResetSimulator = () => {
    setToastMessage(null);
    setState((prev) => ({
      ...prev,
      simulator: DEFAULT_SIMULATOR,
    }));
  };

  const handleSelectFallback = (alt: AlternativePair) => {
    setState((prev) => {
      const alreadyTracked = prev.trackedConnections.some((t) => t.pairId === alt.id);
      const nextTracked: TrackedConnection[] = alreadyTracked
        ? prev.trackedConnections
        : [
            {
              id: `track-${alt.id}`,
              pairId: alt.id,
              title: alt.title,
              junctionCode: alt.junctionCode,
              rawBuffer: alt.rawBuffer,
              snsEnabled: true,
              status: getRiskLevelFromBuffer(alt.rawBuffer, prev.pace),
            },
            ...prev.trackedConnections,
          ];

      const switchLog: AlertLogItem = {
        id: `alert-alt-${Date.now()}`,
        title: `Switched to Fallback Pair`,
        description: `${alt.title} (${formatMinutesSigned(alt.rawBuffer)} raw buffer at ${alt.junctionCode})`,
        time: getCurrentTime24h(),
        level: 'safe',
        icon: 'sns',
        isUserGenerated: true,
      };

      return {
        ...prev,
        selectedFallbackId: alt.id,
        trackedConnections: nextTracked,
        alertHistory: [switchLog, ...prev.alertHistory],
      };
    });
  };

  const handleToggleSns = (id: string) => {
    setState((prev) => ({
      ...prev,
      trackedConnections: prev.trackedConnections.map((t) =>
        t.id === id ? { ...t, snsEnabled: !t.snsEnabled } : t
      ),
    }));
  };

  const handleRemoveTracked = (id: string) => {
    setState((prev) => ({
      ...prev,
      trackedConnections: prev.trackedConnections.filter((t) => t.id !== id),
    }));
  };

  const handleResetHistory = () => {
    setState((prev) => ({
      ...prev,
      alertHistory: INITIAL_ALERT_HISTORY,
    }));
  };

  const startCode = resolveStationCode(state.startStation) ?? extractStationCode(state.startStation, activeCorridor.start);
  const endCode = resolveStationCode(state.endStation) ?? extractStationCode(state.endStation, activeCorridor.end);
  const corridorLabel = `${startCode} → ${endCode} · ${formatDateShort(state.travelDate)}`;
  const activeSelectedPair =
    livePairs.find((p) => p.id === state.selectedPairId) ?? livePairs[0] ?? null;

  return (
    <AppShell
      activeRoute={route}
      onNavigate={handleNavigate}
      corridorLabel={corridorLabel}
      patchyData={state.simulator.patchyData}
      alertCount={state.alertHistory.length}
      theme={theme}
      onChangeTheme={setTheme}
    >
      {route === 'home' && (
        <HomeView
          pairs={livePairs}
          directTrains={liveDirectTrains}
          selectedPairId={state.selectedPairId}
          onSelectPair={handleSelectPair}
          startStation={state.startStation}
          endStation={state.endStation}
          junctionStation={state.junctionStation}
          travelDate={state.travelDate}
          onChangeStartStation={(startStation) => setState((prev) => ({ ...prev, startStation }))}
          onChangeEndStation={(endStation) => setState((prev) => ({ ...prev, endStation }))}
          onChangeJunctionStation={(junctionStation) =>
            setState((prev) => ({ ...prev, junctionStation }))
          }
          onChangeTravelDate={(travelDate) => setState((prev) => ({ ...prev, travelDate }))}
          onSwapStations={handleSwapStations}
          onSearch={() => void runRouteSearch({ manual: true })}
          pace={state.pace}
          onChangePace={handleChangePace}
          trackedConnections={state.trackedConnections}
          onToggleTrackPair={handleToggleTrackPair}
          onNavigate={handleNavigate}
          telemetry={liveTelemetry}
          activeCorridor={activeCorridor}
          routesError={routesError}
          isLoadingRoutes={isLoadingRoutes}
          dataSource={dataSource}
        />
      )}

      {route === 'simulate' && (
        <SimulatorView
          pairs={livePairs}
          simulator={state.simulator}
          pace={state.pace}
          toastMessage={toastMessage}
          isDispatching={isDispatching}
          onUpdateSimulator={handleUpdateSimulator}
          onDispatchAlert={handleDispatchAlert}
          onDismissToast={() => setToastMessage(null)}
          onResetSimulator={handleResetSimulator}
          onNavigate={handleNavigate}
        />
      )}

      {route === 'alternatives' && (
        <AlternativesView
          alternatives={liveAlternatives}
          selectedFallbackId={state.selectedFallbackId}
          selectedPair={activeSelectedPair}
          corridorLabel={`${activeCorridor.start} → ${activeCorridor.end}`}
          pace={state.pace}
          onSelectFallback={handleSelectFallback}
        />
      )}

      {route === 'alerts' && (
        <AlertsView
          trackedConnections={state.trackedConnections}
          alertHistory={state.alertHistory}
          pace={state.pace}
          onToggleSns={handleToggleSns}
          onRemoveTracked={handleRemoveTracked}
          onResetHistory={handleResetHistory}
        />
      )}
    </AppShell>
  );
}
