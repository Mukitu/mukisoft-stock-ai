import React, { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { ALL_SYMBOLS } from '../../data/symbolCatalog';

interface StockSearchAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

export function StockSearchAutocomplete({
  value,
  onChange,
  placeholder = 'কোম্পানির কোড লিখুন (যেমন: SQURPHARMA, BRACBANK)',
  className = '',
  disabled = false,
}: StockSearchAutocompleteProps) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const wrapperRef = useRef<HTMLDivElement>(null);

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
    const query = value.trim().toUpperCase();
    if (query.length >= 1 && showSuggestions) {
      const filtered = ALL_SYMBOLS.filter((sym) => sym.includes(query)).slice(0, 8);
      setSuggestions(filtered);
      setActiveIndex(-1);
    } else {
      setSuggestions([]);
    }
  }, [value, showSuggestions]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : prev));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev > -1 ? prev - 1 : -1));
    } else if (e.key === 'Enter') {
      if (activeIndex >= 0 && activeIndex < suggestions.length) {
        e.preventDefault();
        const selected = suggestions[activeIndex];
        onChange(selected);
        setShowSuggestions(false);
        // We wait a bit to ensure the value is updated before submitting
        setTimeout(() => {
          const form = (e.target as HTMLElement).closest('form');
          if (form) form.requestSubmit();
        }, 10);
      }
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
    }
  };

  const handleSuggestionClick = (sym: string) => {
    onChange(sym);
    setShowSuggestions(false);
    setTimeout(() => {
      const form = wrapperRef.current?.closest('form');
      if (form) form.requestSubmit();
    }, 10);
  };

  return (
    <div ref={wrapperRef} className={`relative min-w-0 ${className}`}>
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={value}
          disabled={disabled}
          onFocus={() => setShowSuggestions(true)}
          onChange={(e) => {
            onChange(e.target.value.toUpperCase());
            setShowSuggestions(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full min-w-0 bg-slate-50 border border-slate-300 focus:border-blue-700 focus:bg-white rounded-xl pl-10 pr-3.5 py-2.5 text-slate-900 uppercase font-bold text-sm outline-none transition-colors"
        />
      </div>

      {showSuggestions && suggestions.length > 0 && (
        <div className="absolute z-50 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden py-1">
          {suggestions.map((sym, index) => (
            <button
              key={sym}
              type="button"
              onClick={() => handleSuggestionClick(sym)}
              onMouseEnter={() => setActiveIndex(index)}
              className={`w-full text-left px-4 py-2 text-sm font-bold transition-colors cursor-pointer ${
                index === activeIndex ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              {sym}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
