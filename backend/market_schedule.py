"""
MukiSoft AI — Single Source of Truth for DSE & CSE Market Schedule (Asia/Dhaka, BST / UTC+6).
Pure stdlib module imported by backend/quant_engine.py, backend/main.py, and scripts/generate_daily_picks.py.
"""

from __future__ import annotations

import datetime as dt
import os
from typing import Any

try:
    from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
except ImportError:  # Python < 3.9 fallback
    ZoneInfo = None  # type: ignore[assignment,misc]
    ZoneInfoNotFoundError = Exception  # type: ignore[assignment,misc]

MARKET_TIMEZONE = os.getenv("MARKET_TIMEZONE", "Asia/Dhaka").strip() or "Asia/Dhaka"
MARKET_UTC_OFFSET_HOURS = 6
MARKET_UTC_OFFSET_ISO = "+06:00"

# Python datetime.weekday(): Mon=0, Tue=1, Wed=2, Thu=3, Fri=4, Sat=5, Sun=6
TRADING_WEEKDAYS_PY: frozenset[int] = frozenset({6, 0, 1, 2, 3})  # Sunday to Thursday

# Configurable BST (Asia/Dhaka) market schedule constants with env overrides
MARKET_OPEN_BST = os.getenv("MARKET_OPEN_BST", "10:00").strip() or "10:00"
REGULAR_CLOSE_BST = os.getenv("REGULAR_CLOSE_BST", "14:20").strip() or "14:20"
POST_CLOSE_BST = os.getenv("POST_CLOSE_BST", "14:30").strip() or "14:30"
POST_MARKET_READY_BST = os.getenv("POST_MARKET_READY_BST", "14:40").strip() or "14:40"

_BANGLA_TRANS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")


def to_bangla_digits(value: str | int) -> str:
    return str(value).translate(_BANGLA_TRANS)


def parse_bst_hhmm(hhmm: str, fallback: str) -> tuple[int, int]:
    for candidate in (hhmm, fallback):
        parts = candidate.strip().split(":", 1)
        if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
            h, m = int(parts[0]), int(parts[1])
            if 0 <= h <= 23 and 0 <= m <= 59:
                return h, m
    raise ValueError(f"Invalid BST HH:MM time: {hhmm!r}")


MARKET_OPEN_HOUR, MARKET_OPEN_MINUTE = parse_bst_hhmm(MARKET_OPEN_BST, "10:00")
REGULAR_CLOSE_HOUR, REGULAR_CLOSE_MINUTE = parse_bst_hhmm(REGULAR_CLOSE_BST, "14:20")
POST_CLOSE_HOUR, POST_CLOSE_MINUTE = parse_bst_hhmm(POST_CLOSE_BST, "14:30")
POST_MARKET_READY_HOUR, POST_MARKET_READY_MINUTE = parse_bst_hhmm(POST_MARKET_READY_BST, "14:40")

MARKET_OPEN_MINUTES = MARKET_OPEN_HOUR * 60 + MARKET_OPEN_MINUTE
REGULAR_CLOSE_MINUTES = REGULAR_CLOSE_HOUR * 60 + REGULAR_CLOSE_MINUTE
POST_CLOSE_MINUTES = POST_CLOSE_HOUR * 60 + POST_CLOSE_MINUTE
POST_MARKET_READY_MINUTES = POST_MARKET_READY_HOUR * 60 + POST_MARKET_READY_MINUTE

POST_MARKET_READY_STAMP = f"{POST_MARKET_READY_HOUR:02d}{POST_MARKET_READY_MINUTE:02d}"


def format_bst_12h_en(hour: int, minute: int) -> str:
    period = "PM" if hour >= 12 else "AM"
    h12 = hour % 12 or 12
    return f"{h12}:{minute:02d} {period}"


def format_bst_12h_bn(hour: int, minute: int) -> str:
    period = "PM" if hour >= 12 else "AM"
    h12 = hour % 12 or 12
    return f"{to_bangla_digits(h12)}:{to_bangla_digits(f'{minute:02d}')} {period}"


