import { useEffect, useState } from 'react';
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
  formatMinutesSigned,
  getCurrentTime24h,
  getRiskLevelFromBuffer,
} from './data/corridorData';
import { fetchCorridorRoutes, simulateRiskRemote } from './lib/fogmodeApi';
import type {
  AlertLogItem,
  AlternativePair,
  AppRoute,
  CorridorStationTelemetry,
  PaceMinutes,
  SimulatorState,
  TrackedConnection,
  TrainPair,
} from './types/rail';

const STORAGE_KEY = 'fogmode_rail_state_v1';
const THEME_STORAGE_KEY = 'fogmode_rail_theme';

function readInitialDark(): boolean {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  } catch {
    return false;
  }
}

interface PersistedState {
  selectedPairId: string;
  startStation: string;
  endStation: string;
  junctionStation: string;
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
  junctionStation: 'CNB · Kanpur Central (Auto)',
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
    return {
      ...DEFAULT_STATE,
      ...parsed,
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
  const [isDark, setIsDark] = useState<boolean>(readInitialDark);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [livePairs, setLivePairs] = useState<TrainPair[]>(INITIAL_TRAIN_PAIRS);
  const [liveAlternatives, setLiveAlternatives] = useState<AlternativePair[]>(ALTERNATIVE_PAIRS);
  const [liveTelemetry, setLiveTelemetry] = useState<CorridorStationTelemetry[]>(CORRIDOR_TELEMETRY);
  const [dataSource, setDataSource] = useState<'dynamodb-live' | 'fallback-local'>('fallback-local');
  const [isLoadingRoutes, setIsLoadingRoutes] = useState<boolean>(false);
  const [isDispatching, setIsDispatching] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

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

  useEffect(() => {
    const startCode = extractStationCode(state.startStation, 'NDLS');
    const endCode = extractStationCode(state.endStation, 'BSB');
    const junctionInput = state.junctionStation.trim();
    const junctionCode =
      !junctionInput || junctionInput.toLowerCase().includes('(auto)')
        ? undefined
        : extractStationCode(junctionInput, '');

    if (startCode.length < 2 || endCode.length < 2 || startCode === endCode) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setIsLoadingRoutes(true);
      try {
        const res = await fetchCorridorRoutes({
          start: startCode,
          end: endCode,
          junction: junctionCode,
          pace: state.pace,
        });
        if (cancelled) return;
        if (res.pairs && res.pairs.length > 0) {
          setLivePairs(res.pairs);
          setState((prev) => {
            const keepSelected = res.pairs.some((p) => p.id === prev.selectedPairId);
            const keepSim = res.pairs.some((p) => p.id === prev.simulator.pairId);
            return {
              ...prev,
              selectedPairId: keepSelected ? prev.selectedPairId : res.pairs[0].id,
              simulator: keepSim
                ? prev.simulator
                : {
                    ...prev.simulator,
                    pairId: res.pairs[0].id,
                    delay: res.pairs[0].leg1Delay,
                    visibility: Math.min(1000, res.pairs[0].visibilityMeters),
                  },
            };
          });
        }
        if (res.alternatives && res.alternatives.length > 0) {
          setLiveAlternatives(res.alternatives);
        }
        if (res.telemetry && res.telemetry.length > 0) {
          setLiveTelemetry(res.telemetry);
        }
        setDataSource(res.pairs && res.pairs.length > 0 ? 'dynamodb-live' : 'fallback-local');
      } catch {
        if (!cancelled) {
          setDataSource('fallback-local');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingRoutes(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [state.startStation, state.endStation, state.junctionStation, state.pace]);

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

  const startCode = extractStationCode(state.startStation, 'NDLS');
  const endCode = extractStationCode(state.endStation, 'BSB');
  const corridorLabel = `${startCode} → ${endCode} Winter Corridor`;

  return (
    <AppShell
      activeRoute={route}
      onNavigate={handleNavigate}
      corridorLabel={corridorLabel}
      patchyData={state.simulator.patchyData}
      alertCount={state.alertHistory.length}
      isDark={isDark}
      onToggleTheme={() => setIsDark((prev) => !prev)}
    >
      {route === 'home' && (
        <HomeView
          pairs={livePairs}
          selectedPairId={state.selectedPairId}
          onSelectPair={handleSelectPair}
          startStation={state.startStation}
          endStation={state.endStation}
          junctionStation={state.junctionStation}
          onChangeStartStation={(startStation) => setState((prev) => ({ ...prev, startStation }))}
          onChangeEndStation={(endStation) => setState((prev) => ({ ...prev, endStation }))}
          onChangeJunctionStation={(junctionStation) =>
            setState((prev) => ({ ...prev, junctionStation }))
          }
          onSwapStations={handleSwapStations}
          pace={state.pace}
          onChangePace={handleChangePace}
          trackedConnections={state.trackedConnections}
          onToggleTrackPair={handleToggleTrackPair}
          onNavigate={handleNavigate}
          telemetry={liveTelemetry}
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
