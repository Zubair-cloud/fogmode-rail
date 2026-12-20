import {
  Bell,
  BellSlash,
  CheckCircle,
  PaperPlaneTilt,
  Trash,
  Warning,
  WarningOctagon,
  WifiSlash,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { formatMinutesSigned, getRiskLevelFromBuffer } from '../data/corridorData';
import type { AlertLogItem, PaceMinutes, RiskLevel, TrackedConnection } from '../types/rail';
import { StatusBadge } from './StatusBadge';

interface AlertsViewProps {
  trackedConnections: TrackedConnection[];
  alertHistory: AlertLogItem[];
  pace: PaceMinutes;
  onToggleSns: (id: string) => void;
  onRemoveTracked: (id: string) => void;
  onResetHistory: () => void;
}

type LogFilter = 'all' | RiskLevel;

function AlertIcon({ icon }: { icon: AlertLogItem['icon'] }) {
  if (icon === 'danger') {
    return (
      <WarningOctagon weight="fill" className="w-[18px] h-[18px] text-danger shrink-0 mt-0.5" aria-hidden="true" />
    );
  }
  if (icon === 'warning') {
    return (
      <Warning weight="fill" className="w-[18px] h-[18px] text-caution shrink-0 mt-0.5" aria-hidden="true" />
    );
  }
  if (icon === 'wifi-slash') {
    return (
      <WifiSlash weight="fill" className="w-[18px] h-[18px] text-caution shrink-0 mt-0.5" aria-hidden="true" />
    );
  }
  if (icon === 'sns') {
    return (
      <PaperPlaneTilt weight="fill" className="w-[18px] h-[18px] text-primary shrink-0 mt-0.5" aria-hidden="true" />
    );
  }
  return (
    <CheckCircle weight="fill" className="w-[18px] h-[18px] text-safe shrink-0 mt-0.5" aria-hidden="true" />
  );
}

export function AlertsView({
  trackedConnections,
  alertHistory,
  pace,
  onToggleSns,
  onRemoveTracked,
  onResetHistory,
}: AlertsViewProps) {
  const [filter, setFilter] = useState<LogFilter>('all');

  const filteredHistory =
    filter === 'all' ? alertHistory : alertHistory.filter((item) => item.level === filter);

  const hasUserAlerts = alertHistory.some((a) => a.isUserGenerated);

  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6 items-start">
      {/* LEFT COLUMN: TRACKED CONNECTIONS + AWS PIPELINE */}
      <div className="md:col-span-5 flex flex-col gap-4 md:gap-6">
        <section
          aria-label="Tracked Trips"
          className="nb-card-md md:bg-surface-container md:border md:border-outline md:rounded-lg md:p-5 md:shadow-card flex flex-col gap-3 md:gap-4"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-headline text-[18px] leading-6 tracking-[-0.01em] font-bold text-on-surface">
              Tracked Connections
            </h2>
            <span className="font-mono text-xs text-on-surface-muted tabular-nums whitespace-nowrap shrink-0">
              {trackedConnections.length} active
            </span>
          </div>

          {trackedConnections.length === 0 ? (
            <div className="bg-surface-container border border-outline rounded-lg md:rounded-DEFAULT p-5 text-center">
              <p className="text-xs text-on-surface-muted">
                No tracked connections yet. Select &ldquo;Track connection&rdquo; on Home or switch
                to a fallback pair in Alternatives.
              </p>
            </div>
          ) : (
            <div className="nb-list-box bg-surface-container md:bg-transparent border border-outline rounded-lg md:rounded-DEFAULT divide-y divide-outline shadow-card md:shadow-none">
              {trackedConnections.map((item) => {
                const liveLevel = getRiskLevelFromBuffer(item.rawBuffer, pace);
                const shortLabel =
                  liveLevel === 'safe' ? 'SAFE' : liveLevel === 'caution' ? 'TIGHT' : 'AT RISK';
                return (
                  <div
                    key={item.id}
                    className="p-4 flex items-center justify-between gap-3"
                  >
                    <div className="flex flex-col gap-1 min-w-0">
                      <span className="font-title text-sm font-semibold text-on-surface truncate">
                        {item.title}
                      </span>
                      <span className="font-mono text-xs text-on-surface-muted tabular-nums">
                        {item.junctionCode} · {formatMinutesSigned(item.rawBuffer)} buffer ·{' '}
                        {item.snsEnabled ? 'SNS Enabled' : 'SNS Paused'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <StatusBadge level={liveLevel} label={shortLabel} />
                      <button
                        type="button"
                        onClick={() => onToggleSns(item.id)}
                        aria-label={
                          item.snsEnabled
                            ? `Pause SNS alerts for ${item.title}`
                            : `Enable SNS alerts for ${item.title}`
                        }
                        title={item.snsEnabled ? 'Pause SNS alerts' : 'Enable SNS alerts'}
                        className="w-8 h-8 inline-flex items-center justify-center rounded-DEFAULT text-on-surface-muted hover:text-primary hover:bg-surface-container-low transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      >
                        {item.snsEnabled ? (
                          <Bell weight="fill" className="w-4 h-4 text-primary" aria-hidden="true" />
                        ) : (
                          <BellSlash className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveTracked(item.id)}
                        aria-label={`Remove ${item.title} from tracked connections`}
                        title="Remove tracked connection"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-DEFAULT text-on-surface-muted hover:text-danger hover:bg-danger/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/50"
                      >
                        <Trash className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section
          aria-label="Notification Pipeline"
          className="nb-card hidden md:flex bg-surface-container border border-outline rounded-lg p-5 shadow-card flex-col gap-3"
        >
          <h3 className="font-title text-[16px] leading-[22px] font-semibold text-on-surface">
            AWS Alert Pipeline
          </h3>
          <div className="flex flex-col gap-2 pt-2 border-t border-outline">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-on-surface-muted">DynamoDB State Table</span>
              <span className="font-mono text-xs font-medium text-safe">Synced</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-on-surface-muted">EventBridge Poll Cadence</span>
              <span className="font-mono text-xs font-medium text-on-surface tabular-nums">
                Every 5 min
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-on-surface-muted">SNS Topic</span>
              <span className="font-mono text-xs font-medium text-primary">fogmode-ndls-bsb</span>
            </div>
          </div>
        </section>
      </div>

      {/* RIGHT COLUMN: TRIGGERED ALERTS TIMELINE */}
      <div className="md:col-span-7 flex flex-col gap-3">
        <section
          aria-label="Triggered Risk Alerts"
          className="nb-card-md md:bg-surface-container md:border md:border-outline md:rounded-lg md:p-5 md:shadow-card flex flex-col gap-3 md:gap-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-headline text-[18px] leading-6 tracking-[-0.01em] font-bold text-on-surface">
                Alert History
              </h2>
              <p className="hidden md:block text-xs text-on-surface-muted mt-0.5">
                Chronological EventBridge &amp; SNS risk evaluations
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {hasUserAlerts && (
                <button
                  type="button"
                  onClick={onResetHistory}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer whitespace-nowrap"
                >
                  Clear new
                </button>
              )}
              <span className="font-mono text-xs text-on-surface-muted whitespace-nowrap">
                EventBridge Log
              </span>
            </div>
          </div>

          {/* Interactive severity filter tabs */}
          <div
            role="tablist"
            aria-label="Filter alert history"
            className="inline-flex items-center gap-1 p-1 rounded-DEFAULT bg-surface-container-low border border-outline w-fit"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'danger', label: 'At Risk' },
                { id: 'caution', label: 'Warnings' },
                { id: 'safe', label: 'Safe' },
              ] as { id: LogFilter; label: string }[]
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-sm text-xs font-semibold leading-none transition-colors duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                    active
                      ? 'bg-surface-container text-on-surface shadow-sm'
                      : 'text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {filteredHistory.length === 0 ? (
            <div className="bg-surface-container md:bg-transparent border border-outline rounded-lg md:rounded-DEFAULT p-6 text-center">
              <p className="text-xs text-on-surface-muted">
                No alerts match this filter. Switch to All to see the full EventBridge log.
              </p>
            </div>
          ) : (
            <div className="nb-list-box bg-surface-container md:bg-transparent border border-outline rounded-lg md:rounded-DEFAULT divide-y divide-outline shadow-card md:shadow-none">
              {filteredHistory.map((item) => (
                <div key={item.id} className="p-4 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <AlertIcon icon={item.icon} />
                    <div className="flex flex-col gap-1 min-w-0">
                      <span className="font-title text-sm font-semibold text-on-surface">
                        {item.title}
                      </span>
                      <span className="text-xs text-on-surface-muted">{item.description}</span>
                    </div>
                  </div>
                  <span className="font-mono text-xs text-on-surface-muted tabular-nums shrink-0">
                    {item.time}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