def format_bst_clock_bn(hour: int, minute: int) -> str:
    h12 = hour % 12 or 12
    return f"{to_bangla_digits(h12)}:{to_bangla_digits(f'{minute:02d}')}"


OPEN_LABEL_EN = format_bst_12h_en(MARKET_OPEN_HOUR, MARKET_OPEN_MINUTE)
REGULAR_CLOSE_LABEL_EN = format_bst_12h_en(REGULAR_CLOSE_HOUR, REGULAR_CLOSE_MINUTE)
POST_CLOSE_LABEL_EN = format_bst_12h_en(POST_CLOSE_HOUR, POST_CLOSE_MINUTE)
POST_MARKET_READY_LABEL_EN = format_bst_12h_en(POST_MARKET_READY_HOUR, POST_MARKET_READY_MINUTE)

OPEN_LABEL_BN = format_bst_12h_bn(MARKET_OPEN_HOUR, MARKET_OPEN_MINUTE)
REGULAR_CLOSE_LABEL_BN = format_bst_12h_bn(REGULAR_CLOSE_HOUR, REGULAR_CLOSE_MINUTE)
POST_CLOSE_LABEL_BN = format_bst_12h_bn(POST_CLOSE_HOUR, POST_CLOSE_MINUTE)
POST_MARKET_READY_LABEL_BN = format_bst_12h_bn(POST_MARKET_READY_HOUR, POST_MARKET_READY_MINUTE)
OPEN_CLOCK_BN = format_bst_clock_bn(MARKET_OPEN_HOUR, MARKET_OPEN_MINUTE)
REGULAR_CLOSE_CLOCK_BN = format_bst_clock_bn(REGULAR_CLOSE_HOUR, REGULAR_CLOSE_MINUTE)
POST_CLOSE_CLOCK_BN = format_bst_clock_bn(POST_CLOSE_HOUR, POST_CLOSE_MINUTE)

if ZoneInfo is not None:
    try:
        DHAKA_TZ: dt.tzinfo = ZoneInfo(MARKET_TIMEZONE)
    except ZoneInfoNotFoundError:
        DHAKA_TZ = dt.timezone(dt.timedelta(hours=MARKET_UTC_OFFSET_HOURS))
else:
    DHAKA_TZ = dt.timezone(dt.timedelta(hours=MARKET_UTC_OFFSET_HOURS))


def get_bst_now() -> dt.datetime:
    """Returns current timezone-aware datetime in Asia/Dhaka (UTC+6) regardless of server UTC."""
    return dt.datetime.now(DHAKA_TZ)


def get_locked_trading_date(now: dt.datetime | None = None) -> dt.date:
    """
    Returns the active locked trading date in Asia/Dhaka:
    - Sun–Thu >= POST_MARKET_READY_BST (14:40): locks today's official closing price
    - Mon–Thu < POST_MARKET_READY_BST: holds previous trading day's closing lock
    - Fri, Sat, and Sun < POST_MARKET_READY_BST: keeps Thursday closing data locked
    """
    if now is None:
        current = get_bst_now()
    elif now.tzinfo is not None:
        current = now.astimezone(DHAKA_TZ)
    else:
        current = now
    weekday = current.weekday()  # Mon=0 .. Thu=3, Fri=4, Sat=5, Sun=6
    minutes = current.hour * 60 + current.minute

    if weekday == 4:  # Friday -> Thursday
        return current.date() - dt.timedelta(days=1)
    if weekday == 5:  # Saturday -> Thursday
        return current.date() - dt.timedelta(days=2)
    if weekday == 6 and minutes < POST_MARKET_READY_MINUTES:  # Sunday before final lock -> Thursday
        return current.date() - dt.timedelta(days=3)
    if weekday in (0, 1, 2, 3) and minutes < POST_MARKET_READY_MINUTES:  # Mon–Thu before final lock -> prev day
        return current.date() - dt.timedelta(days=1)
    return current.date()


