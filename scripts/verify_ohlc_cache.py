#!/usr/bin/env python3
"""
Verify the latest Daily (1D) and Weekly (1W, Sun–Thu) OHLC candles in
public/assets/ml_analysis_cache.json against TradingView / Prime TradeX expectations.

Usage:
    python3 scripts/verify_ohlc_cache.py
    python3 scripts/verify_ohlc_cache.py ADVENT KPPL DELTALIFE
"""

from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path

CACHE_PATH = Path(__file__).resolve().parent.parent / "public" / "assets" / "ml_analysis_cache.json"
DEFAULT_SYMBOLS = ("ADVENT", "KPPL", "DELTALIFE")


def _aggregate_weekly_sun_thu(daily_bars: list[dict]) -> list[dict]:
    buckets: dict[str, list[dict]] = {}
    for bar in daily_bars:
        d = dt.date.fromisoformat(str(bar["date"])[:10])
        # Python weekday(): Mon=0..Sun=6 -> days since Sunday = (weekday + 1) % 7
        days_since_sun = (d.weekday() + 1) % 7
        week_key = (d - dt.timedelta(days=days_since_sun)).isoformat()
        buckets.setdefault(week_key, []).append(bar)

    weekly: list[dict] = []
    for week_key in sorted(buckets.keys()):
        group = buckets[week_key]
        first, last = group[0], group[-1]
        o = float(first["open"])
        c = float(last["close"])
        h = max([float(x["high"]) for x in group] + [o, c])
        lo = min([float(x["low"]) for x in group] + [o, c])
        v = sum(max(0, int(x.get("volume") or 0)) for x in group)
        weekly.append({
            "date": first["date"],
            "week_start_sun": week_key,
            "days": len(group),
            "open": round(o, 2),
            "high": round(h, 2),
            "low": round(lo, 2),
            "close": round(c, 2),
            "volume": v,
        })
    return weekly


def main() -> int:
    if not CACHE_PATH.exists():
        print(f"Cache file not found: {CACHE_PATH}")
        return 1

    data = json.loads(CACHE_PATH.read_text(encoding="utf-8"))
    analyses = data.get("analyses") or {}
    print(f"Snapshot: {CACHE_PATH}")
    print(f"trading_date={data.get('trading_date')}  generated_at_bst={data.get('generated_at_bst')}")

    # Global check: how many DSE symbols have latest open == prev_close
    dse_keys = [k for k in analyses if k.startswith("DSE:")]
    poisoned = 0
    for k in dse_keys:
        hist = analyses[k].get("chart_history") or []
        if len(hist) >= 2 and abs(float(hist[-1]["open"]) - float(hist[-2]["close"])) <= 1e-6:
            poisoned += 1
    pct = (poisoned / len(dse_keys) * 100.0) if dse_keys else 0.0
    print(f"Latest bar open == prev_close across DSE symbols: {poisoned}/{len(dse_keys)} ({pct:.1f}%)")
    if pct > 50.0:
        print("WARNING: >50% of latest bars have open == prev_close (re-run post_market_ml_sync.yml to refresh real opens).")

    symbols = [s.strip().upper() for s in sys.argv[1:]] or list(DEFAULT_SYMBOLS)
    for sym in symbols:
        key = sym if ":" in sym else f"DSE:{sym}"
        entry = analyses.get(key)
        if not entry:
            print(f"\n=== {key}: NOT FOUND ===")
            continue
        hist = entry.get("chart_history") or []
        print(f"\n=== {key} (daily_bars={len(hist)}, current_price={entry.get('current_price')}) ===")
        print("  Latest 5 Daily (1D) candles:")
        tail_start = max(0, len(hist) - 5)
        for i in range(tail_start, len(hist)):
            b = hist[i]
            wd = dt.date.fromisoformat(b["date"][:10]).strftime("%a")
            prev_c = float(hist[i - 1]["close"]) if i > 0 else None
            color = "GREEN" if float(b["close"]) >= float(b["open"]) else "RED"
            flag = " [OPEN==PREV_CLOSE]" if (prev_c is not None and abs(float(b["open"]) - prev_c) <= 1e-6) else ""
            print(
                f"    {b['date']} ({wd})  O {b['open']:7.2f}  H {b['high']:7.2f}  "
                f"L {b['low']:7.2f}  C {b['close']:7.2f}  V {int(b.get('volume') or 0):>10}  {color}{flag}"
            )

        weekly = _aggregate_weekly_sun_thu(hist)
        print("  Latest 3 Weekly (1W, Sun–Thu) candles:")
        for w in weekly[-3:]:
            color = "GREEN" if w["close"] >= w["open"] else "RED"
            print(
                f"    {w['date']} ({w['days']}d)  O {w['open']:7.2f}  H {w['high']:7.2f}  "
                f"L {w['low']:7.2f}  C {w['close']:7.2f}  V {w['volume']:>10}  {color}"
            )

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
