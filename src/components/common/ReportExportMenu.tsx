import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, Download, FileText, ImageDown, Loader2 } from 'lucide-react';
import type { ReportExportFormat } from '../../utils/reportExport';

interface ReportExportMenuProps {
  exportingFormat: ReportExportFormat | null;
  onExport: (format: ReportExportFormat) => void;
}

/**
 * Compact "Save Report" (রিপোর্ট সেভ করুন) dropdown menu for exporting the isolated report as PNG or PDF.
 */
export function ReportExportMenu({ exportingFormat, onExport }: ReportExportMenuProps) {
  const [open, setOpen] = useState(false);
  const [viewportOffsetX, setViewportOffsetX] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const isBusy = exportingFormat !== null;

  const updateMenuPosition = useCallback(() => {
    const menuEl = menuRef.current;
    const containerEl = containerRef.current;
    if (!menuEl || !containerEl) return;

    const viewportWidth = window.innerWidth;
    const safePadding = 16;
    const menuWidth = menuEl.offsetWidth;
    const isDesktop = viewportWidth >= 640;
    const containerRect = containerEl.getBoundingClientRect();

    // Base natural horizontal edges before any translation (matches left-0 on <sm, sm:right-0 on >=sm)
    const naturalLeft = isDesktop ? containerRect.right - menuWidth : containerRect.left;
    const naturalRight = naturalLeft + menuWidth;

    let nextOffset = 0;
    if (naturalRight > viewportWidth - safePadding) {
      nextOffset = viewportWidth - safePadding - naturalRight;
    }
    if (naturalLeft + nextOffset < safePadding) {
      nextOffset = safePadding - naturalLeft;
    }
    setViewportOffsetX(Math.round(nextOffset));
  }, []);

  useLayoutEffect(() => {
    if (!open || isBusy) {
      setViewportOffsetX(0);
      return;
    }
    updateMenuPosition();
    window.addEventListener('resize', updateMenuPosition);
    return () => {
      window.removeEventListener('resize', updateMenuPosition);
    };
  }, [open, isBusy, updateMenuPosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleSelect = (format: ReportExportFormat) => {
    setOpen(false);
    onExport(format);
  };

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        disabled={isBusy}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-70 disabled:cursor-wait text-slate-800 text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
      >
        {isBusy ? (
          <>
            <Loader2 className="w-3.5 h-3.5 text-blue-700 animate-spin" />
            <span>
              {exportingFormat === 'pdf' ? 'PDF তৈরি হচ্ছে...' : 'ছবি তৈরি হচ্ছে...'}
            </span>
          </>
        ) : (
          <>
            <Download className="w-3.5 h-3.5 text-blue-700" />
            <span>রিপোর্ট সেভ করুন</span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
          </>
        )}
      </button>

      {open && !isBusy && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Save Report Options"
          style={viewportOffsetX !== 0 ? { transform: `translateX(${viewportOffsetX}px)` } : undefined}
          className="absolute left-0 right-auto sm:left-auto sm:right-0 mt-1.5 w-60 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-lg py-1.5 z-30"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelect('png')}
            className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <ImageDown className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">ছবি সেভ করুন (PNG)</div>
              <div className="text-[11px] text-slate-500">Save Image (PNG) • High-Res</div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleSelect('pdf')}
            className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-start gap-2.5 transition-colors cursor-pointer border-t border-slate-100"
          >
            <FileText className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900">PDF সেভ করুন</div>
              <div className="text-[11px] text-slate-500">Save PDF • Single Page</div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}
