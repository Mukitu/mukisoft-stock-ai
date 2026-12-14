import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, ShieldCheck, X } from 'lucide-react';

export interface ConfirmDetailItem {
  label: string;
  value: string;
  mono?: boolean;
}

export interface ConfirmActionConfig {
  tone: 'danger' | 'warning' | 'primary';
  title: string;
  message: string;
  details?: ConfirmDetailItem[];
  confirmLabel?: string;
  cancelLabel?: string;
  noteLabel?: string;
  notePlaceholder?: string;
  onConfirm: (noteValue: string) => Promise<void> | void;
}

interface ConfirmActionModalProps {
  config: ConfirmActionConfig | null;
  onClose: () => void;
}

export function ConfirmActionModal({ config, onClose }: ConfirmActionModalProps) {
  const [confirming, setConfirming] = useState(false);
  const [noteValue, setNoteValue] = useState('');

  useEffect(() => {
    setNoteValue('');
    setConfirming(false);
  }, [config]);

  useEffect(() => {
    if (!config) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirming) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [config, confirming, onClose]);

  if (!config) return null;

  const isDanger = config.tone === 'danger';
  const isWarning = config.tone === 'warning';

  const iconWrapClass = isDanger
    ? 'bg-rose-100 text-rose-700 border border-rose-200'
    : isWarning
      ? 'bg-amber-100 text-amber-800 border border-amber-200'
      : 'bg-blue-100 text-blue-700 border border-blue-200';

  const titleColorClass = isDanger
    ? 'text-rose-800'
    : isWarning
      ? 'text-amber-900'
      : 'text-slate-900';

  const confirmBtnClass = isDanger
    ? 'bg-rose-600 hover:bg-rose-700 text-white'
    : isWarning
      ? 'bg-amber-600 hover:bg-amber-700 text-white'
      : 'bg-blue-700 hover:bg-blue-800 text-white';

  const handleConfirmClick = async () => {
    if (confirming) return;
    setConfirming(true);
    try {
      await config.onConfirm(noteValue);
      onClose();
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-modal-title"
      onClick={() => {
        if (!confirming) onClose();
      }}
    >
      <div
        className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with Warning / Shield Icon */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconWrapClass}`}
            >
              {isDanger || isWarning ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <ShieldCheck className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3
                id="confirm-action-modal-title"
                className={`text-sm sm:text-base font-extrabold leading-snug ${titleColorClass}`}
              >
                {config.title}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                অ্যাকশন সম্পন্ন করার আগে তথ্য যাচাই করে নিন
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={confirming}
            onClick={onClose}
            aria-label="Close confirmation modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Message */}
        <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{config.message}</p>

        {/* Target Details Summary */}
        {config.details && config.details.length > 0 && (
          <dl className="rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 space-y-2 text-xs">
            {config.details.map((item) => (
              <div
                key={`${item.label}:${item.value}`}
                className="flex items-start justify-between gap-3"
              >
                <dt className="text-slate-500 font-medium shrink-0">{item.label}:</dt>
                <dd
                  className={`text-right font-bold text-slate-900 break-all ${
                    item.mono ? 'font-mono-num' : ''
                  }`}
                >
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {/* Optional Note Input (e.g. for Payment Rejection) */}
        {config.noteLabel && (
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              {config.noteLabel}
            </label>
            <textarea
              rows={3}
              value={noteValue}
              onChange={(e) => setNoteValue(e.target.value)}
              disabled={confirming}
              placeholder={config.notePlaceholder || 'ঐচ্ছিক নোট লিখুন...'}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-slate-900 outline-none focus:border-rose-600 focus:bg-white disabled:opacity-60"
            />
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={confirming}
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold cursor-pointer"
          >
            {config.cancelLabel || 'বাতিল করুন (Cancel)'}
          </button>
          <button
            type="button"
            disabled={confirming}
            onClick={() => void handleConfirmClick()}
            className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl disabled:opacity-60 text-xs font-bold transition-colors cursor-pointer ${confirmBtnClass}`}
          >
            {confirming && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{config.confirmLabel || 'নিশ্চিত করুন (Confirm)'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
