import { Check, WarningOctagon } from '@phosphor-icons/react';
import { PACE_OPTIONS, formatMinutesSigned } from '../data/corridorData';
import type { AlternativePair, PaceMinutes, TrainPair } from '../types/rail';

interface AlternativesViewProps {
  alternatives: AlternativePair[];
  selectedFallbackId: string | null;
  selectedPair?: TrainPair | null;
  corridorLabel?: string;
  pace: PaceMinutes;
  onSelectFallback: (alt: AlternativePair) => void;
}

export function AlternativesView({
  alternatives,
  selectedFallbackId,
  selectedPair = null,
  corridorLabel = 'Current Corridor',
  pace,
  onSelectFallback,
}: AlternativesViewProps) {
  const paceMeta = PACE_OPTIONS.find((p) => p.minutes === pace) ?? PACE_OPTIONS[1];
  const selectedFallback = alternatives.find((a) => a.id === selectedFallbackId) ?? null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start">
      {/* LEFT COLUMN: AT-RISK TRIGGER + SELECTION CRITERIA */}
      <div className="md:col-span-4 flex flex-col gap-4 md:gap-6">
        <section
          aria-label="Primary Connection Warning"
          className="bg-danger/5 border border-danger/25 rounded-lg p-4 md:p-5 flex items-start gap-3"
        >
          <WarningOctagon
            weight="fill"
            className="w-5 h-5 text-danger shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-danger tracking-[0.04em]">
              FALLBACKS READY · {corridorLabel}
            </span>
            <h2 className="hidden md:block font-title text-[16px] leading-[22px] font-semibold text-on-surface">
              {selectedPair ? selectedPair.title : `Alternative pairs for ${corridorLabel}`}
            </h2>
            <p className="text-xs text-on-surface md:text-on-surface-muted leading-4">
              {selectedPair
                ? `Transfer at ${selectedPair.junctionCode} (${formatMinutesSigned(selectedPair.rawBuffer)} raw buffer, ${selectedPair.visibilityLabel}). Ranked alternatives clear your ${pace}m transfer pace.`
                : `Safer connecting options ranked by junction buffer and visibility for your ${pace}m transfer pace.`}
            </p>
          </div>
        </section>

        <section
          aria-label="Fallback Criteria"
          className="nb-card hidden md:flex bg-surface-container border border-outline rounded-lg p-5 shadow-card flex-col gap-3"
        >
          <h3 className="font-title text-[16px] leading-[22px] font-semibold text-on-surface">
            Selection Criteria
          </h3>
          <div className="flex flex-col gap-2 pt-2 border-t border-outline">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-on-surface-muted">Minimum Net Buffer</span>
              <span className="font-mono text-xs font-medium text-safe tabular-nums">+15m</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-on-surface-muted">Active Pace</span>
              <span className="font-mono text-xs font-medium text-on-surface tabular-nums">
                {paceMeta.shortName} · {pace}m
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-on-surface-muted shrink-0">Selected Fallback</span>
              <span
                className={`font-mono text-xs font-medium text-right truncate max-w-[180px] ${
                  selectedFallback ? 'text-safe' : 'text-primary'
                }`}
                title={selectedFallback?.title ?? 'None selected'}
              >
                {selectedFallback ? selectedFallback.title : 'None selected'}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* RIGHT COLUMN: FALLBACK SUGGESTIONS LIST */}
      <div className="md:col-span-8 flex flex-col gap-3">
        <section
          aria-label="Alternative Connecting Pairs"
          className="nb-card-md md:bg-surface-container md:border md:border-outline md:rounded-lg md:p-5 md:shadow-card flex flex-col gap-3 md:gap-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-[18px] leading-6 tracking-[-0.01em] font-bold text-on-surface">
                Recommended Fallbacks
              </h2>
              <p className="hidden md:block text-xs text-on-surface-muted mt-0.5">
                Ranked by net junction buffer and fog visibility resilience
              </p>
            </div>
            <span className="font-mono text-xs text-on-surface-muted tabular-nums whitespace-nowrap shrink-0">
              {alternatives.length} options
            </span>
          </div>

          <div className="flex flex-col gap-3">
            {alternatives.map((alt, index) => {
              const isSelected = selectedFallbackId === alt.id;
              const netMargin = alt.rawBuffer - pace;
              const isSafe = netMargin >= 10;
              const isPrimaryAction = !selectedFallbackId && index === 0;

              return (
                <article
                  key={alt.id}
                  className={`p-4 rounded-lg md:rounded-DEFAULT border flex flex-col gap-3 transition-colors duration-150 ${
                    isSelected
                      ? 'nb-subcard nb-subcard-safe bg-surface-container md:bg-surface border-safe/40 ring-1 ring-safe/15 shadow-card md:shadow-none'
                      : 'nb-subcard bg-surface-container md:bg-surface border-outline shadow-card md:shadow-none'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-title text-[14px] md:text-[16px] leading-5 md:leading-[22px] font-semibold text-on-surface">
                      {alt.title}
                    </h3>
                    <span
                      className={`nb-badge px-2 py-1 rounded-full border font-mono text-xs font-medium tabular-nums shrink-0 ${
                        isSafe
                          ? 'nb-badge-safe bg-safe/10 border-safe/25 text-safe'
                          : 'nb-badge-caution bg-caution/10 border-caution/25 text-caution'
                      }`}
                    >
                      {Math.max(55, Math.min(98, alt.baseScore + (10 - pace)))}%
                    </span>
                  </div>

                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-1 md:gap-3">
                    <span className="font-mono text-xs text-on-surface-muted tabular-nums">
                      {alt.schedule}
                    </span>
                    <span className="text-xs text-on-surface-muted">{alt.details}</span>
                  </div>

                  <footer className="flex items-center justify-between gap-3 pt-2.5 border-t border-outline">
                    <span
                      className={`text-xs font-semibold tracking-[0.04em] tabular-nums ${
                        isSafe ? 'text-safe' : 'text-caution'
                      }`}
                    >
                      {isSafe ? 'SAFE' : 'TIGHT'} · {formatMinutesSigned(netMargin)} net
                    </span>

                    <button
                      type="button"
                      onClick={() => onSelectFallback(alt)}
                      className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold leading-none tracking-[0.03em] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                        isSelected
                          ? 'nb-btn-safe bg-safe text-on-safe'
                          : isPrimaryAction
                            ? 'nb-btn-primary bg-primary dark:bg-blue-600 text-on-primary dark:text-white hover:opacity-95'
                            : 'nb-btn-neutral bg-surface-container-low border border-outline-bright text-on-surface hover:border-primary hover:text-primary'
                      }`}
                    >
                      {isSelected && <Check weight="bold" className="w-3.5 h-3.5" aria-hidden="true" />}
                      <span>{isSelected ? 'Selected' : 'Switch to Pair'}</span>
                    </button>
                  </footer>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
