import { ArrowsSplit, BellRinging, House, SlidersHorizontal, Train } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import type { AppRoute, ThemeId } from '../types/rail';
import { ThemePicker } from './ThemePicker';

interface AppShellProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  corridorLabel: string;
  patchyData: boolean;
  alertCount: number;
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  children: ReactNode;
}

const NAV_ITEMS: { id: AppRoute; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'simulate', label: 'Simulate' },
  { id: 'alternatives', label: 'Alternatives' },
  { id: 'alerts', label: 'Alerts' },
];

function NavIcon({ id, active, sizeClass }: { id: AppRoute; active: boolean; sizeClass: string }) {
  const weight = active ? 'fill' : 'regular';
  if (id === 'home') return <House weight={weight} className={sizeClass} aria-hidden="true" />;
  if (id === 'simulate') return <SlidersHorizontal weight={weight} className={sizeClass} aria-hidden="true" />;
  if (id === 'alternatives') return <ArrowsSplit weight={weight} className={sizeClass} aria-hidden="true" />;
  return <BellRinging weight={weight} className={sizeClass} aria-hidden="true" />;
}

export function AppShell({
  activeRoute,
  onNavigate,
  corridorLabel,
  patchyData,
  alertCount,
  theme,
  onChangeTheme,
  children,
}: AppShellProps) {
  const telemetryBadgeClass = patchyData
    ? 'nb-badge nb-badge-caution bg-caution/10 border-caution/25 text-caution'
    : 'nb-badge nb-badge-safe bg-safe/10 border-safe/25 text-safe';
  const telemetryDotClass = patchyData ? 'bg-caution' : 'bg-safe';
  const telemetryLabel = patchyData ? 'PATCHY DATA' : 'LIVE';

  return (
    <div className="nb-shell min-h-screen bg-surface text-on-surface flex flex-col">
      {/* DESKTOP STICKY HEADER */}
      <header className="nb-header hidden md:block bg-surface-container border-b border-outline sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-lg"
          >
            <div className="nb-brand-tile w-9 h-9 rounded-DEFAULT bg-primary dark:bg-blue-600 text-on-primary dark:text-white flex items-center justify-center shrink-0">
              <Train weight="bold" className="w-[18px] h-[18px]" aria-hidden="true" />
            </div>
            <div className="flex items-baseline gap-3 min-w-0">
              <span className="font-headline text-[18px] leading-6 tracking-[-0.01em] font-bold text-on-surface whitespace-nowrap shrink-0">
                FogMode Rail
              </span>
              <span className="hidden lg:inline text-xs font-normal text-on-surface-muted whitespace-nowrap shrink-0">
                {corridorLabel}
              </span>
            </div>
          </button>

          <nav aria-label="Primary Navigation" className="flex items-center gap-2">
            {NAV_ITEMS.map((item) => {
              const isActive = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-DEFAULT text-sm font-semibold leading-[18px] tracking-[0.01em] transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                    isActive
                      ? 'nb-nav-active bg-primary/10 text-primary'
                      : 'text-on-surface-muted hover:text-on-surface hover:bg-surface-container-low'
                  }`}
                >
                  <NavIcon id={item.id} active={isActive} sizeClass="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'alerts' && alertCount > 0 && (
                    <span className="ml-0.5 font-mono text-[11px] tabular-nums opacity-80">
                      {alertCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <ThemePicker theme={theme} onChangeTheme={onChangeTheme} />

            <span
              role="status"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold leading-none tracking-[0.05em] whitespace-nowrap shrink-0 ${telemetryBadgeClass}`}
            >
              <span className={`w-2 h-2 rounded-full ${telemetryDotClass}`} aria-hidden="true" />
              <span>{telemetryLabel}</span>
            </span>
          </div>
        </div>
      </header>

      {/* MOBILE TOP HEADER */}
      <header className="nb-mobile-header md:hidden px-5 pt-4 pb-3 flex items-center justify-between gap-3 sticky top-0 z-40 bg-surface-container/85 supports-[backdrop-filter]:bg-surface-container/75 backdrop-blur-md border-b border-outline shadow-xs">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-3 text-left min-w-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-lg"
        >
          <div className="nb-brand-tile w-10 h-10 rounded-DEFAULT bg-primary dark:bg-blue-600 text-on-primary dark:text-white flex items-center justify-center shrink-0">
            <Train weight="bold" className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="font-headline text-[18px] leading-6 tracking-[-0.01em] font-bold text-on-surface truncate">
              FogMode Rail
            </h1>
            <p className="text-xs text-on-surface-muted truncate">{corridorLabel}</p>
          </div>
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <ThemePicker theme={theme} onChangeTheme={onChangeTheme} compact />

          <span
            role="status"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold leading-none tracking-[0.05em] whitespace-nowrap shrink-0 ${telemetryBadgeClass}`}
          >
            <span className={`w-2 h-2 rounded-full ${telemetryDotClass}`} aria-hidden="true" />
            <span>{telemetryLabel}</span>
          </span>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="w-full max-w-6xl mx-auto px-5 md:px-6 pt-3 pb-24 md:py-6 flex-1">
        {children}
      </main>

      {/* MOBILE BOTTOM NAVIGATION */}
      <nav
        aria-label="Primary Navigation"
        className="nb-mobile-nav md:hidden fixed bottom-0 left-0 right-0 h-16 bg-surface-container border-t border-outline flex items-center justify-around px-3 z-50"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 min-w-[64px] h-full transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 ${
                isActive ? 'text-primary font-bold' : 'text-on-surface-muted hover:text-on-surface'
              }`}
            >
              <NavIcon id={item.id} active={isActive} sizeClass="w-5 h-5" />
              <span className="text-xs font-semibold leading-[14px] tracking-[0.02em]">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
