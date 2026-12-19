import {
  AlertTriangle,
  Building2,
  Cpu,
  FileText,
  KeyRound,
  Mail,
  Scale,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';

export function TermsPage() {
  return (
    <main className="max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 flex-1">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 md:p-10 space-y-6 shadow-xs">
        <header className="border-b border-slate-200 pb-6 space-y-2.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200/80 px-3 py-1 rounded-md">
            <span>Terms of Service • ব্যবহারের শর্তাবলি • Last Updated 2026</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Terms of Service / ব্যবহারের শর্তাবলি — MukiSoft Stock AI
          </h1>
          <p className="text-sm font-medium text-slate-600">
            Terms governing access to and use of <strong className="text-slate-900">stock.mukisoft.tech</strong>{' '}
            operated by MukiSoft Technology.
          </p>
        </header>

        <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
          {/* Top Highlight Alert Box */}
          <section
            aria-label="Educational and Quantitative Research Disclaimer"
            className="p-5 sm:p-6 rounded-xl bg-amber-50 border border-amber-300/90 space-y-2 text-amber-950"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h2 className="text-base font-bold text-amber-950">
                  ⚠️ শিক্ষামূলক ও কোয়ান্টিটেটিভ রিসার্চ টুল (Not Financial Advice)
                </h2>
                <p className="leading-relaxed">
                  <strong>MukiSoft Stock AI</strong> একটি সফটওয়্যার ও ডেটা অ্যানালিটিক্স প্ল্যাটফর্ম।
                  <strong> MukiSoft Technology</strong> কোনো{' '}
                  <strong>
                    BSEC (Bangladesh Securities and Exchange Commission)-নিবন্ধিত বিনিয়োগ উপদেষ্টা
                    (Investment Advisor), মার্চেন্ট ব্যাংকার, পোর্টফোলিও ম্যানেজার বা স্টক ব্রোকার নয়
                  </strong>{' '}
                  এবং ঢাকা স্টক এক্সচেঞ্জ (DSE) বা চট্টগ্রাম স্টক এক্সচেঞ্জ (CSE)-এর সাথে অধিভুক্ত নয়।
                  সকল ইন্ডিকেটর, ML মডেল স্কোর, R1/S1 লেভেল ও স্ক্রিনার আউটপুট কেবল শিক্ষামূলক ও
                  নিজস্ব গবেষণার জন্য—কোনো বিনিয়োগ পরামর্শ বা মুনাফার গ্যারান্টি নয়।
                </p>
              </div>
            </div>
          </section>

          {/* Section 1: Scope & Compliance */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                <Cpu className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ১. সেবার পরিধি ও স্বীকৃতি (Service Scope &amp; Acceptance)
              </h2>
            </div>
            <p className="leading-relaxed">
              MukiSoft Stock AI ব্যবহার বা অ্যাকাউন্ট নিবন্ধনের মাধ্যমে আপনি এই ব্যবহারের শর্তাবলি,{' '}
              <Link to="/privacy" className="text-blue-700 font-semibold hover:underline">
                Privacy Policy
              </Link>{' '}
              এবং{' '}
              <Link to="/risk-disclosure" className="text-blue-700 font-semibold hover:underline">
                Risk Disclosure Policy
              </Link>
              -তে সম্মত হচ্ছেন। এই সফটওয়্যারটি পাবলিক ঐতিহাসিক OHLCV ডেটার ওপর গাণিতিক ও টেকনিক্যাল
              ইন্ডিকেটর (SMA, EMA, RSI, MACD, Bollinger Bands, ATR-ভিত্তিক R1/S1 লেভেল এবং ১৭-ফিচার
              মডেল) প্রয়োগ করে স্ব-পরিচালিত (self-directed) রিসার্চ রিপোর্ট তৈরি করে। প্ল্যাটফর্মটি কোনো
              মূল্য-সংবেদনশীল অভ্যন্তরীণ তথ্য (PSI / Insider Information) প্রদান করে না।
            </p>
          </section>

          {/* Section 2: No BO / CDBL / Funds */}
          <section className="p-5 sm:p-6 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2 text-slate-800">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ২. কোনো BO অ্যাকাউন্ট, ট্রেড এক্সিকিউশন বা তহবিল ধারণ নেই
              </h2>
            </div>
            <p className="leading-relaxed">
              Depositories Act, 1999 এবং CDBL/BO বিধিমালা অনুসরণ করে আমরা কখনোই কোনো ব্যবহারকারীর BO
              অ্যাকাউন্ট নম্বর, CDBL ক্রেডেনশিয়াল বা ব্রোকারেজ পাসওয়ার্ড চাই না, সংরক্ষণ করি না বা
              লিংক করি না। প্ল্যাটফর্মের মাধ্যমে কোনো শেয়ার কেনাবেচার অর্ডার সম্পন্ন করা হয় না এবং আমরা
              কোনো নগদ আমানত বা সিকিউরিটিজ ধারণ করি না।
            </p>
          </section>

          {/* Section 3: Account Security & Acceptable Use */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৩. অ্যাকাউন্ট নিরাপত্তা ও গ্রহণযোগ্য ব্যবহার (Account Security &amp; Acceptable Use)
              </h2>
            </div>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700">
              <li>
                <strong className="text-slate-900">অ্যাকাউন্ট নিরাপত্তা:</strong> আপনার লগইন ইমেইল,
                পাসওয়ার্ড বা Google OAuth অ্যাক্সেসের গোপনীয়তা রক্ষার দায়িত্ব আপনার নিজস্ব। আপনার
                অ্যাকাউন্টের অধীনে পরিচালিত সকল কার্যক্রমের জন্য আপনি দায়ী থাকবেন।
              </li>
              <li>
                <strong className="text-slate-900">নিষিদ্ধ কার্যক্রম:</strong> বাজার কারসাজি বা
                গুজব ছড়ানো (Market Manipulation / Rumor-Mongering, Sec. 17), প্ল্যাটফর্মের ডেটা
                অটোমেটেড স্ক্র্যাপিং/বাণিজ্যিক পুনঃবিতরণ, রিভার্স ইঞ্জিনিয়ারিং, ফ্রি কোটা বা পেওয়াল
                বাইপাসের চেষ্টা, এবং অন্যের ব্যক্তিগত/সংবেদনশীল নথি (NID, ব্যাংক স্টেটমেন্ট, BO/CDBL
                তথ্য) আপলোড করা সম্পূর্ণ নিষিদ্ধ।
              </li>
              <li>
                <strong className="text-slate-900">অ্যাক্সেস স্থগিতকরণ:</strong> শর্তাবলি লঙ্ঘন বা
                সিস্টেমের অপব্যবহার প্রমাণিত হলে MukiSoft Technology পূর্ব নোটিশ ছাড়াই সংশ্লিষ্ট
                অ্যাকাউন্ট সাময়িক বা স্থায়ীভাবে স্থগিত করার অধিকার সংরক্ষণ করে।
              </li>
            </ul>
          </section>

          {/* Section 4: Subscription, bKash & Refund Terms */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৪. সাবস্ক্রিপশন, bKash/BDT পেমেন্ট ও রিফান্ড নীতিমালা (Subscriptions &amp; Refunds)
              </h2>
            </div>
            <p className="leading-relaxed">
              অনুমোদিত দেশীয় পেমেন্ট চ্যানেলের (যেমন <strong>bKash / মোবাইল ব্যাংকিং</strong>)
              মাধ্যমে <strong>বাংলাদেশি টাকায় (BDT)</strong> আদায়কৃত নির্ধারিত ফি একটি{' '}
              <strong>সফটওয়্যার ও অ্যানালাইসিস ড্যাশবোর্ড অ্যাক্সেস ফি (SaaS Tool Access Fee)</strong>,
              যা আনলিমিটেড স্ক্রিনার স্ক্যান, ওয়াচলিস্ট, মাল্টি-ইন্ডিকেটর ড্যাশবোর্ড ও PDF/PNG রিসার্চ
              রিপোর্ট আনলক করার জন্য প্রযোজ্য—এটি কোনো বিনিয়োগ, আমানত বা নিশ্চিত মুনাফার স্কিম নয়।
              প্ল্যাটফর্মে কোনো বৈদেশিক মুদ্রা (FX) লেনদেন বা আন্তঃসীমান্ত অর্থ স্থানান্তর পরিচালিত হয়
              না।
            </p>
            <p className="leading-relaxed text-xs sm:text-sm border-t border-slate-200/80 pt-2">
              <strong className="text-slate-900">বাতিলকরণ ও রিফান্ড (Cancellation &amp; Refund):</strong>{' '}
              ডিজিটাল কমার্স পরিচালনা নির্দেশিকা ২০২১ অনুযায়ী, তাৎক্ষণিক ডিজিটাল সফটওয়্যার অ্যাক্সেস
              প্রদত্ত হওয়ায় ইতিমধ্যে সক্রিয় মেয়াদের সাবস্ক্রিপশন ফি সাধারণত অফেরতযোগ্য। তবে প্রমাণিত
              টেকনিক্যাল ত্রুটি বা দ্বৈত পেমেন্টের (duplicate bKash/BDT payment) ক্ষেত্রে পেমেন্টের ৭
              দিনের মধ্যে{' '}
              <a
                href="mailto:contact@mukisoft.tech"
                className="text-blue-700 font-semibold hover:underline"
              >
                contact@mukisoft.tech
              </a>{' '}
              ঠিকানায় ট্রানজেকশন আইডিসহ আবেদন করলে যাচাই সাপেক্ষে ৭–১০ কার্যদিবসের মধ্যে
              রিফান্ড/সমাধান প্রদান করা হয়।
            </p>
          </section>

          {/* Section 5: Data Accuracy & Limitation of Liability */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৫. ডেটার নির্ভুলতা ও দায়বদ্ধতার সীমা (Limitation of Liability)
              </h2>
            </div>
            <p className="leading-relaxed">
              পাবলিক DSE/CSE ডেটা উৎসের বিলম্ব, নেটওয়ার্ক ত্রুটি বা স্বয়ংক্রিয় গাণিতিক হিসাবের কারণে
              তথ্যে অসঙ্গতি থাকতে পারে। যেকোনো বিনিয়োগ সিদ্ধান্তের আগে অফিশিয়াল{' '}
              <a
                href="https://www.dsebd.org/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-700 font-semibold hover:underline"
              >
                DSE (dsebd.org)
              </a>{' '}
              ও{' '}
              <a
                href="https://www.cse.com.bd/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-700 font-semibold hover:underline"
              >
                CSE (cse.com.bd)
              </a>{' '}
              তথ্য এবং প্রয়োজনে BSEC-নিবন্ধিত লাইসেন্সপ্রাপ্ত আর্থিক উপদেষ্টার পরামর্শ নিন। অতীতের
              ডেটা ভবিষ্যতের ফলাফলের নিশ্চয়তা দেয় না; আপনার সকল বিনিয়োগ সিদ্ধান্ত, লাভ ও ক্ষতির একক
              দায়ভার আপনার নিজস্ব।
            </p>
          </section>

          {/* Section 6: Jurisdiction & Contact */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৬. প্রযোজ্য আইন, এখতিয়ার ও যোগাযোগ (Jurisdiction &amp; Contact)
              </h2>
            </div>
            <p className="leading-relaxed">
              এই শর্তাবলি বাংলাদেশের প্রচলিত আইন অনুযায়ী পরিচালিত ও ব্যাখ্যাত হবে। যেকোনো আইনি বিরোধ
              বা অভিযোগের ক্ষেত্রে <strong>রাজশাহী, বাংলাদেশের (Rajshahi, Bangladesh)</strong>{' '}
              উপযুক্ত আদালতের এখতিয়ার প্রযোজ্য হবে। আমরা সময়ে সময়ে এই শর্তাবলি হালনাগাদ করতে পারি;
              হালনাগাদের পর সেবা ব্যবহার অব্যাহত রাখলে তা পরিবর্তিত শর্তাবলিতে সম্মতি হিসেবে গণ্য হবে।
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm pt-1">
              <div className="flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
                <span>
                  <strong className="text-slate-900">Merchant:</strong> MukiSoft Technology
                </span>
              </div>
              <div>
                <strong className="text-slate-900">Proprietor:</strong> Mukitu Islam Nishat
              </div>
              <div>
                <strong className="text-slate-900">Location:</strong> Rajshahi, Bangladesh
              </div>
              <div className="flex items-center gap-1.5">
                <Mail className="w-4 h-4 text-blue-700 shrink-0" />
                <a
                  href="mailto:contact@mukisoft.tech"
                  className="text-blue-700 font-semibold hover:underline"
                >
                  contact@mukisoft.tech
                </a>
              </div>
            </div>
          </section>
        </div>

        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-slate-500">
            MukiSoft Technology · Terms of Service · stock.mukisoft.tech
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/privacy"
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold transition-colors"
            >
              Privacy Policy
            </Link>
            <Link
              to="/risk-disclosure"
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold transition-colors"
            >
              Risk Disclosure
            </Link>
            <Link
              to="/"
              className="px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-semibold transition-colors"
            >
              হোম পেজে ফিরুন
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
