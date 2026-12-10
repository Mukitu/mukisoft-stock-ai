import { AlertTriangle, Cpu, FileText, ShieldAlert, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

export function RiskDisclosurePage() {
  return (
    <main className="max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 flex-1">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 md:p-10 space-y-6 shadow-xs">
        {/* Institutional SaaS Compliance Header */}
        <header className="border-b border-slate-200 pb-6 space-y-2.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200/80 px-3 py-1 rounded-md">
            <span>আইনি সতর্কীকরণ, ব্যবহারের শর্তাবলি ও ঝুঁকি নীতিমালা • সর্বশেষ হালনাগাদ ২০২৬</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            শর্তাবলি, বিনিয়োগ ঝুঁকি ও ব্যবহারকারীর সম্মতি নীতিমালা
          </h1>
          <p className="text-sm font-medium text-slate-600">
            MukiSoft Stock AI — শিক্ষামূলক ও কোয়ান্টিটেটিভ স্টক মার্কেট রিসার্চ ও টেকনিক্যাল অ্যানালিটিক্স SaaS সফটওয়্যার
          </p>
        </header>

        <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
          {/* Top Highlight Alert Box */}
          <section
            aria-label="গুরুত্বপূর্ণ আইনি ও নিজস্ব ঝুঁকি সতর্কতা"
            className="p-5 sm:p-6 rounded-xl bg-amber-50 border border-amber-300/90 space-y-2 text-amber-950"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h2 className="text-base font-bold text-amber-950">
                  ⚠️ গুরুত্বপূর্ণ ঘোষণা: কেবল শিক্ষামূলক ও রিসার্চ সফটওয়্যার (Not Financial Advice)
                </h2>
                <p className="leading-relaxed">
                  <strong>MukiSoft Technology</strong> একটি সফটওয়্যার ও ডেটা অ্যানালিটিক্স সেবাদাতা প্রতিষ্ঠান—এটি কোনো{' '}
                  <strong>BSEC (Bangladesh Securities and Exchange Commission)-নিবন্ধিত বিনিয়োগ উপদেষ্টা (Investment Advisor), মার্চেন্ট ব্যাংকার, পোর্টফোলিও ম্যানেজার বা স্টক ব্রোকার নয়</strong>।
                  MukiSoft Stock AI প্ল্যাটফর্মে প্রদর্শিত সকল টেকনিক্যাল ইন্ডিকেটর, ML মডেল স্কোর, R1/S1 লেভেল এবং স্ক্রিনার ফলাফল পাবলিক DSE ও CSE মার্কেট ডেটা থেকে স্বয়ংক্রিয় গাণিতিক সূত্রে হিসাবকৃত আউটপুট—যা শুধুমাত্র শিক্ষামূলক ও ব্যবহারকারীর নিজস্ব গবেষণার জন্য প্রদর্শিত হয়। আমরা কোনো ব্যক্তিগত বিনিয়োগ পরামর্শ, শেয়ার কেনাবেচার টিপস বা মুনাফার গ্যারান্টি প্রদান করি না।
                </p>
              </div>
            </div>
          </section>

          {/* Section 1 */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                <Cpu className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ১. কোয়ান্টিটেটিভ রিসার্চ ও টেকনিক্যাল ইন্ডিকেটর অ্যানালিটিক্স SaaS টুল
              </h2>
            </div>
            <p className="leading-relaxed">
              MukiSoft Stock AI হলো একটি স্ব-পরিচালিত (self-directed) কোয়ান্টিটেটিভ রিসার্চ ও টেকনিক্যাল ইন্ডিকেটর অ্যানালিটিক্স সফটওয়্যার। এই টুলটি ঐতিহাসিক OHLCV ডেটার ওপর SMA, EMA, RSI, MACD, Bollinger Bands, ATR-ভিত্তিক R1/S1 লেভেল এবং ১৭-ফিচার গাণিতিক মডেল প্রয়োগ করে চার্ট ও সারাংশ তৈরি করে। এটি কোনো বিনিয়োগ পরামর্শ, অ্যাসেট ম্যানেজমেন্ট বা ব্রোকারেজ সেবা নয়।
            </p>
          </section>

          {/* Section 2 */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ২. পুঁজিবাজারের ঝুঁকি, মুনাফার নিশ্চয়তা না থাকা ও ব্যবহারকারীর একক দায়ভার
              </h2>
            </div>
            <p className="leading-relaxed">
              ঢাকা স্টক এক্সচেঞ্জ (DSE) ও চট্টগ্রাম স্টক এক্সচেঞ্জ (CSE)-এ যেকোনো শেয়ার ক্রয়-বিক্রয় উল্লেখযোগ্য আর্থিক ঝুঁকি ও বাজার ওঠানামার অধীন। অতীতের গাণিতিক ডেটা বা টেকনিক্যাল ইন্ডিকেটরের অবস্থান ভবিষ্যতের বাজার ফলাফল বা মুনাফার কোনো নিশ্চয়তা দেয় না। এই সফটওয়্যারের কোনো ডেটা, স্ক্রিনার বা এক্সপোর্টকৃত রিপোর্ট দেখে ব্যবহারকারী কোনো বিনিয়োগ সিদ্ধান্ত নিলে তার লাভ বা ক্ষতির সম্পূর্ণ দায়ভার একান্তই ব্যবহারকারীর নিজের, এবং এ বিষয়ে MukiSoft Stock AI বা MukiSoft Technology-র কোনো আর্থিক বা আইনি দায়বদ্ধতা থাকবে না।
            </p>
          </section>

          {/* Section 3 */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
            <h2 className="text-base font-bold text-slate-900">
              ৩. সফটওয়্যার সাবস্ক্রিপশন ফি ও ব্যবহারকারীর সম্মতি (SaaS Tool Access Fee)
            </h2>
            </div>
            <p className="leading-relaxed">
              BDApps (Robi &amp; Cirkle) সাবস্ক্রিপশন গ্রহণের পূর্বে প্রতিটি ব্যবহারকারীকে বাধ্যতামূলকভাবে &lsquo;I Agree&rsquo; সম্মতি প্রদান করতে হয়। নির্ধারিত ফি (২.৭৮ টাকা/দিন ভ্যাট+এসডি+এসসি সহ) শুধুমাত্র একটি{' '}
              <strong className="text-slate-900">সফটওয়্যার ও অ্যানালাইসিস ড্যাশবোর্ড অ্যাক্সেস ফি (SaaS Tool Access Fee)</strong>, যা আনলিমিটেড কোয়ান্টিটেটিভ স্ক্রিনার স্ক্যান, মাল্টি-ইন্ডিকেটর টেকনিক্যাল ড্যাশবোর্ড এবং ডাউনলোডযোগ্য PDF/PNG রিসার্চ রিপোর্ট আনলক করার জন্য প্রযোজ্য—কখনোই আর্থিক পরামর্শ বা নিশ্চিত মুনাফার ফি নয়।{' '}
              <strong className="text-slate-900">
                আমরা কোনো বিনিয়োগ পরামর্শ, পোর্টফোলিও ম্যানেজমেন্ট বা শেয়ার কেনাবেচার টিপস বিক্রি করি না; আপনার বিনিয়োগ সিদ্ধান্ত ও আর্থিক ঝুঁকি সম্পূর্ণভাবে আপনার নিজস্ব।
              </strong>
            </p>
          </section>

          {/* Section 4 */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৪. স্বয়ংক্রিয় রিপোর্ট, OCR ও পাবলিক ডেটার সীমাবদ্ধতা
              </h2>
            </div>
            <p className="leading-relaxed">
              ডাউনলোডকৃত PNG/PDF রিসার্চ রিপোর্ট, ডকুমেন্ট OCR আউটপুট এবং R1/S1 টেকনিক্যাল লেভেলসমূহ ব্যবহারকারীর প্রদত্ত বা পাবলিকলি প্রাপ্ত ডেটার ওপর ভিত্তি করে স্বয়ংক্রিয়ভাবে তৈরি হয়। যেকোনো বিনিয়োগ সিদ্ধান্তের পূর্বে অফিশিয়াল DSE/CSE প্রকাশনা ও প্রয়োজনে BSEC-নিবন্ধিত লাইসেন্সপ্রাপ্ত আর্থিক উপদেষ্টার মাধ্যমে তথ্য যাচাই করে নেওয়ার পরামর্শ দেওয়া হলো।
            </p>
          </section>
        </div>

        {/* Footer Return Actions */}
        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-slate-500">
            MukiSoft Technology · Educational &amp; Quantitative Stock Research Analytics SaaS
          </span>
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold transition-colors"
            >
              হোম পেজে ফিরুন
            </Link>
            <Link
              to="/analyzer"
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold transition-colors"
            >
              AI অ্যানালাইজার খুলুন
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
