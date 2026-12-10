import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';

interface SelfRiskDisclaimerBannerProps {
  className?: string;
}

export const SELF_RISK_DISCLAIMER_TEXT_BN =
  '⚠️ শিক্ষামূলক ও নিজস্ব ঝুঁকি সতর্কতা (Research & Self-Risk Disclaimer): MukiSoft Stock AI একটি শিক্ষামূলক ও কোয়ান্টিটেটিভ রিসার্চ/টেকনিক্যাল ইন্ডিকেটর অ্যানালিটিক্স সফটওয়্যার (MukiSoft Technology কোনো BSEC-নিবন্ধিত বিনিয়োগ উপদেষ্টা, মার্চেন্ট ব্যাংকার বা স্টক ব্রোকার নয়)। আমরা কখনোই ব্যবহারকারীর BO অ্যাকাউন্ট, CDBL বা ব্রোকারেজ পাসওয়ার্ড চাই না এবং কোনো তহবিল বা সিকিউরিটিজ ধারণ করি না। এখানে প্রদর্শিত সকল ইন্ডিকেটর, ML মডেল স্কোর এবং R1/S1 লেভেল পাবলিক DSE/CSE মার্কেট ডেটা থেকে স্বয়ংক্রিয় গাণিতিক সূত্রে হিসাব করা—এগুলো বিনিয়োগ পরামর্শ বা মুনাফার গ্যারান্টি নয়। আপনার বিনিয়োগ সিদ্ধান্ত ও আর্থিক ঝুঁকি সম্পূর্ণভাবে আপনার নিজস্ব।';

export function SelfRiskDisclaimerBanner({ className = '' }: SelfRiskDisclaimerBannerProps) {
  return (
    <div
      role="note"
      aria-label="বিনিয়োগ ঝুঁকি সতর্কতা"
      className={`w-full min-w-0 rounded-xl border border-amber-300/90 bg-amber-50/90 px-4 py-3.5 text-xs sm:text-[13px] export-text-13 text-amber-950 leading-relaxed flex items-start gap-2.5 ${className}`}
    >
      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
      <div className="min-w-0 space-y-1">
        <p className="font-medium break-words">
          <strong className="font-bold">⚠️ শিক্ষামূলক ও নিজস্ব ঝুঁকি সতর্কতা (Research Only):</strong>{' '}
          MukiSoft Stock AI একটি শিক্ষামূলক ও কোয়ান্টিটেটিভ রিসার্চ/টেকনিক্যাল ইন্ডিকেটর অ্যানালিটিক্স সফটওয়্যার—এটি কোনো BSEC-নিবন্ধিত বিনিয়োগ উপদেষ্টা, মার্চেন্ট ব্যাংকার বা স্টক ব্রোকার নয় এবং কখনোই আপনার BO অ্যাকাউন্ট, CDBL ক্রেডেনশিয়াল বা তহবিল অ্যাক্সেস করে না। এখানে প্রদর্শিত সকল ইন্ডিকেটর, ML মডেল স্কোর ও R1/S1 লেভেল পাবলিক DSE/CSE ডেটা থেকে স্বয়ংক্রিয় গাণিতিক আউটপুট—বিনিয়োগ পরামর্শ বা শেয়ার কেনার টিপস নয়; চূড়ান্ত সিদ্ধান্ত ও ঝুঁকি সম্পূর্ণভাবে আপনার নিজের।{' '}
          <Link
            to="/risk-disclosure"
            target="_blank"
            rel="noopener noreferrer"
            className="export-hide text-blue-800 hover:text-blue-900 underline underline-offset-2 font-semibold whitespace-nowrap"
          >
            শর্তাবলি ও ঝুঁকি নীতিমালা পড়ুন →
          </Link>
        </p>
      </div>
    </div>
  );
}
