import { ArrowsSplit, BellRinging, House, Moon, SlidersHorizontal, Sun, Train } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import type { AppRoute } from '../types/rail';

interface AppShellProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  corridorLabel: string;
  patchyData: boolean;
  alertCount: number;
  isDark: boolean;
  onToggleTheme: () => void;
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
  isDark,
  onToggleTheme,
  children,
}: AppShellProps) {
  const telemetryBadgeClass = patchyData
    ? 'bg-caution/10 border-caution/25 text-caution'
    : 'bg-safe/10 border-safe/25 text-safe';
  const telemetryDotClass = patchyData ? 'bg-caution' : 'bg-safe';
  const telemetryLabel = patchyData ? 'PATCHY DATA' : 'LIVE';

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      {/* DESKTOP STICKY HEADER */}
      <header className="hidden md:block bg-surface-container border-b border-outline sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-lg"
          >
            <div className="w-9 h-9 rounded-DEFAULT bg-primary dark:bg-blue-600 text-on-primary dark:text-white flex items-center justify-center shrink-0">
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
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-DEFAULT text-sm font-semibold leading-[18px] tracking-[0.01em] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                    isActive
                      ? 'bg-primary/10 text-primary'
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
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={isDark}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-9 h-9 inline-flex items-center justify-center rounded-DEFAULT bg-surface-container-low border border-outline text-on-surface-muted hover:text-on-surface hover:border-outline-bright transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              {isDark ? (
                <Sun weight="bold" className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon weight="bold" className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <span
              role="status"
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold leading-none tracking-[0.05em] whitespace-nowrap shrink-0 ${telemetryBadgeClass}`}
            >
              <span className={`w-2 h-2 rounded-full ${telemetryDotClass}`} aria-hidden="true" />
              <span>{telemetryLabel}</span>
            </span>
          </div>
        </div>
      </header>

      {/* MOBILE TOP HEADER */}
      <header className="md:hidden px-5 pt-5 pb-2 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-3 text-left min-w-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 rounded-lg"
        >
          <div className="w-10 h-10 rounded-DEFAULT bg-primary dark:bg-blue-600 text-on-primary dark:text-white flex items-center justify-center shrink-0">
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
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={isDark}
            className="w-9 h-9 inline-flex items-center justify-center rounded-DEFAULT bg-surface-container border border-outline text-on-surface-muted hover:text-on-surface transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            {isDark ? (
              <Sun weight="bold" className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon weight="bold" className="w-4 h-4" aria-hidden="true" />
            )}
          </button>

          <span
            role="status"
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-semibold leading-none tracking-[0.05em] whitespace-nowrap shrink-0 ${telemetryBadgeClass}`}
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
        className="md:hidden fixed bottom-0 left-0 right-0 h-16 bg-surface-container border-t border-outline flex items-center justify-around px-3 z-50"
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
                isActive ? 'text-primary' : 'text-on-surface-muted hover:text-on-surface'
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
