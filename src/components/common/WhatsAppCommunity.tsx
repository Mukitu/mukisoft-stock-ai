export const WHATSAPP_COMMUNITY_URL = 'https://chat.whatsapp.com/EQjZPfVdf0YIKwH62yptTW';

/**
 * Crisp inline WhatsApp SVG icon to avoid external asset dependencies.
 */
export function WhatsAppIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.48 0 .12 5.36.12 11.94c0 2.1.55 4.16 1.6 5.97L0 24l6.26-1.64a11.9 11.9 0 0 0 5.8 1.48h.01c6.58 0 11.93-5.36 11.93-11.94 0-3.19-1.24-6.18-3.48-8.42Zm-8.45 18.35h-.01a9.89 9.89 0 0 1-5.04-1.38l-.36-.21-3.72.97.99-3.62-.24-.37a9.87 9.87 0 0 1-1.52-5.28C2.17 6.49 6.61 2.05 12.07 2.05c2.64 0 5.12 1.03 6.99 2.9a9.83 9.83 0 0 1 2.89 6.99c0 5.46-4.44 9.89-9.88 9.89Zm5.42-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.08-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z" />
    </svg>
  );
}

/**
 * Clean light-emerald discussion banner placed outside and below the stock analysis report container.
 */
export function WhatsAppReportBanner() {
  return (
    <aside
      data-export-ignore="true"
      aria-label="Official WhatsApp Research Community"
      className="bg-emerald-50/90 border border-emerald-200 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
          <WhatsAppIcon className="w-5 h-5" />
        </div>
        <p className="text-xs sm:text-sm font-medium text-emerald-950 leading-relaxed">
          টেকনিক্যাল চার্ট, ইন্ডিকেটর ও কোয়ান্টিটেটিভ রিসার্চ নিয়ে শিক্ষামূলক আলোচনায় যুক্ত হতে আমাদের অফিশিয়াল WhatsApp কমিউনিটিতে যোগ দিন।
        </p>
      </div>
      <a
        href={WHATSAPP_COMMUNITY_URL}
        target="_blank"
        rel="noopener noreferrer"
        data-export-ignore="true"
        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 shadow-2xs"
      >
        <WhatsAppIcon className="w-4 h-4" />
        <span>WhatsApp গ্রুপে যোগ দিন</span>
      </a>
    </aside>
  );
}

/**
 * Subtle floating WhatsApp Trader Community button at the bottom-right corner.
 */
export function FloatingWhatsAppButton() {
  return (
    <a
      href={WHATSAPP_COMMUNITY_URL}
      target="_blank"
      rel="noopener noreferrer"
      data-export-ignore="true"
      aria-label="Join Official WhatsApp Research Community"
      className="fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-lg border border-emerald-500/40 transition-all hover:shadow-xl"
    >
      <WhatsAppIcon className="w-4 h-4 shrink-0" />
      <span>Research Community</span>
    </a>
  );
}
