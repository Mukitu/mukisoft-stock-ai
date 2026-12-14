import { useState } from 'react';
import { Bookmark, Check, Loader2, Star } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWatchlist } from '../../context/WatchlistContext';

interface WatchlistButtonProps {
  ticker: string;
  variant?: 'default' | 'compact';
  className?: string;
}

export function WatchlistButton({
  ticker,
  variant = 'default',
  className = '',
}: WatchlistButtonProps) {
  const cleanTicker = ticker.trim().toUpperCase();
  const { user, openUpgradeModal } = useAuth();
  const { isInWatchlist, toggleWatchlist, mutatingTicker } = useWatchlist();
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!cleanTicker) return null;

  const saved = isInWatchlist(cleanTicker);
  const isBusy = mutatingTicker === cleanTicker;

  const handleClick = async () => {
    if (!user) {
      openUpgradeModal(cleanTicker);
      return;
    }
    const res = await toggleWatchlist(cleanTicker);
    if (res.requiresAuth) {
      openUpgradeModal(cleanTicker);
      return;
    }
    if (res.error) {
      setFeedback(res.error);
      window.setTimeout(() => setFeedback(null), 2500);
    }
  };

  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={isBusy}
        title={saved ? 'ওয়াচলিস্ট থেকে সরান' : 'Save to Watchlist / ওয়াচলিস্টে রাখুন'}
        aria-label={saved ? `${cleanTicker} ওয়াচলিস্টে আছে` : `${cleanTicker} ওয়াচলিস্টে রাখুন`}
        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          saved
            ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
            : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400 hover:text-blue-700'
        } ${className}`}
      >
        {isBusy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        ) : (
          <Star
            className={`w-3.5 h-3.5 shrink-0 ${
              saved ? 'fill-amber-500 text-amber-500' : 'text-slate-400'
            }`}
          />
        )}
        <span>{saved ? 'ওয়াচলিস্টে সেভড' : 'ওয়াচলিস্টে রাখুন'}</span>
      </button>
    );
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={isBusy}
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          saved
            ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
            : 'bg-white text-slate-700 border-slate-300 hover:border-blue-500 hover:text-blue-700'
        } ${className}`}
      >
        {isBusy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        ) : saved ? (
          <Check className="w-3.5 h-3.5 text-amber-600 shrink-0" />
        ) : (
          <Bookmark className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        )}
        <span>
          {saved
            ? 'ওয়াচলিস্টে সেভড · Saved'
            : 'Save to Watchlist / ওয়াচলিস্টে রাখুন'}
        </span>
      </button>
      {feedback && <span className="text-[11px] text-rose-600">{feedback}</span>}
    </div>
  );
}
