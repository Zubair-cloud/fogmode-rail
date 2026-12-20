import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { searchStations } from '../data/corridorData';
import type { StationOption } from '../types/rail';

interface StationInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  icon?: ReactNode;
  ariaLabel?: string;
}

export function StationInput({
  value,
  onChange,
  placeholder = 'City or code (e.g. NDLS)',
  icon,
  ariaLabel,
}: StationInputProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  // When first focused (not actively typing), show popular hubs so users can quickly switch.
  const suggestions = useMemo(() => {
    const query = isTyping ? value : '';
    return searchStations(query, 25);
  }, [value, isTyping]);

  useEffect(() => {
    setActiveIndex(0);
  }, [suggestions.length, value]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setIsTyping(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isOpen]);

  const handleSelect = (station: StationOption) => {
    onChange(station.label);
    setIsOpen(false);
    setIsTyping(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        {icon && (
          <span aria-hidden="true" className="absolute left-3 pointer-events-none">
            {icon}
          </span>
        )}
        <input
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-activedescendant={
            isOpen && suggestions[activeIndex]
              ? `${listboxId}-opt-${activeIndex}`
              : undefined
          }
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          onFocus={() => {
            setIsOpen(true);
            setIsTyping(false);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
            setIsTyping(true);
          }}
          onKeyDown={(e) => {
            if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              setIsOpen(true);
              return;
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((prev) =>
                suggestions.length === 0 ? 0 : (prev + 1) % suggestions.length
              );
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((prev) =>
                suggestions.length === 0
                  ? 0
                  : (prev - 1 + suggestions.length) % suggestions.length
              );
            } else if (e.key === 'Enter' && isOpen && suggestions[activeIndex]) {
              e.preventDefault();
              handleSelect(suggestions[activeIndex]);
            } else if (e.key === 'Escape') {
              setIsOpen(false);
              setIsTyping(false);
            }
          }}
          className={`nb-input w-full ${icon ? 'pl-8 pr-2' : 'px-3'} py-2 rounded-DEFAULT bg-surface-container-low border border-outline-bright text-on-surface text-xs font-normal focus:bg-surface-container focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-colors`}
        />
      </div>

      {isOpen && (
        <ul
          id={listboxId}
          role="listbox"
          className="nb-popover absolute left-0 right-0 top-full mt-1 z-30 max-h-56 overflow-y-auto rounded-DEFAULT bg-surface-container border border-outline-bright shadow-lg py-1"
        >
          {suggestions.length === 0 ? (
            <li className="px-3 py-2 text-xs text-on-surface-muted">
              No station matching &ldquo;{value.trim()}&rdquo;
            </li>
          ) : (
            suggestions.map((station, idx) => {
              const isHighlighted = idx === activeIndex;
              return (
                <li
                  key={station.code}
                  id={`${listboxId}-opt-${idx}`}
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelect(station);
                  }}
                  className={`flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer transition-colors ${
                    isHighlighted
                      ? 'bg-primary/10 text-primary'
                      : 'text-on-surface hover:bg-surface-container-low'
                  }`}
                >
                  <span className="font-mono font-semibold shrink-0 w-12 text-primary">
                    {station.code}
                  </span>
                  <span className="truncate">{station.name}</span>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}
