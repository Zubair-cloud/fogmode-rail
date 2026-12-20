import { Check, Moon, Palette, SquaresFour, Sun } from '@phosphor-icons/react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ThemeId } from '../types/rail';

interface ThemePickerProps {
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  compact?: boolean;
}

interface ThemeOption {
  id: ThemeId;
  label: string;
  subtitle: string;
  swatchBg: string;
  swatchAccent: string;
  swatchBorder: string;
}

const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'light',
    label: 'Light',
    subtitle: 'Crisp default slate',
    swatchBg: '#F8FAFC',
    swatchAccent: '#1D4ED8',
    swatchBorder: '#CBD5E1',
  },
  {
    id: 'dark',
    label: 'Dark',
    subtitle: 'Low-glare midnight',
    swatchBg: '#0B1120',
    swatchAccent: '#60A5FA',
    swatchBorder: '#334155',
  },
  {
    id: 'neo-soft',
    label: 'Neo Soft',
    subtitle: 'Soft brutalist cream',
    swatchBg: '#F5EFE4',
    swatchAccent: '#88AAEE',
    swatchBorder: '#232530',
  },
  {
    id: 'neo-dark',
    label: 'Neo Dark',
    subtitle: 'Soft brutalist dark',
    swatchBg: '#252834',
    swatchAccent: '#88AAEE',
    swatchBorder: '#0E1016',
  },
];

function TriggerIcon({ theme }: { theme: ThemeId }) {
  if (theme === 'dark') return <Moon weight="bold" className="w-4 h-4 shrink-0" aria-hidden="true" />;
  if (theme === 'neo-soft' || theme === 'neo-dark') {
    return <SquaresFour weight="duotone" className="w-4 h-4 shrink-0" aria-hidden="true" />;
  }
  return <Sun weight="bold" className="w-4 h-4 shrink-0" aria-hidden="true" />;
}

export function ThemePicker({ theme, onChangeTheme, compact = false }: ThemePickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const activeOption = THEME_OPTIONS.find((item) => item.id === theme) ?? THEME_OPTIONS[0];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Change theme (current: ${activeOption.label})`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        title={`Theme: ${activeOption.label}`}
        className={`nb-btn-neutral inline-flex items-center justify-center gap-1.5 rounded-DEFAULT bg-surface-container-low border border-outline text-on-surface hover:border-outline-bright transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
          compact ? 'w-9 h-9' : 'h-9 px-2.5 text-xs font-semibold'
        }`}
      >
        <TriggerIcon theme={theme} />
        {!compact && <span className="whitespace-nowrap">{activeOption.label}</span>}
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Choose theme"
          className="nb-popover absolute right-0 top-full mt-2 w-56 rounded-lg bg-surface-container border border-outline-bright shadow-lg p-1.5 z-50 flex flex-col gap-1"
        >
          <div className="flex items-center gap-1.5 px-2.5 pt-1.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-on-surface-muted">
            <Palette weight="bold" className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Theme</span>
          </div>

          {THEME_OPTIONS.map((option) => {
            const isSelected = option.id === theme;
            return (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={isSelected}
                onClick={() => {
                  onChangeTheme(option.id);
                  setOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-DEFAULT text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                  isSelected
                    ? 'nb-nav-active bg-primary/10 text-primary'
                    : 'text-on-surface hover:bg-surface-container-low'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="relative w-7 h-7 rounded-sm shrink-0 overflow-hidden"
                  style={{
                    backgroundColor: option.swatchBg,
                    border: `2px solid ${option.swatchBorder}`,
                    boxShadow:
                      option.id.startsWith('neo-')
                        ? `2px 2px 0px 0px ${option.swatchBorder}`
                        : undefined,
                  }}
                >
                  <span
                    className="absolute right-0 bottom-0 w-3.5 h-3.5 rounded-tl-sm"
                    style={{ backgroundColor: option.swatchAccent }}
                  />
                </span>

                <span className="flex-1 min-w-0">
                  <span className="block text-xs font-semibold leading-4 truncate">
                    {option.label}
                  </span>
                  <span
                    className={`block text-[11px] leading-3.5 truncate ${
                      isSelected ? 'opacity-80' : 'text-on-surface-muted'
                    }`}
                  >
                    {option.subtitle}
                  </span>
                </span>

                {isSelected && <Check weight="bold" className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
