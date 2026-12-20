import { CheckCircle, Warning, WarningOctagon } from '@phosphor-icons/react';
import type { RiskLevel } from '../types/rail';

interface StatusBadgeProps {
  level: RiskLevel;
  label: string;
  showIcon?: boolean;
  className?: string;
}

const STYLES: Record<RiskLevel, string> = {
  safe: 'nb-badge nb-badge-safe bg-safe/10 border-safe/25 text-safe',
  caution: 'nb-badge nb-badge-caution bg-caution/10 border-caution/25 text-caution',
  danger: 'nb-badge nb-badge-danger bg-danger/10 border-danger/25 text-danger',
};

export function StatusBadge({ level, label, showIcon = false, className = '' }: StatusBadgeProps) {
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold leading-none tracking-[0.04em] whitespace-nowrap shrink-0 ${STYLES[level]} ${className}`}
    >
      {showIcon && level === 'safe' && <CheckCircle weight="fill" className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {showIcon && level === 'caution' && <Warning weight="fill" className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {showIcon && level === 'danger' && <WarningOctagon weight="fill" className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}

export function getRiskTextColor(level: RiskLevel): string {
  if (level === 'safe') return 'text-safe';
  if (level === 'caution') return 'text-caution';
  return 'text-danger';
}

export function getRiskBarColor(level: RiskLevel): string {
  if (level === 'safe') return 'bg-safe';
  if (level === 'caution') return 'bg-caution';
  return 'bg-danger';
}
