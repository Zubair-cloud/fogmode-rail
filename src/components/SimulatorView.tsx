import { CloudFog, PaperPlaneTilt } from '@phosphor-icons/react';
import {
  PACE_OPTIONS,
  evaluateSimulation,
  formatMinutesSigned,
  getVisibilityCategory,
} from '../data/corridorData';
import type { AppRoute, PaceMinutes, SimulatorState, TrainPair } from '../types/rail';
import { StatusBadge, getRiskBarColor, getRiskTextColor } from './StatusBadge';

interface SimulatorViewProps {
  pairs: TrainPair[];
  simulator: SimulatorState;
  pace: PaceMinutes;
  toastMessage: string | null;
  isDispatching?: boolean;
  onUpdateSimulator: (patch: Partial<SimulatorState>) => void;
  onDispatchAlert: () => void;
  onDismissToast: () => void;
  onResetSimulator: () => void;
  onNavigate: (route: AppRoute) => void;
}

export function SimulatorView({
  pairs,
  simulator,
  pace,
  toastMessage,
  isDispatching = false,
  onUpdateSimulator,
  onDispatchAlert,
  onDismissToast,
  onResetSimulator,
  onNavigate,
}: SimulatorViewProps) {
  const activePair = pairs.find((p) => p.id === simulator.pairId) ?? pairs[1] ?? pairs[0];
  if (!activePair) {
    return (
      <section className="nb-card bg-surface-container border border-outline rounded-lg p-6 shadow-card flex flex-col items-start gap-3">
        <h2 className="font-headline text-[18px] leading-6 font-bold text-on-surface">
          No connecting pair available to simulate
        </h2>
        <p className="text-xs text-on-surface-muted">
          Go back to Home and select a corridor with available transfer pairs first.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-semibold cursor-pointer"
        >
          Back to Home
        </button>
      </section>
    );
  }
  const paceMeta = PACE_OPTIONS.find((p) => p.minutes === pace) ?? PACE_OPTIONS[1];
  const evaluation = evaluateSimulation(
    activePair,
    simulator.visibility,
    simulator.delay,
    pace,
    simulator.patchyData
  );
  const visLabel = getVisibilityCategory(simulator.visibility);

  const visColor =
    simulator.visibility <= 100
      ? 'text-danger'
      : simulator.visibility <= 500
        ? 'text-caution'
        : 'text-safe';

  const delayColor =
    simulator.delay >= 35
      ? 'text-danger'
      : simulator.delay >= 15
        ? 'text-caution'
        : 'text-safe';

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start">
      {/* LEFT COLUMN: SNS TOAST + SIMULATED OUTCOME + CORRIDOR PARAMETERS */}
      <div className="md:col-span-5 flex flex-col gap-4 md:gap-6">
        {toastMessage && (
          <div
            role="alert"
            className="bg-surface-container border border-primary/40 rounded-lg p-4 shadow-[0_1px_3px_rgba(15,23,42,0.08)] flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-3 min-w-0">
              <PaperPlaneTilt
                weight="fill"
                className="w-[18px] h-[18px] text-primary shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-xs font-semibold text-primary tracking-[0.04em]">
                  AWS SNS ALERT DISPATCHED
                </span>
                <p className="text-xs text-on-surface">{toastMessage}</p>
                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate('alerts')}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    View alert log
                  </button>
                  <button
                    type="button"
                    onClick={onDismissToast}
                    className="text-xs font-semibold text-on-surface-muted hover:text-on-surface cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SIMULATED CONNECTION OUTCOME */}
        <section
          aria-label="Simulated Connection Risk"
          className="nb-card bg-surface-container border border-outline rounded-lg p-5 shadow-card flex flex-col gap-3"
        >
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
            <h2 className="font-title text-[16px] leading-[22px] font-semibold text-on-surface">
              {activePair.title}
            </h2>
            <p className="text-xs text-on-surface-muted">
              {activePair.junctionName} · {paceMeta.shortName} {pace}m pace
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2 border-t border-outline">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                Simulated Buffer
              </span>
              <span
                className={`font-mono text-[13px] leading-[18px] font-semibold tabular-nums ${getRiskTextColor(evaluation.level)}`}
              >
                {formatMinutesSigned(evaluation.netMargin)} net
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                GPS Telemetry
              </span>
              <span
                className={`font-mono text-[13px] leading-[18px] font-semibold tabular-nums ${
                  simulator.patchyData ? 'text-caution' : 'text-on-surface'
                }`}
              >
                {simulator.patchyData ? 'Stale · 28m ago' : 'Live · 2m ago'}
              </span>
            </div>
          </div>

          {evaluation.level === 'danger' && (
            <div className="pt-2 border-t border-outline flex items-center justify-between gap-2">
              <span className="text-xs text-danger">Buffer breached under fog stress.</span>
              <button
                type="button"
                onClick={() => onNavigate('alternatives')}
                className="text-xs font-semibold text-primary hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open fallbacks →
              </button>
            </div>
          )}
        </section>

        {/* EVALUATION PARAMETERS */}
        <section
          aria-label="Simulation Assumptions"
          className="nb-card hidden md:flex bg-surface-container border border-outline rounded-lg p-5 shadow-card flex-col gap-3"
        >
          <h3 className="font-title text-[16px] leading-[22px] font-semibold text-on-surface">
            Corridor Parameters
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                Scheduled Gap
              </span>
              <span className="font-mono text-xs font-medium text-on-surface tabular-nums">
                {activePair.scheduledGap} min at {activePair.junctionCode}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
                Platform Walk
              </span>
              <span className="font-mono text-xs font-medium text-on-surface tabular-nums">
                {activePair.platformWalkLabel} ({pace}m)
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* RIGHT COLUMN: FOG & DELAY CONTROLS */}
      <div className="md:col-span-7 flex flex-col gap-4 md:gap-6">
        <section
          aria-label="Fog Disruption Controls"
          className="nb-card bg-surface-container border border-outline rounded-lg p-5 shadow-card flex flex-col gap-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-headline text-[18px] leading-6 tracking-[-0.01em] font-bold text-on-surface">
                Fog Risk Simulator
              </h2>
              <p className="hidden md:block text-xs text-on-surface-muted mt-0.5">
                Stress-test winter visibility drops, Leg 1 delays, and stale telemetry
              </p>
            </div>
            <button
              type="button"
              onClick={onResetSimulator}
              className="px-3 py-1 rounded-DEFAULT md:bg-surface-container-low md:border md:border-outline text-primary text-xs font-semibold hover:border-primary/40 hover:underline md:hover:no-underline cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              Reset
            </button>
          </div>

          {/* Connection Pair Selector */}
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-on-surface-muted tracking-[0.03em]">
              Target Connection Pair
            </span>
            <select
              value={activePair.id}
              onChange={(e) => {
                const next = pairs.find((p) => p.id === e.target.value);
                if (next) {
                  onUpdateSimulator({
                    pairId: next.id,
                    delay: next.leg1Delay,
                    visibility: next.visibilityMeters,
                  });
                }
              }}
              className="nb-input w-full px-3 py-2 rounded-DEFAULT bg-surface-container-low border border-outline-bright text-on-surface text-xs font-medium focus:bg-surface-container focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-colors cursor-pointer"
            >
              {pairs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.junctionCode} · {p.scheduledGap}m gap)
                </option>
              ))}
            </select>
          </label>

          {/* Visibility Drop Slider */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="vis-slider"
                className="text-xs md:text-sm font-semibold text-on-surface"
              >
                Visibility (Fog Index)
              </label>
              <span className={`font-mono text-xs md:text-[13px] font-semibold tabular-nums ${visColor}`}>
                {simulator.visibility}m · {visLabel}
              </span>
            </div>
            <input
              id="vis-slider"
              type="range"
              min={50}
              max={1000}
              step={10}
              value={simulator.visibility}
              onChange={(e) => onUpdateSimulator({ visibility: Number(e.target.value) })}
              className="fog-slider w-full cursor-pointer"
            />
            <div className="flex justify-between font-mono text-xs text-on-surface-muted tabular-nums">
              <span>50m (Zero Vis)</span>
              <span>1000m (Clear)</span>
            </div>
          </div>

          {/* Leg 1 Delay Spike Slider */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="delay-slider"
                className="text-xs md:text-sm font-semibold text-on-surface"
              >
                Leg 1 Delay Spike
              </label>
              <span className={`font-mono text-xs md:text-[13px] font-semibold tabular-nums ${delayColor}`}>
                +{simulator.delay} min
              </span>
            </div>
            <input
              id="delay-slider"
              type="range"
              min={0}
              max={120}
              step={5}
              value={simulator.delay}
              onChange={(e) => onUpdateSimulator({ delay: Number(e.target.value) })}
              className="fog-slider w-full cursor-pointer"
            />
            <div className="flex justify-between font-mono text-xs text-on-surface-muted tabular-nums">
              <span>0 min</span>
              <span>+120 min</span>
            </div>
          </div>

          {/* Patchy Data Gap Toggle */}
          <label className="flex items-center justify-between gap-3 p-3.5 md:p-4 rounded-DEFAULT bg-surface-container-low border border-outline cursor-pointer hover:border-outline-bright transition-colors">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-semibold text-on-surface">Patchy GPS Data Gap</span>
              <span className="text-xs text-on-surface-muted">
                Simulate stale update (28 mins ago) · -6m buffer penalty
              </span>
            </div>
            <input
              type="checkbox"
              checked={simulator.patchyData}
              onChange={(e) => onUpdateSimulator({ patchyData: e.target.checked })}
              className="w-5 h-5 rounded-sm border-outline-bright text-primary accent-primary focus:ring-primary cursor-pointer shrink-0"
            />
          </label>

          {/* Simulate Risk CTA */}
          <button
            type="button"
            disabled={isDispatching}
            onClick={onDispatchAlert}
            className="nb-btn-primary w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-primary dark:bg-blue-600 text-on-primary dark:text-white text-sm font-semibold leading-[18px] tracking-[0.01em] hover:opacity-95 active:scale-[0.98] disabled:opacity-60 disabled:cursor-wait transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            <CloudFog weight="bold" className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            <span>{isDispatching ? 'Calling FogModeRiskEngine...' : 'Simulate Risk & Dispatch SNS'}</span>
          </button>
        </section>
      </div>
    </div>
  );
}
