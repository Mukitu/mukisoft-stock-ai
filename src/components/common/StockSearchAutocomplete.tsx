import React, { useEffect, useId, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { searchStockCatalog, type StockCatalogEntry } from '../../data/symbolCatalog';

interface StockSearchAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onSelect?: (symbol: string) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  disabled?: boolean;
  required?: boolean;
  ariaLabel?: string;
}

export function StockSearchAutocomplete({
  value,
  onChange,
  onSelect,
  placeholder = 'কোড, কোম্পানির নাম বা সেক্টর লিখুন (যেমন: SQURPHARMA, Bank)',
  className = '',
  inputClassName = '',
  disabled = false,
  required = false,
  ariaLabel = 'কোম্পানির কোড, নাম বা সেক্টর খুঁজুন',
}: StockSearchAutocompleteProps) {
  const [suggestions, setSuggestions] = useState<StockCatalogEntry[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const query = value.trim();
    if (query.length >= 1 && showSuggestions) {
      const filtered = searchStockCatalog(query, 10);
      setSuggestions(filtered);
      setActiveIndex(-1);
    } else {
      setSuggestions([]);
    }
  }, [value, showSuggestions]);

  const commitSelection = (sym: string, targetEl?: HTMLElement | null) => {
    onChange(sym);
    setShowSuggestions(false);
    setActiveIndex(-1);
    if (onSelect) {
      onSelect(sym);
      return;
    }
    const form = targetEl?.closest('form') ?? wrapperRef.current?.closest('form');
    if (form) {
      setTimeout(() => {
        form.requestSubmit();
      }, 10);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!showSuggestions) setShowSuggestions(true);
      setActiveIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : prev));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev > -1 ? prev - 1 : -1));
    } else if (e.key === 'Enter') {
      if (showSuggestions && activeIndex >= 0 && activeIndex < suggestions.length) {
        e.preventDefault();
        commitSelection(suggestions[activeIndex].symbol, e.currentTarget);
      } else {
        setShowSuggestions(false);
      }
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
    }
  };

  const isDropdownOpen = showSuggestions && suggestions.length > 0;

  return (
    <div ref={wrapperRef} className={`relative flex-1 min-w-0 ${className}`}>
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-expanded={isDropdownOpen}
          aria-controls={isDropdownOpen ? listboxId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={
            isDropdownOpen && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
          }
          autoComplete="off"
          required={required}
          value={value}
          disabled={disabled}
          onFocus={() => setShowSuggestions(true)}
          onChange={(e) => {
            onChange(e.target.value.toUpperCase());
            setShowSuggestions(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`w-full min-w-0 bg-slate-50 border border-slate-300 focus:border-blue-700 focus:bg-white focus:ring-2 focus:ring-blue-700/15 rounded-xl pl-10 pr-9 py-2.5 text-slate-900 uppercase font-semibold text-sm outline-none transition-colors ${inputClassName}`}
        />
        {value.length > 0 && !disabled && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setShowSuggestions(true);
              inputRef.current?.focus();
            }}
            aria-label="অনুসন্ধান মুছুন"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {isDropdownOpen && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute z-50 w-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl overflow-y-auto max-h-72 py-1"
        >
          {suggestions.map((entry, index) => {
            const isActive = index === activeIndex;
            return (
              <button
                key={entry.symbol}
                id={`${listboxId}-opt-${index}`}
                role="option"
                aria-selected={isActive}
                type="button"
                onMouseDown={(e) => {
                  // Prevent input blur before click finishes
                  e.preventDefault();
                }}
                onClick={() => commitSelection(entry.symbol)}
                onMouseEnter={() => setActiveIndex(index)}
                className={`w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                  isActive ? 'bg-blue-50 text-blue-900' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">{entry.symbol}</div>
                  <div className="text-[11px] text-slate-500 truncate">{entry.companyName}</div>
                </div>
                <span className="shrink-0 text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md whitespace-nowrap">
                  {entry.sector}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