def get_market_cycle_key(now: dt.datetime | None = None) -> str:
    """Locks daily at POST_MARKET_READY_BST (14:40) and preserves Thursday's lock across Fri–Sat."""
    locked_date = get_locked_trading_date(now).isoformat()
    return f"cycle_{locked_date}_{POST_MARKET_READY_STAMP}_bst"


def get_bd_market_session(now: dt.datetime | None = None) -> dict[str, Any]:
    """Strict Asia/Dhaka (UTC+6) DSE/CSE session schedule derived from central constants."""
    if now is None:
        bd_now = get_bst_now()
    elif now.tzinfo is not None:
        bd_now = now.astimezone(DHAKA_TZ)
    else:
        bd_now = now
    weekday = bd_now.weekday()  # Mon=0 .. Fri=4, Sat=5, Sun=6
    minutes = bd_now.hour * 60 + bd_now.minute
    is_trading_day = weekday in TRADING_WEEKDAYS_PY
    is_regular_hours = is_trading_day and (MARKET_OPEN_MINUTES <= minutes < REGULAR_CLOSE_MINUTES)
    is_post_closing = is_trading_day and (REGULAR_CLOSE_MINUTES <= minutes < POST_CLOSE_MINUTES)
    is_live_hours = is_regular_hours or is_post_closing
    locked_date = get_locked_trading_date(bd_now).isoformat()
    bd_time_str = bd_now.strftime("%d %b %Y, %I:%M %p BST")

    if is_regular_hours:
        return {
            "is_live": True,
            "is_locked": False,
            "locked_date": locked_date,
            "mode": "LIVE",
            "session_phase": "REGULAR",
            "badge": (
                f"লাইভ মার্কেট সেশন চলছে ({OPEN_LABEL_BN} – {REGULAR_CLOSE_LABEL_BN} BST"
                f" · পোস্ট-ক্লোজিং {REGULAR_CLOSE_CLOCK_BN} – {POST_CLOSE_CLOCK_BN})"
            ),
            "headline": "লাইভ কোয়ান্টিটেটিভ স্ক্রিনার: টেকনিক্যাল মোমেন্টাম ফিল্টার",
            "subtext": "পাবলিক DSE/CSE ডেটা থেকে ১৭-ফিচার গাণিতিক মডেল ও ২০-ইন্ডিকেটর সূত্রে ফিল্টার করা শিক্ষামূলক ও নিজস্ব রিসার্চ স্ক্রিনার তালিকা",
            "bd_time": bd_time_str,
        }

    if is_post_closing:
        return {
            "is_live": True,
            "is_locked": False,
            "locked_date": locked_date,
            "mode": "LIVE",
            "session_phase": "POST_CLOSING",
            "badge": (
                f"পোস্ট-ক্লোজিং সেশন চলছে ({REGULAR_CLOSE_LABEL_BN} – {POST_CLOSE_LABEL_BN} BST"
                f" · মূল সেশন {OPEN_LABEL_BN} – {REGULAR_CLOSE_LABEL_BN})"
            ),
            "headline": "লাইভ কোয়ান্টিটেটিভ স্ক্রিনার: টেকনিক্যাল মোমেন্টাম ফিল্টার",
            "subtext": "পাবলিক পোস্ট-ক্লোজিং ডেটা, ১৭-ফিচার গাণিতিক মডেল ও ২০-ইন্ডিকেটর সূত্রে ফিল্টার করা শিক্ষামূলক টেকনিক্যাল স্ক্রিনার তালিকা",
            "bd_time": bd_time_str,
        }

    is_weekend = weekday in (4, 5) or (weekday == 3 and minutes >= POST_MARKET_READY_MINUTES)
    if is_weekend:
        return {
            "is_live": False,
            "is_locked": True,
            "locked_date": locked_date,
            "mode": "WEEKEND",
            "session_phase": "WEEKEND",
            "badge": (
                f"সাপ্তাহিক মার্কেট বন্ধ • বৃহস্পতিবার {POST_MARKET_READY_LABEL_BN} ক্লোজিং ডেটা লকড"
                f" (রবিবার {OPEN_LABEL_BN} BST)"
            ),
            "headline": "সাপ্তাহিক কোয়ান্টিটেটিভ স্ক্রিনার: টেকনিক্যাল ফিল্টার ডেটা",
            "subtext": "বৃহস্পতিবারের পাবলিক ক্লোজিং ডেটা ও ২০-ইন্ডিকেটর গাণিতিক বিশ্লেষণে ফিল্টার করা শিক্ষামূলক ও রিসার্চ টেকনিক্যাল তালিকা",
            "bd_time": bd_time_str,
        }

    if is_trading_day and minutes < MARKET_OPEN_MINUTES:
        return {
            "is_live": False,
            "is_locked": True,
            "locked_date": locked_date,
            "mode": "PRE_MARKET",
            "session_phase": "PRE_MARKET",
            "badge": (
                f"প্রি-মার্কেট প্রস্তুতি · আজ সকাল {OPEN_CLOCK_BN}টায় লেনদেন শুরু"
                f" ({OPEN_LABEL_BN} – {REGULAR_CLOSE_LABEL_BN} BST)"
            ),
            "headline": "প্রি-মার্কেট কোয়ান্টিটেটিভ স্ক্রিনার: ক্লোজিং টেকনিক্যাল ফিল্টার",
            "subtext": f"সর্বশেষ {POST_MARKET_READY_LABEL_BN} BST পাবলিক ক্লোজিং ডেটা ও ২০-ইন্ডিকেটর ভিত্তিক টেকনিক্যাল রিসার্চ তালিকা",
            "bd_time": bd_time_str,
        }

    if is_trading_day and POST_CLOSE_MINUTES <= minutes < POST_MARKET_READY_MINUTES:
        return {
            "is_live": False,
            "is_locked": True,
            "locked_date": locked_date,
            "mode": "DAILY_LOCK",
            "session_phase": "POST_MARKET_BUFFER",
            "badge": (
                f"মার্কেট বন্ধ ({POST_CLOSE_LABEL_BN}) · চূড়ান্ত ক্লোজিং ডেটা"
                f" {POST_MARKET_READY_LABEL_BN} BST-এ লক হবে"
            ),
            "headline": "ডেইলি কোয়ান্টিটেটিভ স্ক্রিনার: টেকনিক্যাল ফিল্টার ডেটা",
            "subtext": (
                f"পোস্ট-ক্লোজিং ({REGULAR_CLOSE_LABEL_BN} – {POST_CLOSE_LABEL_BN}) পরবর্তী"
                " সর্বশেষ পাবলিক ক্লোজিং ডেটা ও ২০-ইন্ডিকেটর ভিত্তিক টেকনিক্যাল রিসার্চ তালিকা"
            ),
            "bd_time": bd_time_str,
        }

    return {
        "is_live": False,
        "is_locked": True,
        "locked_date": locked_date,
        "mode": "DAILY_LOCK",
        "session_phase": "DAILY_LOCK",
        "badge": (
            f"মার্কেট বন্ধ - সর্বশেষ {POST_MARKET_READY_LABEL_BN} ক্লোজিং ডেটা লকড"
            f" • পরবর্তী সেশন সকাল {OPEN_CLOCK_BN}টা BST"
        ),
        "headline": "ডেইলি কোয়ান্টিটেটিভ স্ক্রিনার: টেকনিক্যাল ফিল্টার ডেটা",
        "subtext": "আজকের পাবলিক ক্লোজিং ডেটা ও ২০-ইন্ডিকেটর কনসেনসাস ভিত্তিক টেকনিক্যাল রিসার্চ তালিকা",
        "bd_time": bd_time_str,
    }
