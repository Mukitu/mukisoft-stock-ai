import {
  AlertTriangle,
  Building2,
  Cpu,
  FileText,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';

export function RiskDisclosurePage() {
  return (
    <main className="max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 flex-1">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 md:p-10 space-y-6 shadow-xs">
        {/* Institutional SaaS Compliance Header */}
        <header className="border-b border-slate-200 pb-6 space-y-2.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200/80 px-3 py-1 rounded-md">
            <span>আইনি সতর্কীকরণ, প্রাইভেসি, রিফান্ড ও ঝুঁকি নীতিমালা • সর্বশেষ হালনাগাদ ২০২৬</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            শর্তাবলি, প্রাইভেসি, রিফান্ড ও বিনিয়োগ ঝুঁকি নীতিমালা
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
                ১. কোয়ান্টিটেটিভ রিসার্চ SaaS টুল ও BSEC বিধিমালা পরিপালন
              </h2>
            </div>
            <p className="leading-relaxed">
              MukiSoft Stock AI হলো একটি স্ব-পরিচালিত (self-directed) কোয়ান্টিটেটিভ রিসার্চ ও টেকনিক্যাল ইন্ডিকেটর অ্যানালিটিক্স সফটওয়্যার (বাংলাদেশ সংবিধানের ৪০ অনুচ্ছেদ অনুযায়ী আইনসম্মত আইটি ও সফটওয়্যার অ্যানালিটিক্স পেশার সীমার মধ্যে পরিচালিত, এবং ৩৯ অনুচ্ছেদের অধীন দায়িত্বশীল ও তথ্যভিত্তিক প্রকাশনা নীতিমালা অনুসরণকারী)। এই টুলটি পাবলিক ঐতিহাসিক OHLCV ডেটার ওপর SMA, EMA, RSI, MACD, Bollinger Bands, ATR-ভিত্তিক R1/S1 লেভেল এবং ১৭-ফিচার গাণিতিক মডেল প্রয়োগ করে চার্ট ও সারাংশ তৈরি করে। এটি BSEC Act, 1993, Securities and Exchange Ordinance, 1969 বা BSEC (Investment Advisor) Rules-এর অধীন কোনো বিনিয়োগ পরামর্শ, পোর্টফোলিও/অ্যাসেট ম্যানেজমেন্ট বা ব্রোকারেজ সেবা নয়। প্ল্যাটফর্মটি কোনো মূল্য-সংবেদনশীল অভ্যন্তরীণ তথ্য (PSI / Insider Information) সংগ্রহ বা সরবরাহ করে না এবং বাজার কারসাজিমূলক বা গুজব-নির্ভর (Market Manipulation / Rumor-Mongering, Sec. 17) যেকোনো কার্যক্রমে এই সফটওয়্যারের আউটপুট ব্যবহার সম্পূর্ণভাবে নিষিদ্ধ।
            </p>
          </section>

          {/* Section 2: Depositories Act 1999 & CDBL / BO Account Rules */}
          <section
            aria-label="BO অ্যাকাউন্ট ও আমানত সংক্রান্ত ঘোষণা"
            className="p-5 sm:p-6 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2 text-slate-800"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ২. BO অ্যাকাউন্ট ও আমানত সংক্রান্ত ঘোষণা (No BO Account Access &amp; No Custody of Funds/Securities)
              </h2>
            </div>
            <p className="leading-relaxed">
              Depositories Act, 1999 এবং CDBL / BO (Beneficiary Owner) বিধিমালা সম্পূর্ণভাবে অনুসরণ করে{' '}
              <strong className="text-slate-900">MukiSoft Stock AI ও MukiSoft Technology</strong> স্পষ্টভাবে ঘোষণা করছে যে:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700">
              <li>
                <strong className="text-slate-900">কোনো BO / CDBL / ব্রোকারেজ অ্যাক্সেস নেই:</strong> আমরা কখনোই কোনো ব্যবহারকারীর BO (Beneficiary Owner) অ্যাকাউন্ট নম্বর, CDBL ক্রেডেনশিয়াল বা ব্রোকারেজ হাউজের ট্রেডিং পাসওয়ার্ড/পিন চাই না, সংরক্ষণ করি না, লিংক করি না বা পরিচালনা করি না।
              </li>
              <li>
                <strong className="text-slate-900">কোনো ট্রেড এক্সিকিউশন বা তহবিল/সিকিউরিটিজ ধারণ নয়:</strong> এই প্ল্যাটফর্মের মাধ্যমে কোনো শেয়ার ক্রয়-বিক্রয় অর্ডার সম্পন্ন করা হয় না এবং আমরা কখনোই ব্যবহারকারীর কোনো নগদ বিনিয়োগ মূলধন (investor capital), আমানত (deposit) বা সিকিউরিটিজ ধারণ/সংরক্ষণ (custody) করি না।
              </li>
              <li>
                <strong className="text-slate-900">নিরাপত্তা সতর্কতা:</strong> অনুগ্রহ করে ওয়েবসাইটের কোনো ফর্ম, ডকুমেন্ট OCR আপলোড বা কমিউনিটি চ্যানেলে কখনোই আপনার BO অ্যাকাউন্ট নম্বর, CDBL/ব্রোকারেজ পাসওয়ার্ড, NID বা ব্যাংক তথ্য শেয়ার করবেন না।
              </li>
            </ul>
          </section>

          {/* Section 3 */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৩. পুঁজিবাজারের ঝুঁকি, মুনাফার নিশ্চয়তা না থাকা ও ব্যবহারকারীর একক দায়ভার
              </h2>
            </div>
            <p className="leading-relaxed">
              ঢাকা স্টক এক্সচেঞ্জ (DSE) ও চট্টগ্রাম স্টক এক্সচেঞ্জ (CSE)-এ যেকোনো শেয়ার ক্রয়-বিক্রয় উল্লেখযোগ্য আর্থিক ঝুঁকি ও বাজার ওঠানামার অধীন। অতীতের গাণিতিক ডেটা বা টেকনিক্যাল ইন্ডিকেটরের অবস্থান ভবিষ্যতের বাজার ফলাফল বা মুনাফার কোনো নিশ্চয়তা দেয় না। ভোক্তা অধিকার সংরক্ষণ আইন, ২০০৯-এর ধারা ৪৪ ও ৪৫ (Sections 44 &amp; 45) অনুযায়ী আমরা কোনো মিথ্যা বা বিভ্রান্তিকর বিজ্ঞাপন, অতিরঞ্জিত সাফল্যের দাবি বা ঝুঁকিমুক্ত মুনাফার প্রতিশ্রুতি দেই না এবং সেবার মূল্য (২.৭৮ টাকা/দিন ভ্যাট+এসডি+এসসি সহ) ও শর্তাবলি স্বচ্ছভাবে প্রকাশ করি। এই সফটওয়্যারের কোনো ডেটা, স্ক্রিনার বা এক্সপোর্টকৃত রিপোর্ট দেখে ব্যবহারকারী কোনো বিনিয়োগ সিদ্ধান্ত নিলে তার লাভ বা ক্ষতির সম্পূর্ণ দায়ভার একান্তই ব্যবহারকারীর নিজের, এবং এ বিষয়ে MukiSoft Stock AI বা MukiSoft Technology-র কোনো আর্থিক বা আইনি দায়বদ্ধতা থাকবে না।
            </p>
          </section>

          {/* Section 4 */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৪. সফটওয়্যার সাবস্ক্রিপশন ফি, BDT পেমেন্ট, বাতিলকরণ ও রিফান্ড নীতিমালা (SaaS Access Fee)
              </h2>
            </div>
            <p className="leading-relaxed">
              BDApps (Robi &amp; Cirkle) সাবস্ক্রিপশন গ্রহণের পূর্বে প্রতিটি ব্যবহারকারীকে বাধ্যতামূলকভাবে &lsquo;I Agree&rsquo; সম্মতি প্রদান করতে হয়। নির্ধারিত দৈনিক অটো-রিনিউয়াল ফি (২.৭৮ টাকা/দিন ভ্যাট+এসডি+এসসি সহ) শুধুমাত্র অনুমোদিত দেশীয় টেলিকম বিলিং চ্যানেলের মাধ্যমে <strong className="text-slate-900">বাংলাদেশি টাকায় (BDT)</strong> আদায়কৃত একটি{' '}
              <strong className="text-slate-900">সফটওয়্যার ও অ্যানালাইসিস ড্যাশবোর্ড অ্যাক্সেস ফি (SaaS Tool Access Fee)</strong>, যা আনলিমিটেড কোয়ান্টিটেটিভ স্ক্রিনার স্ক্যান, মাল্টি-ইন্ডিকেটর টেকনিক্যাল ড্যাশবোর্ড এবং ডাউনলোডযোগ্য PDF/PNG রিসার্চ রিপোর্ট আনলক করার জন্য প্রযোজ্য—কখনোই আর্থিক পরামর্শ, নিশ্চিত মুনাফা, আমানত সংগ্রহ বা যৌথ বিনিয়োগ (pooled investment) স্কিম নয়। বাংলাদেশ ব্যাংকের পেমেন্ট ও AML বিধিমালা (Foreign Exchange Regulation Act, 1947 ও Money Laundering Prevention Act, 2012) অনুসারে প্ল্যাটফর্মে কোনো বৈদেশিক মুদ্রা (FX) লেনদেন, আমানত গ্রহণ বা আন্তঃসীমান্ত অর্থ স্থানান্তর পরিচালিত হয় না।{' '}
              <strong className="text-slate-900">
                আমরা কোনো বিনিয়োগ পরামর্শ, পোর্টফোলিও ম্যানেজমেন্ট বা শেয়ার কেনাবেচার টিপস বিক্রি করি না; আপনার বিনিয়োগ সিদ্ধান্ত ও আর্থিক ঝুঁকি সম্পূর্ণভাবে আপনার নিজস্ব।
              </strong>
            </p>
            <p className="leading-relaxed pt-1 border-t border-slate-200/80 text-xs sm:text-sm">
              <strong className="text-slate-900">বাতিলকরণ ও রিফান্ড (Cancellation &amp; Refund):</strong> ব্যবহারকারী যেকোনো সময়{' '}
              <Link to="/dashboard" className="text-blue-700 font-semibold hover:underline">
                সাবস্ক্রাইবার ড্যাশবোর্ডের
              </Link>{' '}
              &lsquo;One-Click Unsubscribe&rsquo; বাটনের মাধ্যমে তাৎক্ষণিকভাবে সাবস্ক্রিপশন বাতিল করতে পারবেন, যার ফলে পরবর্তী দৈনিক চার্জ বন্ধ হয়ে যাবে। ডিজিটাল কমার্স পরিচালনা নির্দেশিকা ২০২১ অনুযায়ী, তাৎক্ষণিক ডিজিটাল সফটওয়্যার অ্যাক্সেস প্রদত্ত হওয়ায় ইতিমধ্যে ব্যবহৃত দৈনিক চার্জ সাধারণত অফেরতযোগ্য; তবে প্রমাণিত টেকনিক্যাল ত্রুটি বা দ্বৈত চার্জের ক্ষেত্রে ৭ দিনের মধ্যে{' '}
              <a href="mailto:contact@mukisoft.tech" className="text-blue-700 font-semibold hover:underline">
                contact@mukisoft.tech
              </a>{' '}
              ঠিকানায় আবেদন করলে যাচাই সাপেক্ষে ৭–১০ কার্যদিবসের মধ্যে রিফান্ড/সমাধান করা হয়।
            </p>
          </section>

          {/* Section 5 */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৫. পাবলিক DSE/CSE ডেটা সূত্র, স্বয়ংক্রিয় রিপোর্ট ও স্বতন্ত্র অবস্থান
              </h2>
            </div>
            <p className="leading-relaxed">
              MukiSoft Stock AI হলো MukiSoft Technology-র একটি স্বতন্ত্র সফটওয়্যার টুল—এটি ঢাকা স্টক এক্সচেঞ্জ (DSE) বা চট্টগ্রাম স্টক এক্সচেঞ্জ (CSE)-এর অনুমোদিত, অধিভুক্ত বা অফিশিয়াল বাণিজ্যিক ডেটা ভেন্ডর নয়। এই প্ল্যাটফর্ম কেবল ব্যক্তিগত শিক্ষামূলক গবেষণা ও গাণিতিক বিশ্লেষণের উদ্দেশ্যে পাবলিক ডেটা সংক্ষেপে প্রদর্শন করে (কোনো বাণিজ্যিক ডেটা পুনঃবিতরণ সেবা নয়)। ডাউনলোডকৃত PNG/PDF রিসার্চ রিপোর্ট, ডকুমেন্ট OCR আউটপুট এবং R1/S1 টেকনিক্যাল লেভেলসমূহ ব্যবহারকারীর প্রদত্ত বা পাবলিকলি প্রাপ্ত ডেটার ওপর ভিত্তি করে স্বয়ংক্রিয়ভাবে তৈরি হয় এবং নেটওয়ার্ক/উৎসগত বিলম্ব বা ত্রুটির অধীন হতে পারে। যেকোনো বিনিয়োগ সিদ্ধান্তের পূর্বে অফিশিয়াল{' '}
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
              প্রকাশনা এবং প্রয়োজনে BSEC-নিবন্ধিত লাইসেন্সপ্রাপ্ত আর্থিক উপদেষ্টার মাধ্যমে তথ্য যাচাই করে নেওয়ার অনুরোধ করা হলো।
            </p>
          </section>

          {/* Section 6: Privacy & Cyber Security Act 2023 */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৬. প্রাইভেসি, ডেটা সুরক্ষা ও কুকি নীতিমালা (Cyber Security Act, 2023 &amp; Privacy)
              </h2>
            </div>
            <p className="leading-relaxed">
              বাংলাদেশ সংবিধানের ৪৩ অনুচ্ছেদে স্বীকৃত গোপনীয়তার অধিকার এবং সাইবার নিরাপত্তা আইন, ২০২৩-এর ডেটা সুরক্ষা নীতিমালা অনুসরণ করে আমরা ব্যবহারকারীর ব্যক্তিগত তথ্যের সর্বোচ্চ সুরক্ষা বজায় রাখি:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700">
              <li>
                <strong className="text-slate-900">মোবাইল নম্বর ও OTP:</strong> আপনার Robi &amp; Cirkle নম্বর কেবল অফিশিয়াল BDApps গেটওয়ের মাধ্যমে সাবস্ক্রিপশন যাচাই, সেশন রক্ষা এবং আনসাবস্ক্রাইব করার জন্য ব্যবহৃত হয়। সার্ভারে একক-সেশন সুরক্ষার জন্য নম্বরের SHA-256 হ্যাশ ব্যবহৃত হয়; সার্ভার লগ বা ডেটাবেসে কোনো প্লেইনটেক্সট মোবাইল নম্বর, IP বা OTP সংরক্ষণ করা হয় না এবং আপনার নম্বর কখনোই তৃতীয় পক্ষের কাছে বিক্রি বা বিজ্ঞাপনে শেয়ার করা হয় না।
              </li>
              <li>
                <strong className="text-slate-900">ফ্রি কোটা ও কুকি/লোকাল স্টোরেজ:</strong> প্রতি ২৪ ঘণ্টায় ২টি ফ্রি স্ক্যান কোটা ও লগইন সেশন ধরে রাখতে প্রয়োজনীয় ব্রাউজার কুকি (<code className="font-mono-num text-xs bg-slate-200/70 px-1 rounded">SameSite=Lax; Secure</code>, সর্বোচ্চ ৩৬৫ দিন বা আনসাবস্ক্রাইব না করা পর্যন্ত) ও লোকাল স্টোরেজ এবং সার্ভারে হ্যাশকৃত IP + ব্রাউজার ডিভাইস শনাক্তকারী (<code className="font-mono-num text-xs bg-slate-200/70 px-1 rounded">SHA-256</code>) ব্যবহার করা হয়।
              </li>
              <li>
                <strong className="text-slate-900">ডকুমেন্ট OCR ও ম্যানুয়াল ইনপুট:</strong> আপনার আপলোডকৃত স্ক্রিনশট/PDF কেবল তাৎক্ষণিক বাজার দর নিষ্কাশন ও বিশ্লেষণের জন্য ইন-মেমোরি (এবং ছবি/অসংগঠিত টেক্সট OCR-এর ক্ষেত্রে তাৎক্ষণিক তৃতীয়-পক্ষ AI ইনফারেন্স API-এর মাধ্যমে) প্রসেস করা হয় এবং আমাদের সার্ভারে স্থায়ীভাবে সংরক্ষণ করা হয় না। ব্যক্তিগত NID, ব্যাংক স্টেটমেন্ট বা BO/CDBL নথি আপলোড করা থেকে বিরত থাকুন।
              </li>
              <li>
                <strong className="text-slate-900">যোগাযোগ ফর্ম ও ওয়েব অ্যানালিটিক্স:</strong> যোগাযোগ ফর্মের তথ্য কেবল সহায়তা ও অভিযোগ নিষ্পত্তির জন্য ব্যবহৃত হয় এবং সার্ভার লগে প্লেইনটেক্সট নাম/ইমেইল সংরক্ষণ করা হয় না। সফটওয়্যারের পারফরম্যান্স ও মানোন্নয়নের জন্য বেনামী ট্র্যাফিক অ্যানালিটিক্স (Vercel Analytics ও Microsoft Clarity) ব্যবহৃত হয়; চাইলে ইউআরএল-এ <code className="font-mono-num text-xs bg-slate-200/70 px-1 rounded">?ignore_analytics=true</code> যুক্ত করে অ্যানালিটিক্স নিষ্ক্রিয় করা যাবে।
              </li>
            </ul>
          </section>

          {/* Section 7: Digital Commerce Guidelines 2021 Merchant Identity & Grievance */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৭. মার্চেন্ট পরিচয় ও অভিযোগ নিষ্পত্তি (Digital Commerce Guidelines, 2021)
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
              <div>
                <strong className="text-slate-900">প্রতিষ্ঠান (Merchant):</strong> MukiSoft Technology
              </div>
              <div>
                <strong className="text-slate-900">পরিচালক (Proprietor):</strong> মুকিতু ইসলাম নিশাত (Mukitu Islam Nishat)
              </div>
              <div>
                <strong className="text-slate-900">অবস্থান:</strong> রাজশাহী, বাংলাদেশ (Rajshahi, Bangladesh)
              </div>
              <div>
                <strong className="text-slate-900">সহায়তা ও অভিযোগ ইমেইল:</strong>{' '}
                <a href="mailto:contact@mukisoft.tech" className="text-blue-700 font-semibold hover:underline">
                  contact@mukisoft.tech
                </a>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 pt-1">
              বিলিং, সাবস্ক্রিপশন বা প্রাইভেসি সংক্রান্ত যেকোনো অভিযোগ ইমেইল বা{' '}
              <Link to="/contact" className="text-blue-700 font-semibold hover:underline">
                যোগাযোগ পেজের
              </Link>{' '}
              মাধ্যমে জানালে ৪৮ ঘণ্টার মধ্যে প্রাথমিক সাড়া এবং ৭–১০ কার্যদিবসের মধ্যে সমাধান প্রদান করা হয়।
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
