import { Link } from 'react-router-dom';
import { WHATSAPP_COMMUNITY_URL, WhatsAppIcon } from '../common/WhatsAppCommunity';

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white py-8 text-xs text-slate-500">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <img
            src="/assets/logo.svg"
            alt="MukiSoft AI"
            referrerPolicy="no-referrer"
            className="h-7 w-auto"
          />
          <span>
            © 2026 <strong className="text-slate-900 font-semibold">MukiSoft Technology</strong> · Rajshahi, Bangladesh ·{' '}
            <a href="mailto:contact@mukisoft.tech" className="hover:text-blue-700 underline-offset-2 hover:underline">
              contact@mukisoft.tech
            </a>
          </span>
        </div>

        <div className="flex flex-col md:items-end gap-1.5 text-center md:text-right">
          <div className="flex flex-wrap items-center justify-center md:justify-end gap-x-4 gap-y-1 font-medium text-slate-600">
            <Link to="/analyzer" className="hover:text-blue-700 transition-colors">
              AI অ্যানালাইজার
            </Link>
            <Link to="/market" className="hover:text-blue-700 transition-colors">
              মার্কেট চার্ট
            </Link>
            <Link to="/about" className="hover:text-blue-700 transition-colors">
              আমাদের সম্পর্কে
            </Link>
            <Link to="/contact" className="hover:text-blue-700 transition-colors">
              যোগাযোগ
            </Link>
            <Link to="/privacy" className="hover:text-blue-700 transition-colors">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-blue-700 transition-colors">
              Terms of Service
            </Link>
            <Link to="/risk-disclosure" className="text-blue-700 hover:underline font-semibold">
              শর্তাবলি, BO নীতিমালা, প্রাইভেসি ও রিফান্ড
            </Link>
            <a
              href={WHATSAPP_COMMUNITY_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-export-ignore="true"
              className="inline-flex items-center gap-1.5 text-emerald-700 hover:text-emerald-800 hover:underline font-semibold"
            >
              <WhatsAppIcon className="w-3.5 h-3.5" />
              <span>Official WhatsApp Community</span>
            </a>
          </div>
          <p className="text-[11px] text-slate-400">
            সতর্কীকরণ (Educational &amp; Research Tool Only): MukiSoft Technology কোনো BSEC-নিবন্ধিত বিনিয়োগ উপদেষ্টা, মার্চেন্ট ব্যাংকার বা স্টক ব্রোকার নয় এবং DSE/CSE-এর সাথে অধিভুক্ত নয়। আমরা কখনোই কোনো ব্যবহারকারীর BO অ্যাকাউন্ট, CDBL ক্রেডেনশিয়াল বা আমানত অ্যাক্সেস করি না; MukiSoft Stock AI কেবল শিক্ষামূলক কোয়ান্টিটেটিভ রিসার্চ ও টেকনিক্যাল অ্যানালিটিক্স সফটওয়্যার—কোনো বিনিয়োগ পরামর্শ নয়।
          </p>
        </div>
      </div>
    </footer>
  );
}
