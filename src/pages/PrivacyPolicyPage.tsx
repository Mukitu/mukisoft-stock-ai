import {
  Building2,
  Database,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';

export function PrivacyPolicyPage() {
  return (
    <main className="max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 flex-1">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 md:p-10 space-y-6 shadow-xs">
        <header className="border-b border-slate-200 pb-6 space-y-2.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200/80 px-3 py-1 rounded-md">
            <span>Privacy Policy • প্রাইভেসি নীতিমালা • Last Updated 2026</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Privacy Policy / প্রাইভেসি নীতিমালা — MukiSoft Stock AI
          </h1>
          <p className="text-sm font-medium text-slate-600">
            How MukiSoft Technology collects, uses, protects, and deletes user data on{' '}
            <strong className="text-slate-900">stock.mukisoft.tech</strong>.
          </p>
        </header>

        <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
          {/* Core Guarantee Banner */}
          <section
            aria-label="No BO Access and No Data Selling Guarantee"
            className="p-5 sm:p-6 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2 text-slate-800"
          >
            <div className="flex items-start gap-2.5">
              <KeyRound className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h2 className="text-base font-bold text-emerald-950">
                  আমাদের মূল প্রতিশ্রুতি: Zero BO/CDBL Access &amp; Never Sell User Data
                </h2>
                <p className="leading-relaxed">
                  <strong>MukiSoft Stock AI</strong> এবং <strong>MukiSoft Technology</strong>{' '}
                  কখনোই কোনো ব্যবহারকারীর <strong>BO (Beneficiary Owner) অ্যাকাউন্ট</strong>,{' '}
                  <strong>CDBL ক্রেডেনশিয়াল</strong>, ব্রোকারেজ ট্রেডিং পাসওয়ার্ড বা বিনিয়োগ তহবিল
                  (brokerage funds/securities) অ্যাক্সেস করে না, চায় না বা সংরক্ষণ করে না। একইভাবে,
                  আমরা কখনোই ব্যবহারকারীর ব্যক্তিগত তথ্য কোনো তৃতীয় পক্ষ বা বিজ্ঞাপনদাতার কাছে{' '}
                  <strong>বিক্রি (sell) বা ভাড়া (rent) করি না</strong>।
                </p>
              </div>
            </div>
          </section>

          {/* Section 1: Data We Collect */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                <Database className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ১. আমরা যে তথ্য সংগ্রহ করি (Information We Collect)
              </h2>
            </div>
            <p>
              MukiSoft Stock AI ব্যবহার করার সময় কেবল সেবা প্রদানের জন্য প্রয়োজনীয় ন্যূনতম তথ্য সংগ্রহ
              করা হয়:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700">
              <li>
                <strong className="text-slate-900">Google OAuth সাইন-ইন (Supabase Auth):</strong>{' '}
                আপনি &ldquo;Continue with Google&rdquo; ব্যবহার করলে গুগল থেকে কেবল আপনার নাম, ইমেইল
                ঠিকানা এবং বেসিক প্রোফাইল তথ্য (যেমন প্রোফাইল ছবি/আইডি, প্রযোজ্য ক্ষেত্রে) গ্রহণ করা হয়।
                আমরা আপনার Google Drive, Gmail বা অন্য কোনো ব্যক্তিগত গুগল ডেটায় অ্যাক্সেস চাই না।
              </li>
              <li>
                <strong className="text-slate-900">ম্যানুয়াল ইমেইল ও পাসওয়ার্ড নিবন্ধন:</strong>{' '}
                ইমেইলের মাধ্যমে অ্যাকাউন্ট খুললে আপনার পূর্ণ নাম, ইমেইল ঠিকানা এবং এনক্রিপ্টেড/হ্যাশড
                পাসওয়ার্ড Supabase Auth-এর মাধ্যমে নিরাপদভাবে সংরক্ষিত হয়।
              </li>
              <li>
                <strong className="text-slate-900">সাবস্ক্রিপশন ও অ্যাপ ব্যবহারের তথ্য:</strong>{' '}
                ফ্রি ট্রায়াল ও সাবস্ক্রিপশনের মেয়াদ, পেমেন্ট ভেরিফিকেশন তথ্য (প্রযোজ্য ক্ষেত্রে
                ট্রানজেকশন আইডি ও প্রেরক নম্বর), আপনার ব্যক্তিগত ওয়াচলিস্ট (watchlist) এবং সংরক্ষিত
                স্টক বিশ্লেষণ।
              </li>
              <li>
                <strong className="text-slate-900">সেশন, কোটা ও অ্যানালিটিক্স ডেটা:</strong>{' '}
                লগইন সেশন এবং ২৪ ঘণ্টায় ২টি ফ্রি স্ক্যান কোটা পরিচালনার জন্য ব্রাউজার স্টোরেজ ও সার্ভারে
                হ্যাশকৃত IP + ডিভাইস শনাক্তকারী (
                <code className="font-mono-num text-xs bg-slate-200/70 px-1 rounded">SHA-256</code>
                ) ব্যবহৃত হয়। সাইটের মানোন্নয়নে বেনামী ট্র্যাফিক অ্যানালিটিক্স (Vercel Analytics ও
                Microsoft Clarity) ব্যবহৃত হয়; চাইলে ইউআরএল-এ{' '}
                <code className="font-mono-num text-xs bg-slate-200/70 px-1 rounded">
                  ?ignore_analytics=true
                </code>{' '}
                যুক্ত করে এটি নিষ্ক্রিয় করা যায়।
              </li>
              <li>
                <strong className="text-slate-900">ডকুমেন্ট OCR ও ম্যানুয়াল ইনপুট:</strong>{' '}
                বিশ্লেষণের জন্য আপলোডকৃত স্ক্রিনশট/PDF কেবল তাৎক্ষণিক বাজার দর নিষ্কাশনের উদ্দেশ্যে
                ইন-মেমোরি (এবং প্রয়োজন অনুযায়ী তাৎক্ষণিক AI ইনফারেন্স API-এর মাধ্যমে) প্রসেস করা হয়;
                সেগুলো আমাদের সার্ভারে স্থায়ীভাবে সংরক্ষণ করা হয় না। অনুগ্রহ করে NID, ব্যাংক স্টেটমেন্ট
                বা BO/CDBL নথি আপলোড করবেন না।
              </li>
            </ul>
          </section>

          {/* Section 2: How We Use Data */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ২. আমরা যেভাবে তথ্য ব্যবহার করি (How We Use Your Data)
              </h2>
            </div>
            <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700">
              <li>
                <strong className="text-slate-900">Authentication &amp; Account Security:</strong>{' '}
                অ্যাকাউন্ট লগইন, ইমেইল ভেরিফিকেশন এবং পাসওয়ার্ড রিসেট সম্পন্ন করতে।
              </li>
              <li>
                <strong className="text-slate-900">Subscription Tracking:</strong> ফ্রি ট্রায়াল,
                সক্রিয় সাবস্ক্রিপশন মেয়াদ এবং পেমেন্ট যাচাইকরণ পরিচালনা করতে।
              </li>
              <li>
                <strong className="text-slate-900">Watchlist &amp; Saved Analysis:</strong>{' '}
                ব্যবহারকারীর ব্যক্তিগত ওয়াচলিস্ট, সংরক্ষিত কোয়ান্টিটেটিভ বিশ্লেষণ এবং ড্যাশবোর্ড
                পছন্দসমূহ সিঙ্ক রাখতে।
              </li>
              <li>
                <strong className="text-slate-900">Customer Support &amp; Reliability:</strong>{' '}
                টেকনিক্যাল সহায়তা, বিলিং অভিযোগ নিষ্পত্তি, নিরাপত্তা পর্যবেক্ষণ এবং সফটওয়্যারের
                পারফরম্যান্স উন্নত করতে। যোগাযোগ ফর্মের তথ্য কেবল সহায়তার কাজে ব্যবহৃত হয় এবং সার্ভার
                লগে প্লেইনটেক্সট নাম বা ইমেইল সংরক্ষণ করা হয় না।
              </li>
            </ul>
          </section>

          {/* Section 3: Data Security & Sharing */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৩. ডেটা সুরক্ষা ও তৃতীয়-পক্ষ অবকাঠামো (Data Security &amp; Third-Party Services)
              </h2>
            </div>
            <p className="leading-relaxed">
              বাংলাদেশ সংবিধানের ৪৩ অনুচ্ছেদে স্বীকৃত গোপনীয়তার অধিকার এবং সাইবার নিরাপত্তা আইন,
              ২০২৩-এর ডেটা সুরক্ষা নীতিমালা অনুসরণ করে আমরা এনক্রিপ্টেড ট্রান্সমিশন (HTTPS) এবং
              Supabase-এর নিরাপদ অথেনটিকেশন ও ডাটাবেজ অ্যাক্সেস কন্ট্রোল ব্যবহার করি। আমরা কখনোই আপনার
              তথ্য বিক্রি করি না। কেবল প্ল্যাটফর্ম পরিচালনার প্রয়োজনে বিশ্বস্ত অবকাঠামো সেবা (যেমন
              Supabase Auth/Database, Google OAuth যখন আপনি তা নির্বাচন করেন, এবং বেনামী ওয়েব
              অ্যানালিটিক্স) ব্যবহৃত হয়, এবং আইনি বাধ্যবাধকতা ছাড়া অন্য কারও সাথে ব্যক্তিগত তথ্য শেয়ার
              করা হয় না।
            </p>
          </section>

          {/* Section 4: Data Deletion & User Rights */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৪. ডেটা মুছে ফেলা ও ব্যবহারকারীর অধিকার (Data Deletion &amp; Control)
              </h2>
            </div>
            <p className="leading-relaxed">
              আপনি যেকোনো সময় আপনার অ্যাকাউন্ট তথ্য সংশোধন বা সম্পূর্ণ অ্যাকাউন্ট ও সংশ্লিষ্ট
              ব্যক্তিগত ডেটা (প্রোফাইল, ওয়াচলিস্ট ও সংরক্ষিত বিশ্লেষণ) স্থায়ীভাবে মুছে ফেলার অনুরোধ
              করতে পারবেন। ডেটা মুছে ফেলার জন্য আপনার নিবন্ধিত ইমেইল থেকে{' '}
              <a
                href="mailto:contact@mukisoft.tech"
                className="text-blue-700 font-semibold hover:underline"
              >
                contact@mukisoft.tech
              </a>{' '}
              ঠিকানায় ইমেইল করুন। যাচাই সাপেক্ষে আমরা ৪৮ ঘণ্টার মধ্যে প্রাথমিক সাড়া এবং ৭–১০
              কার্যদিবসের মধ্যে আপনার অনুরোধ নিষ্পত্তি করব।
            </p>
          </section>

          {/* Section 5: Contact */}
          <section className="p-5 sm:p-6 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-slate-900">
                ৫. যোগাযোগ ও ডেটা প্রাইভেসি সাপোর্ট (Contact Information)
              </h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
              <div>
                <strong className="text-slate-900">প্রতিষ্ঠান (Operator):</strong> MukiSoft Technology
              </div>
              <div>
                <strong className="text-slate-900">ঠিকানা (Location):</strong> Rajshahi, Bangladesh
              </div>
              <div className="sm:col-span-2 flex items-center gap-1.5">
                <Mail className="w-4 h-4 text-blue-700 shrink-0" />
                <strong className="text-slate-900">Support &amp; Data Deletion Email:</strong>{' '}
                <a
                  href="mailto:contact@mukisoft.tech"
                  className="text-blue-700 font-semibold hover:underline"
                >
                  contact@mukisoft.tech
                </a>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-slate-600 pt-1">
              আরও বিস্তারিত আইনি ও বিনিয়োগ ঝুঁকি সংক্রান্ত তথ্যের জন্য আমাদের{' '}
              <Link to="/terms" className="text-blue-700 font-semibold hover:underline">
                Terms of Service
              </Link>{' '}
              এবং{' '}
              <Link to="/risk-disclosure" className="text-blue-700 font-semibold hover:underline">
                Risk Disclosure &amp; Compliance Policy
              </Link>{' '}
              পড়ুন।
            </p>
          </section>
        </div>

        <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-slate-500">
            MukiSoft Technology · Privacy Policy · stock.mukisoft.tech
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/terms"
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold transition-colors"
            >
              Terms of Service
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
