"""
MukiSoft AI — Post-Market Automated ML Execution & Edge Snapshot Generator.
Imports backend/quant_engine.py (17-feature xgb.Booster + 20-indicator consensus engine)
as the single source of truth.

Outputs written atomically to public/assets/ for 0ms Vercel CDN edge hydration:
  1. public/assets/market_snapshot.json  — real closing DSEX/DS30 indices, market status,
                                           and Top 9 genuine Strong Bullish Setups
  2. public/assets/ml_analysis_cache.json — pre-computed full ML analysis payloads
                                            (indicators, 20 votes, targets/stop-loss,
                                            chart history, Bangla summary) for active DSE & CSE stocks
  3. public/assets/daily_picks.json      — backwards-compatible Top 9 picks snapshot
"""

from __future__ import annotations

import concurrent.futures
import datetime as dt
import hashlib
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlparse

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR / "backend"))

# Must be set before importing bdshare so bdshare.util.vars.DSE_SOURCE picks it up at import time
os.environ.setdefault("BDSHARE_SOURCE", "new")

from market_schedule import (  # noqa: E402
    get_bd_market_session,
    get_bst_now,
    get_locked_trading_date,
)

HAS_LOCAL_ML_STACK = True
try:
    import pandas as pd
    from bdshare import get_basic_historical_data, get_current_trade_data, get_market_info
    from bs4 import BeautifulSoup
    from quant_engine import (  # noqa: E402
        MIN_STRONG_BUY_PRICE,
        MIN_STRONG_BUY_VOTES,
        TOP_PICKS_LIMIT,
        analyze_ohlcv_dataframe,
        build_manual_ohlcv_frame,
        build_top_pick_entry,
        compute_real_buy_score,
        is_genuine_strong_bullish,
        rank_active_market_candidates,
        select_genuine_top_picks,
    )
except ImportError:
    HAS_LOCAL_ML_STACK = False
    pd = None  # type: ignore[assignment]
    BeautifulSoup = None  # type: ignore[assignment]

ASSETS_DIR = ROOT_DIR / "public" / "assets"
DAILY_PICKS_PATH = ASSETS_DIR / "daily_picks.json"
MARKET_SNAPSHOT_PATH = ASSETS_DIR / "market_snapshot.json"
ML_ANALYSIS_CACHE_PATH = ASSETS_DIR / "ml_analysis_cache.json"

RENDER_API_BASE = os.getenv("RENDER_API_BASE", "https://mukisoft-stock-ai.onrender.com").strip().rstrip("/")
ALLOWED_EXCHANGE_HOSTS = {
    "www.dsebd.org",
    "dsebd.org",
    "dse.com.bd",
    "www.dse.com.bd",
    "www.cse.com.bd",
    "cse.com.bd",
    "mukisoft-stock-ai.onrender.com",
}
SYMBOL_REGEX = re.compile(r"^[A-Z0-9&().-]{1,20}$")

HTTP_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7",
    "Accept-Language": "en-US,en;q=0.9,bn;q=0.8",
    "Referer": "https://www.dsebd.org/",
}

# Core liquid DSE/CSE catalog symbols always included in the post-market ML cache
CORE_CACHE_SYMBOLS: list[str] = [
    # Telecommunication
    "GP", "ROBI", "BSCPLC",
    # Pharmaceuticals & Chemicals
    "ACMEPL", "SQURPHARMA", "RENATA", "BXPHARMA", "ACI", "ACIFORMULA", "BEACONPHAR",
    "ORIONPHARM", "ORIONINFU", "IBNSINA", "MARICO", "RECKITTBEN", "KOHINOOR",
    "NAVANAPHAR", "PHARMAID", "JHRML", "WATACHEM",
    # Bank
    "BRACBANK", "CITYBANK", "DUTCHBANGL", "EBL", "PUBALIBANK", "PRIMEBANK",
    "MTB", "UCB", "BANKASIA", "DHAKABANK", "IFIC", "JAMUNABANK",
    "NCCBANK", "TRUSTBANK", "UTTARABANK", "ISLAMIBANK",
    # Engineering
    "WALTONHIL", "BSRMSTEEL", "BSRMLTD", "GPHISPAT", "SINGERBD", "RUNNERAUTO",
    "BBSCABLES", "BDLAMPS", "IFADAUTOS", "KDSALTD", "MIRAKHTER", "NAHEEACP",
    "NPOLYMER", "RENWICKJA", "SSSTEEL",
    # Fuel & Power
    "UPGDCL", "SUMITPOWER", "MJLBD", "JAMUNAOIL", "MPETROLEUM", "PADMAOIL",
    "LINDEBD", "POWERGRID", "DOREENPWR", "INTRACO", "DESCO", "TITASGAS",
    # Food & Allied
    "BATBC", "OLYMPIC", "UNILEVERCL", "AMCL(PRAN)", "APEXFOODS",
    "FINEFOODS", "FUWANGFOOD", "LOVELLO", "RDFOOD", "GHAIL",
    # IT Sector
    "AAMRANET", "AAMRATECH", "AGNISYSL", "BDCOM", "DAFODILCOM",
    "EGEN", "GENEXIL", "ITC",
    # Financial Institutions (NBFI)
    "LANKABAFIN", "IDLC", "DBH", "IPDC", "ICB",
    # Textile & Garments
    "SQUARETEXT", "ENVOYTEX", "MALEKSPIN", "MATINSPINN", "ARGONDENIM",
    "ACFL", "ESQUIRENIT", "HRTEX", "SAIHAMTEX", "SONARGAON",
    # Cement & Ceramics
    "LHB", "HEIDELBCEM", "CONFIDCEM", "CROWNCEMNT", "PREMIERCEM",
    "RAKCERAMIC", "MONNOCERA", "FUWANGCER",
    # Insurance
    "DELTALIFE", "GREENDELT", "RELIANCINS", "PRAGATIINS", "PRAGATILIF",
    "PIONEERINS", "EASTLAND", "NITOLINS", "SONALILIFE",
]


def _is_allowlisted_url(url: str) -> bool:
    parsed = urlparse(url)
    return parsed.scheme == "https" and (parsed.hostname or "").lower() in ALLOWED_EXCHANGE_HOSTS


def _run_with_retries(
    fn: Any,
    *,
    label: str,
    max_attempts: int = 3,
    backoff_base: float = 1.0,
    is_valid: Any | None = None,
) -> Any:
    """Executes a network fetch callable with bounded exponential backoff retries."""
    last_exc: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            result = fn()
            if is_valid is None or is_valid(result):
                return result
            last_exc = RuntimeError("empty or invalid response")
        except Exception as exc:
            last_exc = exc
        if attempt < max_attempts:
            delay = backoff_base * (2 ** (attempt - 1))
            print(f"[retry] {label} attempt {attempt}/{max_attempts} failed ({last_exc}); retrying in {delay:.1f}s...")
            time.sleep(delay)
    if last_exc is not None:
        print(f"[retry] {label} failed after {max_attempts} attempts: {last_exc}")
    return None


def _http_get_text(
    url: str,
    timeout: float = 12.0,
    *,
    max_attempts: int = 3,
    backoff_base: float = 1.0,
) -> str | None:
    if not _is_allowlisted_url(url):
        return None
    req_headers = dict(HTTP_HEADERS)
    if "cse.com.bd" in url:
        req_headers["Referer"] = "https://www.cse.com.bd/"

    last_exc: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            req = urllib.request.Request(url, headers=req_headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if resp.status == 200:
                    body = resp.read().decode("utf-8", "ignore")
                    if body.strip():
                        return body
                last_exc = RuntimeError(f"HTTP {resp.status} or empty body")
        except urllib.error.HTTPError as exc:
            if exc.code in {404, 410}:
                return None
            last_exc = exc
        except Exception as exc:
            last_exc = exc

        # Fallback to IPv4 system curl (uses OS trust store with full TLS verification)
        try:
            out = subprocess.check_output(
                [
                    "curl",
                    "-4",
                    "-fsSL",
                    "--connect-timeout",
                    "8",
                    "--max-time",
                    str(max(12, int(timeout))),
                    "-A",
                    req_headers["User-Agent"],
                    "-e",
                    req_headers["Referer"],
                    url,
                ],
                stderr=subprocess.DEVNULL,
            )
            text = out.decode("utf-8", "ignore")
            if text.strip():
                return text
        except Exception as curl_exc:
            last_exc = curl_exc

        if attempt < max_attempts:
            delay = backoff_base * (2 ** (attempt - 1))
            print(f"[fetch] {url} attempt {attempt}/{max_attempts} failed ({last_exc}); retrying in {delay:.1f}s...")
            time.sleep(delay)

    print(f"[fetch] {url} failed after {max_attempts} attempts: {last_exc}")
    return None


def _parse_float(raw: Any, default: float = 0.0) -> float:
    if raw is None:
        return default
    cleaned = re.sub(r"[^0-9.\-]", "", str(raw).replace(",", "").strip())
    if not cleaned or cleaned in {"-", ".", "-."}:
        return default
    try:
        val = float(cleaned)
        return val if val == val and abs(val) != float("inf") else default
    except ValueError:
        return default


def _atomic_write_json(target_path: Path, payload: dict[str, Any], *, compact: bool = False) -> None:
    target_path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(dir=str(target_path.parent), suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as tmp_file:
            if compact:
                json.dump(payload, tmp_file, ensure_ascii=False, separators=(",", ":"))
            else:
                json.dump(payload, tmp_file, ensure_ascii=False, indent=2)
        os.replace(tmp_path, target_path)
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def build_bangla_quantitative_summary(result: dict[str, Any]) -> str:
    """Deterministic, objective Bangla technical summary matching backend/main.py."""
    symbol = result["symbol"]
    exchange = result["exchange"]
    price = float(result["current_price"])
    change_pct = float(result.get("change_pct", 0.0))
    rsi = float(result["rsi"])
    confidence = float(result["confidence"])
    target = float(result["target_price"])
    stop_loss = float(result["stop_loss"])
    bull_votes = int(result["bull_votes"])
    bear_votes = int(result.get("bear_votes", 20 - bull_votes))
    indicators = result.get("indicators") or {}
    sma20 = float(indicators.get("sma20", price))
    ema20 = float(indicators.get("ema20", price))
    macd_hist = float(indicators.get("macd_hist", 0.0))
    vol_ratio = float(result.get("vol_ratio", 1.0))

    trend_note = (
        f"দর বর্তমানে ২০-দিনের গড় SMA(৳{sma20:.2f}) ও EMA(৳{ema20:.2f})-এর উপরে অবস্থান করছে"
        if price >= sma20 and price >= ema20
        else f"দর বর্তমানে ২০-দিনের গড় SMA(৳{sma20:.2f}) ও EMA(৳{ema20:.2f})-এর কাছাকাছি বা নিচে অবস্থান করছে"
    )
    momentum_note = (
        "MACD হিস্টোগ্রাম পজিটিভ মোমেন্টাম সমর্থন করছে"
        if macd_hist >= 0
        else "MACD হিস্টোগ্রাম কিছুটা দুর্বল বা কনসলিডেশন চাপ নির্দেশ করছে"
    )
    return (
        f"বর্তমানে {symbol} ({exchange}) শেয়ারটির সর্বশেষ ক্লোজিং দর ৳{price:.2f} ({change_pct:+.2f}%) এবং ২০টি টেকনিক্যাল সূচকের মধ্যে "
        f"{bull_votes}টি ইতিবাচক ও {bear_votes}টি সতর্কতামূলক সংকেত দিচ্ছে (XGBoost কনফিডেন্স {confidence:.1f}%)। "
        f"RSI(14) মান {rsi:.1f}, ভলিউম রেশিও {vol_ratio:.2f}x; {trend_note} এবং {momentum_note}। "
        f"গাণিতিক রেফারেন্স রেজিস্ট্যান্স ৳{target:.2f} এবং সাপোর্ট / ঝুঁকি রেফারেন্স ৳{stop_loss:.2f}।"
    )


def fetch_closing_indices_and_home_board() -> tuple[dict[str, Any], pd.DataFrame | None]:
    """Scrapes real closing DSEX/DS30/DSES indices + 380+ ticker tape from https://www.dsebd.org/."""
    indices: dict[str, Any] = {
        "dsex": "",
        "dsex_change": 0.0,
        "dsex_change_pct": 0.0,
        "ds30": "",
        "ds30_change": 0.0,
        "ds30_change_pct": 0.0,
        "dses": "",
    }
    home_board_df: pd.DataFrame | None = None

    html = _http_get_text("https://www.dsebd.org/", timeout=10.0, max_attempts=3, backoff_base=1.5)
    if html:
        unesc = html.replace('\\"', '"')

        for key_name, field_prefix, lo, hi in [
            ("DSEX", "dsex", 1000.0, 25000.0),
            ("DS30", "ds30", 400.0, 12000.0),
            ("DSES", "dses", 400.0, 12000.0),
        ]:
            m = re.search(
                rf'"key":"{key_name}","value":([0-9.]+),"change":([-0-9.]+),"percent":([-0-9.]+)',
                unesc,
            )
            if m:
                val = _parse_float(m.group(1))
                if lo <= val <= hi:
                    indices[field_prefix] = f"{val:,.2f}"
                    if field_prefix in {"dsex", "ds30"}:
                        indices[f"{field_prefix}_change"] = round(_parse_float(m.group(2)), 2)
                        indices[f"{field_prefix}_change_pct"] = round(_parse_float(m.group(3)), 2)

        if not indices["dsex"]:
            intra_m = re.search(r'"initialIntraday":\{"key":"DSEX","points":\[(.*?)\]', unesc)
            if intra_m:
                pts = re.findall(r'"value":([0-9.]+)', intra_m.group(1))
                if pts:
                    val = _parse_float(pts[-1])
                    if 1000.0 <= val <= 25000.0:
                        indices["dsex"] = f"{val:,.2f}"

        ticker_matches = re.findall(
            r'"code"\s*:\s*"([A-Z0-9&().-]{1,20})"\s*,\s*"price"\s*:\s*"?([0-9.,]+)"?\s*,\s*"change"\s*:\s*"?([-0-9.]+)"?\s*,\s*"delta"\s*:\s*"?([-0-9.]+)"?',
            unesc,
        )
        rows: list[dict[str, Any]] = []
        seen: set[str] = set()
        for sym, price_s, _chg_s, delta_s in ticker_matches:
            clean = sym.strip().upper()
            if clean in seen or not SYMBOL_REGEX.match(clean):
                continue
            price = _parse_float(price_s)
            if price <= 0:
                continue
            delta = _parse_float(delta_s)
            ycp = round(price - delta, 2) if (price - delta) > 0 else price
            seen.add(clean)
            rows.append({
                "symbol": clean,
                "ltp": price,
                "high": max(price, ycp),
                "low": min(price, ycp),
                "close": price,
                "ycp": ycp,
                "value": 0.0,
                "volume": 0.0,
            })
        if rows:
            home_board_df = pd.DataFrame(rows)

    # Fallback / supplement indices via bdshare.get_market_info()
    if not indices["dsex"] or not indices["ds30"]:
        mkt = _run_with_retries(
            get_market_info,
            label="bdshare:get_market_info",
            max_attempts=3,
            backoff_base=1.5,
            is_valid=lambda df: df is not None and len(df) > 0,
        )
        if mkt is not None and len(mkt) > 0:
            latest = mkt.iloc[0]
            for col in mkt.columns:
                low = str(col).strip().lower()
                val = _parse_float(latest[col])
                if not indices["dsex"] and "dsex" in low and 1000.0 <= val <= 25000.0:
                    indices["dsex"] = f"{val:,.2f}"
                elif not indices["ds30"] and low == "ds30" and 400.0 <= val <= 12000.0:
                    indices["ds30"] = f"{val:,.2f}"

    return indices, home_board_df


def fetch_dse_legacy_board() -> dict[str, dict[str, Any]]:
    """Scrapes full DSE OHLCV+Volume board from latest_share_price_scroll_l.php when reachable."""
    html = _http_get_text(
        "https://www.dsebd.org/latest_share_price_scroll_l.php",
        timeout=12.0,
        max_attempts=3,
        backoff_base=1.5,
    )
    if not html or BeautifulSoup is None:
        return {}
    soup = BeautifulSoup(html, "html.parser")
    board: dict[str, dict[str, Any]] = {}
    for table in soup.find_all("table"):
        for tr in table.find_all("tr"):
            cells = [td.get_text(" ", strip=True) for td in tr.find_all("td")]
            if len(cells) < 10:
                continue
            sym = cells[1].strip().upper()
            if not SYMBOL_REGEX.match(sym):
                continue
            ltp = _parse_float(cells[2])
            close_p = _parse_float(cells[5])
            ycp = _parse_float(cells[6])
            price = ltp if ltp > 0 else (close_p if close_p > 0 else ycp)
            if price <= 0:
                continue
            high_p = _parse_float(cells[3]) or price
            low_p = _parse_float(cells[4]) or price
            vol = _parse_float(cells[10]) if len(cells) > 10 else 0.0
            ycp_val = ycp if ycp > 0 else price
            board[sym] = {
                "open": ycp_val,
                "high": max(high_p, price),
                "low": min(low_p, price) if low_p > 0 else price,
                "close": price,
                "ycp": ycp_val,
                "volume": vol,
            }
    return board


def fetch_cse_closing_board() -> dict[str, dict[str, Any]]:
    """
    Scrapes CSE official closing price board across current_share_price & current_price
    with dynamic header detection. Skips untraded/stale rows (vol <= 0) so DSE parity
    cross-sync supplies the verified latest closing price.
    """
    cse_urls = [
        "https://www.cse.com.bd/market/current_share_price",
        "https://www.cse.com.bd/market/current_price",
        "https://cse.com.bd/market/current_share_price",
        "https://cse.com.bd/market/current_price",
    ]
    board: dict[str, dict[str, Any]] = {}

    for url in cse_urls:
        html = _http_get_text(url, timeout=25.0, max_attempts=3, backoff_base=1.5)
        if not html:
            continue

        if BeautifulSoup is not None:
            soup = BeautifulSoup(html, "html.parser")
            for table in soup.find_all("table"):
                sym_idx: int | None = None
                ltp_idx: int | None = None
                open_idx: int | None = None
                high_idx: int | None = None
                low_idx: int | None = None
                ycp_idx: int | None = None
                close_idx: int | None = None
                vol_idx: int | None = None

                trs = table.find_all("tr")
                for hdr_tr in trs[:3]:
                    ths = [th.get_text(" ", strip=True).lower() for th in hdr_tr.find_all("th")]
                    if len(ths) < 5:
                        continue
                    for idx, col in enumerate(ths):
                        if sym_idx is None and any(k in col for k in ("trading code", "scrip", "symbol", "company", "instrument")):
                            sym_idx = idx
                        elif ltp_idx is None and ("ltp" in col or "last trade" in col or "last traded" in col):
                            ltp_idx = idx
                        elif open_idx is None and "open" in col:
                            open_idx = idx
                        elif high_idx is None and "high" in col:
                            high_idx = idx
                        elif low_idx is None and "low" in col:
                            low_idx = idx
                        elif ycp_idx is None and any(k in col for k in ("ycp", "yesterday", "prev")):
                            ycp_idx = idx
                        elif close_idx is None and "close" in col and "prev" not in col and "yesterday" not in col:
                            close_idx = idx
                        elif vol_idx is None and any(k in col for k in ("volume", "vol", "qty")):
                            vol_idx = idx
                    if sym_idx is not None:
                        break

                for tr in trs:
                    tds = tr.find_all("td")
                    if len(tds) < 6:
                        continue
                    cells = [td.get_text(" ", strip=True) for td in tds]
                    eff_sym = sym_idx
                    if eff_sym is None:
                        c0 = re.sub(r"\s+", "", cells[0]).upper()
                        eff_sym = 1 if (c0.isdigit() and len(cells) > 1) else 0
                    if eff_sym >= len(cells):
                        continue
                    sym = re.sub(r"\s+", "", cells[eff_sym]).upper()
                    if not SYMBOL_REGEX.match(sym) or sym in {"TRADINGCODE", "SYMBOL", "SCRIP", "SL", "COMPANY"}:
                        continue

                    base = eff_sym
                    ltp = _parse_float(cells[ltp_idx]) if ltp_idx is not None and ltp_idx < len(cells) else _parse_float(cells[base + 1])
                    open_p = _parse_float(cells[open_idx]) if open_idx is not None and open_idx < len(cells) else (_parse_float(cells[base + 2]) if len(cells) > base + 2 else 0.0)
                    high_p = _parse_float(cells[high_idx]) if high_idx is not None and high_idx < len(cells) else (_parse_float(cells[base + 3]) if len(cells) > base + 3 else 0.0)
                    low_p = _parse_float(cells[low_idx]) if low_idx is not None and low_idx < len(cells) else (_parse_float(cells[base + 4]) if len(cells) > base + 4 else 0.0)
                    ycp = _parse_float(cells[ycp_idx]) if ycp_idx is not None and ycp_idx < len(cells) else (_parse_float(cells[base + 5]) if len(cells) > base + 5 else 0.0)
                    close_p = _parse_float(cells[close_idx]) if close_idx is not None and close_idx < len(cells) else 0.0
                    vol = _parse_float(cells[vol_idx]) if vol_idx is not None and vol_idx < len(cells) else _parse_float(cells[-1])

                    price = ltp if ltp > 0 else close_p
                    if price <= 0 or vol <= 0:
                        continue
                    ycp_val = ycp if ycp > 0 else price
                    final_open = open_p if open_p > 0 else ycp_val
                    low_cands = [x for x in (low_p, final_open, price) if x > 0]
                    board[sym] = {
                        "open": final_open,
                        "high": max(high_p, final_open, price),
                        "low": min(low_cands) if low_cands else price,
                        "close": price,
                        "ycp": ycp_val,
                        "volume": vol,
                    }
        else:
            for tr_m in re.finditer(r"<tr[^>]*>(.*?)</tr>", html, re.IGNORECASE | re.DOTALL):
                cells = [
                    re.sub(r"<[^>]+>", "", td_m.group(1)).strip()
                    for td_m in re.finditer(r"<td[^>]*>(.*?)</td>", tr_m.group(1), re.IGNORECASE | re.DOTALL)
                ]
                if len(cells) < 8:
                    continue
                c0 = re.sub(r"\s+", "", cells[0]).upper()
                base = 1 if c0.isdigit() else 0
                sym = re.sub(r"\s+", "", cells[base]).upper()
                if not SYMBOL_REGEX.match(sym):
                    continue
                ltp = _parse_float(cells[base + 1])
                open_p = _parse_float(cells[base + 2])
                high_p = _parse_float(cells[base + 3])
                low_p = _parse_float(cells[base + 4])
                ycp = _parse_float(cells[base + 5])
                vol = _parse_float(cells[-1])
                if ltp <= 0 or vol <= 0:
                    continue
                ycp_val = ycp if ycp > 0 else ltp
                final_open = open_p if open_p > 0 else ycp_val
                board[sym] = {
                    "open": final_open,
                    "high": max(high_p, final_open, ltp),
                    "low": min([x for x in (low_p, final_open, ltp) if x > 0]),
                    "close": ltp,
                    "ycp": ycp_val,
                    "volume": vol,
                }
        if board:
            return board
    return board


def fetch_dse_live_json_board() -> dict[str, dict[str, Any]]:
    """Fetches full DSE OHLCV+Volume board from https://dse.com.bd/api/live/prices."""
    text = _http_get_text("https://dse.com.bd/api/live/prices", timeout=12.0, max_attempts=3, backoff_base=1.5)
    if not text:
        return {}
    try:
        data = json.loads(text)
    except Exception:
        return {}
    cols = data.get("cols") if isinstance(data, dict) else None
    rows = data.get("rows") if isinstance(data, dict) else None
    if not isinstance(cols, list) or not isinstance(rows, list) or not rows:
        return {}
    board: dict[str, dict[str, Any]] = {}
    for values in rows:
        if not isinstance(values, list):
            continue
        rec = dict(zip(cols, values))
        b = str(rec.get("board") or "").strip().upper()
        if b and b != "PUBLIC":
            continue
        sym = str(rec.get("code") or "").strip().upper()
        if not SYMBOL_REGEX.match(sym):
            continue
        ltp = _parse_float(rec.get("ltp"))
        close_p = _parse_float(rec.get("close"))
        ycp = _parse_float(rec.get("ycp"))
        price = close_p if close_p > 0 else (ltp if ltp > 0 else ycp)
        if price <= 0:
            continue
        ycp_val = ycp if ycp > 0 else price
        open_p = _parse_float(rec.get("open")) or ycp_val
        high_p = _parse_float(rec.get("high")) or max(open_p, price)
        low_p = _parse_float(rec.get("low")) or min(open_p, price)
        vol = _parse_float(rec.get("volume"))
        board[sym] = {
            "open": open_p,
            "high": max(high_p, open_p, price),
            "low": min(low_p, open_p, price) if low_p > 0 else min(open_p, price),
            "close": price,
            "ycp": ycp_val,
            "volume": vol,
            "value": _parse_float(rec.get("value")),
        }
    return board


def fetch_dse_company_ssr_data(symbol: str) -> tuple[dict[str, Any] | None, pd.DataFrame | None]:
    """
    Fetches BOTH real latest closing OHLCV quote AND embedded 260-day historical
    OHLCV series from https://www.dsebd.org/company/{SYMBOL} (matching backend/main.py).
    """
    html = _http_get_text(
        f"https://www.dsebd.org/company/{quote(symbol, safe='')}",
        timeout=10.0,
        max_attempts=2,
        backoff_base=0.5,
    )
    if not html:
        return None, None
    unesc = html.replace('\\"', '"')

    hist_df: pd.DataFrame | None = None
    if pd is not None:
        bar_matches = re.findall(
            r'\{"t":"[^"]*","date":"(\d{4}-\d{2}-\d{2})","price":([0-9.]+),"open":([0-9.]+),"high":([0-9.]+),"low":([0-9.]+),"trades":[0-9.]+,"volume":([0-9.]+)',
            unesc,
        )
        if bar_matches:
            hist_rows = [
                {
                    "date": d_str,
                    "open": _parse_float(o_s),
                    "high": _parse_float(h_s),
                    "low": _parse_float(l_s),
                    "close": _parse_float(p_s),
                    "volume": _parse_float(v_s),
                }
                for d_str, p_s, o_s, h_s, l_s, v_s in bar_matches
            ]
            cand_df = pd.DataFrame(hist_rows)
            cand_df = cand_df[cand_df["close"] > 0].sort_values("date").drop_duplicates(subset=["date"], keep="last").reset_index(drop=True)
            if len(cand_df) > 0:
                hist_df = cand_df

    sq_dict: dict[str, Any] = {}
    sq_match = re.search(r'"sessionQuote"\s*:\s*(\{[^}]+\})', unesc)
    if sq_match:
        try:
            parsed_sq = json.loads(sq_match.group(1))
            if isinstance(parsed_sq, dict):
                sq_dict = parsed_sq
        except Exception:
            sq_dict = {}

    def _num(pat: str) -> float:
        m = re.search(pat, unesc)
        return _parse_float(m.group(1)) if m else 0.0

    if sq_dict:
        last_price = _parse_float(sq_dict.get("lastPrice"))
        close_p = _parse_float(sq_dict.get("close"))
        prev_close = _parse_float(sq_dict.get("prevClose")) or _parse_float(sq_dict.get("adjustedOpen"))
        open_p = _parse_float(sq_dict.get("open"))
        high_p = _parse_float(sq_dict.get("high"))
        low_p = _parse_float(sq_dict.get("low"))
        vol = _parse_float(sq_dict.get("volume"))
    else:
        last_price = _num(r'"lastPrice"\s*:\s*"?([0-9.,]+)"?')
        close_p = _num(r'"close"\s*:\s*"?([0-9.,]+)"?\s*,\s*"trades"') or _num(r'"close"\s*:\s*"?([0-9.,]+)"?')
        prev_close = _num(r'"prevClose"\s*:\s*"?([0-9.,]+)"?')
        open_p = _num(r'"open"\s*:\s*"?([0-9.,]+)"?\s*,\s*"high"') or _num(r'"open"\s*:\s*"?([0-9.,]+)"?')
        high_p = _num(r'"open"\s*:\s*"?[0-9.,]+"?\s*,\s*"high"\s*:\s*"?([0-9.,]+)"?') or _num(r'"high"\s*:\s*"?([0-9.,]+)"?')
        low_p = _num(r'"high"\s*:\s*"?[0-9.,]+"?\s*,\s*"low"\s*:\s*"?([0-9.,]+)"?') or _num(r'"low"\s*:\s*"?([0-9.,]+)"?')
        vol = _num(r'"volume"\s*:\s*"?([0-9.,]+)"?\s*,\s*"trades"') or _num(r'"volume"\s*:\s*"?([0-9.,]+)"?')

    final_close = last_price if last_price > 0 else (close_p if close_p > 0 else prev_close)
    if final_close <= 0 and hist_df is not None and len(hist_df) > 0:
        final_close = float(hist_df.iloc[-1]["close"])
    if final_close <= 0:
        return None, hist_df

    ycp = prev_close if prev_close > 0 else (open_p if open_p > 0 else final_close)
    final_open = open_p if open_p > 0 else ycp
    quote_dict = {
        "open": final_open,
        "high": max(high_p, final_open, final_close),
        "low": min(low_p, final_open, final_close) if low_p > 0 else min(final_open, final_close),
        "close": final_close,
        "ycp": ycp,
        "volume": vol,
    }
    return quote_dict, hist_df


def fetch_dse_company_ssr_quote(symbol: str) -> dict[str, Any] | None:
    """Fetches real latest closing OHLCV quote from https://www.dsebd.org/company/{SYMBOL}."""
    q, _hist = fetch_dse_company_ssr_data(symbol)
    return q


def _analyze_single_symbol(
    symbol: str,
    start_date: str,
    end_date: str,
    board_map: dict[str, dict[str, Any]],
    trading_date: str,
) -> tuple[str, dict[str, Any] | None, bool]:
    """
    Runs real 17-feature XGBoost + 20-indicator analysis for a single DSE symbol
    using the exact same 260D SSR + bdshare OHLCV pipeline as backend/main.py.
    Returns (symbol, full_analysis_or_none, has_90d_history).
    """
    hist_df: pd.DataFrame | None = None
    has_90d = False
    quote = board_map.get(symbol)

    # 1. Primary: DSE SSR company page (returns BOTH real quote AND 260D historical OHLCV bars)
    ssr_quote, ssr_hist = fetch_dse_company_ssr_data(symbol)
    if ssr_hist is not None and len(ssr_hist) >= 15:
        hist_df = ssr_hist
        has_90d = True
    if ssr_quote and ssr_quote.get("close", 0) > 0:
        if not quote or (quote.get("volume", 0) <= 0 and ssr_quote.get("volume", 0) > 0):
            quote = ssr_quote

    # 2. Secondary: bdshare historical OHLCV if SSR page lacked multi-session bars
    if hist_df is None:
        raw_df = _run_with_retries(
            lambda: get_basic_historical_data(start_date, end_date, symbol, retry_count=3),
            label=f"bdshare:history:{symbol}",
            max_attempts=2,
            backoff_base=0.75,
        )
        if raw_df is not None and len(raw_df) >= 15:
            hist_df = raw_df.reset_index()
            has_90d = True

    if hist_df is not None and quote and quote["close"] > 0:
        # Sort ascending and deduplicate by date first (bdshare returns newest-first)
        cols_lower = {str(c).lower().strip(): c for c in hist_df.columns}
        date_col = cols_lower.get("date") or cols_lower.get("trading date") or cols_lower.get("trade_date")
        close_col = cols_lower.get("close") or cols_lower.get("closep")
        if date_col and close_col and len(hist_df) > 0:
            hist_df = hist_df.copy()
            hist_df["_norm_date"] = pd.to_datetime(hist_df[date_col], errors="coerce").dt.strftime("%Y-%m-%d")
            hist_df = hist_df.dropna(subset=["_norm_date"]).sort_values("_norm_date").drop_duplicates(subset=["_norm_date"], keep="last").reset_index(drop=True)
            last_date = str(hist_df.iloc[-1]["_norm_date"])[:10] if len(hist_df) > 0 else ""
            if trading_date > last_date and len(hist_df) > 0:
                new_row = {col: hist_df.iloc[-1][col] for col in hist_df.columns if col != "_norm_date"}
                new_row[date_col] = trading_date
                if cols_lower.get("open"):
                    new_row[cols_lower["open"]] = quote["open"]
                if cols_lower.get("high"):
                    new_row[cols_lower["high"]] = quote["high"]
                if cols_lower.get("low"):
                    new_row[cols_lower["low"]] = quote["low"]
                new_row[close_col] = quote["close"]
                if cols_lower.get("volume") and quote["volume"] > 0:
                    new_row[cols_lower["volume"]] = quote["volume"]
                hist_df = hist_df.drop(columns=["_norm_date"])
                hist_df = pd.concat([hist_df, pd.DataFrame([new_row])], ignore_index=True)
            else:
                if len(hist_df) > 0:
                    idx_last = hist_df.index[-1]
                    if trading_date == last_date and cols_lower.get("open") and quote["open"] > 0:
                        hist_df.loc[idx_last, cols_lower["open"]] = quote["open"]
                    if cols_lower.get("high") and quote["high"] > 0:
                        hist_df.loc[idx_last, cols_lower["high"]] = max(float(hist_df.loc[idx_last, cols_lower["high"]] or 0), quote["high"], quote["close"])
                    if cols_lower.get("low") and quote["low"] > 0:
                        cur_low = float(hist_df.loc[idx_last, cols_lower["low"]] or quote["low"])
                        hist_df.loc[idx_last, cols_lower["low"]] = min(cur_low, quote["low"], quote["close"]) if cur_low > 0 else min(quote["low"], quote["close"])
                    hist_df.loc[idx_last, close_col] = quote["close"]
                    if cols_lower.get("volume") and quote["volume"] > 0:
                        hist_df.loc[idx_last, cols_lower["volume"]] = quote["volume"]
                hist_df = hist_df.drop(columns=["_norm_date"])

    if hist_df is None:
        if not quote or quote["close"] <= 0:
            return symbol, None, False
        hist_df = build_manual_ohlcv_frame(
            open_price=quote["open"],
            high_price=quote["high"],
            low_price=quote["low"],
            close_price=quote["close"],
            yesterday_close=quote["ycp"],
            volume=quote["volume"],
        )

    source_label = (
        "Official DSE 260D Historical OHLCV + Closing Feed"
        if has_90d
        else "Official DSE Closing Feed (XGBoost + 20 Indicators)"
    )
    try:
        full = analyze_ohlcv_dataframe(symbol, "DSE", hist_df, source_label=source_label)
        full["ai_analysis_bn"] = build_bangla_quantitative_summary(full)
        return symbol, full, has_90d
    except Exception as exc:
        print(f"[analyze] Skipping {symbol}: {exc}")
        return symbol, None, False


def build_post_market_snapshots() -> int:
    os.environ["BDSHARE_SOURCE"] = "new"
    socket.setdefaulttimeout(10.0)
    now_bst = get_bst_now()
    session = get_bd_market_session(now_bst)
    generated_at_bst = now_bst.strftime("%d %b %Y, %I:%M %p")
    trading_date = get_locked_trading_date(now_bst).isoformat()

    print(f"Starting 100% Full-Exchange Post-Market ML Sync at {generated_at_bst} BST...")

    # 1. Fetch closing DSEX/DS30 indices + homepage ticker board + CSE board concurrently
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pre_exec:
        idx_fut = pre_exec.submit(fetch_closing_indices_and_home_board)
        cse_fut = pre_exec.submit(fetch_cse_closing_board)
        indices, home_board_df = idx_fut.result()
        cse_board = cse_fut.result()
    print(f"Indices fetched: DSEX={indices.get('dsex') or 'N/A'}, DS30={indices.get('ds30') or 'N/A'}, CSE={len(cse_board)}")

    # 2. Fetch full live/closing DSE board (dsebd.org SSR + legacy table + bdshare merged for 100% coverage)
    live_df: pd.DataFrame | None = _run_with_retries(
        get_current_trade_data,
        label="bdshare:get_current_trade_data",
        max_attempts=3,
        backoff_base=1.5,
        is_valid=lambda df: df is not None and len(df) > 0,
    )

    board_map: dict[str, dict[str, Any]] = {}
    for df_source in (home_board_df, live_df):
        if df_source is None or len(df_source) == 0:
            continue
        df_norm = df_source.copy()
        df_norm.columns = [str(c).lower().strip() for c in df_norm.columns]
        sym_col = "symbol" if "symbol" in df_norm.columns else (df_norm.columns[1] if len(df_norm.columns) > 1 else df_norm.columns[0])
        for _, row in df_norm.iterrows():
            sym = str(row.get(sym_col, "")).strip().upper()
            if not SYMBOL_REGEX.match(sym):
                continue
            ltp_val = _parse_float(row.get("ltp"))
            close_val = _parse_float(row.get("close", row.get("closep")))
            ycp_raw = _parse_float(row.get("ycp"))
            ltp = close_val if (not session["is_live"] and close_val > 0) else (ltp_val if ltp_val > 0 else (close_val if close_val > 0 else ycp_raw))
            ycp = ycp_raw or ltp
            if ltp <= 0:
                continue
            opn = _parse_float(row.get("open")) or ycp or ltp
            vol = _parse_float(row.get("volume"))
            prev_entry = board_map.get(sym)
            # Prefer bdshare row when it carries real volume & OHLC range
            if prev_entry and prev_entry.get("volume", 0) > 0 and vol <= 0:
                continue
            board_map[sym] = {
                "open": opn,
                "high": max(_parse_float(row.get("high")), opn, ltp),
                "low": min(_parse_float(row.get("low")) or ltp, opn, ltp),
                "close": ltp,
                "ycp": ycp,
                "volume": vol,
            }

    if len(board_map) < 300 or all(v.get("volume", 0) <= 0 for v in board_map.values()):
        live_json_dse = fetch_dse_live_json_board()
        for sym, row_q in live_json_dse.items():
            if sym not in board_map or (board_map[sym].get("volume", 0) <= 0 and row_q.get("volume", 0) > 0):
                board_map[sym] = row_q

    if len(board_map) < 300:
        legacy_dse = fetch_dse_legacy_board()
        for sym, row_q in legacy_dse.items():
            if sym not in board_map or (board_map[sym].get("volume", 0) <= 0 and row_q.get("volume", 0) > 0):
                board_map[sym] = row_q

    if (live_df is None or len(live_df) == 0) and board_map:
        live_df = pd.DataFrame([
            {
                "symbol": sym,
                "ltp": q["close"],
                "high": q["high"],
                "low": q["low"],
                "close": q["close"],
                "ycp": q["ycp"],
                "value": q.get("value", 0.0),
                "volume": q["volume"],
            }
            for sym, q in board_map.items()
        ])
    elif (live_df is None or len(live_df) == 0) and home_board_df is not None:
        live_df = home_board_df

    # 3. Run 17-feature XGBoost + 20-indicator engine across 100% of ALL DSE board symbols (no cap)
    shortlist = rank_active_market_candidates(live_df) if live_df is not None else []
    priority_cands = [c["symbol"] for c in shortlist[:80]]

    target_symbols: list[str] = []
    seen_targets: set[str] = set()
    for sym in [*priority_cands, *sorted(board_map.keys()), *CORE_CACHE_SYMBOLS]:
        clean = sym.strip().upper()
        if clean and clean not in seen_targets:
            seen_targets.add(clean)
            target_symbols.append(clean)

    end_date = now_bst.date()
    start_date = end_date - dt.timedelta(days=115)

    verified_strong_buys: list[dict[str, Any]] = []
    analyses_cache: dict[str, dict[str, Any]] = {}

    print(f"Running 17-feature XGBoost + 20-indicator engine across ALL {len(target_symbols)} DSE tickers...")
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as executor:
        futures = [
            executor.submit(
                _analyze_single_symbol,
                sym,
                str(start_date),
                str(end_date),
                board_map,
                trading_date,
            )
            for sym in target_symbols
        ]
        for fut in concurrent.futures.as_completed(futures):
            sym, full, has_90d = fut.result()
            if not full:
                continue
            full_with_session = {**full, "session": session}
            analyses_cache[f"DSE:{sym}"] = full_with_session

            if has_90d and is_genuine_strong_bullish(full):
                verified_strong_buys.append(build_top_pick_entry(full, exchange="DSE"))

    # 4. Run 17-feature XGBoost + 20-indicator engine across 100% of ALL CSE symbols
    #    with automatic DSE parity cross-sync whenever CSE has no fresh trade (vol <= 0 or missing)
    if not cse_board:
        cse_board = fetch_cse_closing_board()
    print(f"Fetched {len(cse_board)} active CSE closing quotes. Syncing CSE & DSE parity across all tickers...")
    cse_symbols = set(cse_board.keys()) | {k.split(":", 1)[1] for k in analyses_cache if k.startswith("DSE:")}
    for sym in sorted(cse_symbols):
        try:
            cse_q = cse_board.get(sym)
            base_dse = analyses_cache.get(f"DSE:{sym}")
            has_fresh_cse = bool(cse_q and float(cse_q.get("volume") or 0) > 0 and float(cse_q.get("close") or 0) > 0)

            if not has_fresh_cse and base_dse:
                # Cross-sync CSE directly from verified DSE analysis so CSE never shows stale prices
                cse_parity = {
                    **base_dse,
                    "exchange": "CSE",
                    "data_source": "Official DSE-CSE Parity Closing Feed (XGBoost + 20 Indicators)",
                    "session": session,
                }
                cse_parity["ai_analysis_bn"] = build_bangla_quantitative_summary(cse_parity)
                analyses_cache[f"CSE:{sym}"] = cse_parity
                continue

            if not cse_q or float(cse_q.get("close") or 0) <= 0:
                continue

            if base_dse and base_dse.get("chart_history"):
                cse_df = pd.DataFrame(base_dse["chart_history"])
                cse_df.iloc[-1, cse_df.columns.get_loc("close")] = cse_q["close"]
                cse_df.iloc[-1, cse_df.columns.get_loc("high")] = max(cse_q["high"], cse_q["close"])
                cse_df.iloc[-1, cse_df.columns.get_loc("low")] = min(cse_q["low"], cse_q["close"])
                if cse_q["volume"] > 0:
                    cse_df.iloc[-1, cse_df.columns.get_loc("volume")] = cse_q["volume"]
            else:
                cse_df = build_manual_ohlcv_frame(
                    open_price=cse_q["open"],
                    high_price=cse_q["high"],
                    low_price=cse_q["low"],
                    close_price=cse_q["close"],
                    yesterday_close=cse_q["ycp"],
                    volume=cse_q["volume"],
                )
            cse_full = analyze_ohlcv_dataframe(
                sym,
                "CSE",
                cse_df,
                source_label="Post-Market CSE Closing Feed (XGBoost + 20 Indicators)",
            )
            cse_full["ai_analysis_bn"] = build_bangla_quantitative_summary(cse_full)
            analyses_cache[f"CSE:{sym}"] = {**cse_full, "session": session}
        except Exception as exc:
            print(f"[CSE] Skipping {sym}: {exc}")

    picks = select_genuine_top_picks(verified_strong_buys, limit=TOP_PICKS_LIMIT)

    # Only preserve previous snapshot if the exchange scan suffered a complete outage (0 analyses)
    if not picks and not analyses_cache and DAILY_PICKS_PATH.exists():
        try:
            existing = json.loads(DAILY_PICKS_PATH.read_text(encoding="utf-8"))
            existing_picks = existing.get("picks") if isinstance(existing, dict) else None
            if isinstance(existing_picks, list) and existing_picks:
                picks = select_genuine_top_picks(
                    [p for p in existing_picks if isinstance(p, dict)],
                    limit=TOP_PICKS_LIMIT,
                )
        except Exception:
            pass

    if MARKET_SNAPSHOT_PATH.exists():
        try:
            prev_snap = json.loads(MARKET_SNAPSHOT_PATH.read_text(encoding="utf-8"))
            prev_idx = prev_snap.get("indices") if isinstance(prev_snap, dict) else None
            if isinstance(prev_idx, dict):
                if not indices["dsex"] and prev_idx.get("dsex"):
                    indices = prev_idx
                else:
                    if not indices["ds30"] and prev_idx.get("ds30"):
                        indices["ds30"] = prev_idx["ds30"]
                        indices["ds30_change"] = prev_idx.get("ds30_change", 0.0)
                        indices["ds30_change_pct"] = prev_idx.get("ds30_change_pct", 0.0)
                    if not indices["dses"] and prev_idx.get("dses"):
                        indices["dses"] = prev_idx["dses"]
                    if indices["dsex_change"] == 0.0 and prev_idx.get("dsex_change"):
                        indices["dsex_change"] = prev_idx["dsex_change"]
                        indices["dsex_change_pct"] = prev_idx.get("dsex_change_pct", 0.0)
        except Exception:
            pass

    # 5. Write market_snapshot.json (instant 0ms DSEX, DS30, market status & Top 9 picks)
    market_snapshot = {
        "schema_version": 3,
        "generated_at_bst": generated_at_bst,
        "trading_date": trading_date,
        "market_status": "live" if session["is_live"] else "closing",
        "indices": indices,
        "session": session,
        "picks": picks,
    }
    _atomic_write_json(MARKET_SNAPSHOT_PATH, market_snapshot)
    print(f"Saved market_snapshot.json (DSEX={indices.get('dsex')}, DS30={indices.get('ds30')}, picks={len(picks)})")

    # 6. Write compact ml_analysis_cache.json (100% DSE/CSE pre-computed ML analyses, lightweight for Vercel CDN)
    if analyses_cache:
        ml_cache_payload = {
            "schema_version": 3,
            "generated_at_bst": generated_at_bst,
            "trading_date": trading_date,
            "count": len(analyses_cache),
            "analyses": analyses_cache,
        }
        _atomic_write_json(ML_ANALYSIS_CACHE_PATH, ml_cache_payload, compact=True)
        print(f"Saved compact ml_analysis_cache.json ({len(analyses_cache)} DSE/CSE pre-computed ML analyses)")

    # 7. Keep daily_picks.json synchronized for backwards compatibility
    if picks:
        daily_payload = {
            "schema_version": 3,
            "generated_at_bst": generated_at_bst,
            "cycle_date": trading_date,
            "picks": picks,
        }
        _atomic_write_json(DAILY_PICKS_PATH, daily_payload)
        print(f"Synced daily_picks.json ({len(picks)} picks)")

    return 0


def _stdlib_bst_now_and_session() -> tuple[dt.datetime, dict[str, Any]]:
    now_bst = get_bst_now()
    session = get_bd_market_session(now_bst)
    return now_bst, session


def _fetch_remote_json(
    url: str,
    extra_headers: dict[str, str] | None = None,
    timeout: float = 20.0,
    *,
    max_attempts: int = 3,
    backoff_base: float = 1.0,
) -> Any | None:
    if not _is_allowlisted_url(url):
        return None
    headers = {**HTTP_HEADERS, "Accept": "application/json", **(extra_headers or {})}
    last_exc: Exception | None = None
    for attempt in range(1, max_attempts + 1):
        try:
            req = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if resp.status == 200:
                    return json.loads(resp.read().decode("utf-8"))
                last_exc = RuntimeError(f"HTTP {resp.status}")
        except urllib.error.HTTPError as exc:
            if exc.code in {404, 410}:
                return None
            last_exc = exc
        except Exception as exc:
            last_exc = exc
        if attempt < max_attempts:
            delay = backoff_base * (2 ** (attempt - 1))
            print(f"[remote-ml] {url} attempt {attempt}/{max_attempts} failed ({last_exc}); retrying in {delay:.1f}s...")
            time.sleep(delay)
    print(f"[remote-ml] {url} failed after {max_attempts} attempts: {last_exc}")
    return None


def _fetch_live_render_analysis(symbol: str, session: dict[str, Any]) -> tuple[str, dict[str, Any] | None]:
    dev_hash = hashlib.sha256(f"daily_sync_{symbol}_{time.time_ns()}".encode("utf-8")).hexdigest()
    url = f"{RENDER_API_BASE}/api/analyze?symbol={quote(symbol, safe='')}&exchange=DSE"
    payload = _fetch_remote_json(url, extra_headers={"X-Device-Hash": dev_hash}, timeout=25.0)
    if isinstance(payload, dict) and float(payload.get("current_price") or 0) > 0:
        payload.pop("quota", None)
        payload.pop("free_quota", None)
        payload.setdefault("session", session)
        return symbol, payload
    return symbol, None


def build_remote_render_ml_snapshots() -> int:
    """
    Stdlib-compatible real closing data sync using official dsebd.org indices and the live
    Render 17-feature XGBoost + 20-indicator engine. Zero hardcoded/static prices.
    """
    now_bst, session = _stdlib_bst_now_and_session()
    generated_at_bst = now_bst.strftime("%d %b %Y, %I:%M %p")
    trading_date = get_locked_trading_date(now_bst).isoformat()

    print(f"Starting Live Render + DSE Closing ML Sync at {generated_at_bst} BST...")

    # 1. Fetch real closing DSEX / DS30 / DSES indices directly from https://www.dsebd.org/
    indices: dict[str, Any] = {
        "dsex": "",
        "dsex_change": 0.0,
        "dsex_change_pct": 0.0,
        "ds30": "",
        "ds30_change": 0.0,
        "ds30_change_pct": 0.0,
        "dses": "",
    }
    html = _http_get_text("https://www.dsebd.org/", timeout=10.0, max_attempts=3, backoff_base=1.5)
    if html:
        unesc = html.replace('\\"', '"')
        for key_name, field_prefix, lo, hi in [
            ("DSEX", "dsex", 1000.0, 25000.0),
            ("DS30", "ds30", 400.0, 12000.0),
            ("DSES", "dses", 400.0, 12000.0),
        ]:
            m = re.search(
                rf'"key":"{key_name}","value":([0-9.]+),"change":([-0-9.]+),"percent":([-0-9.]+)',
                unesc,
            )
            if m:
                val = _parse_float(m.group(1))
                if lo <= val <= hi:
                    indices[field_prefix] = f"{val:,.2f}"
                    if field_prefix in {"dsex", "ds30"}:
                        indices[f"{field_prefix}_change"] = round(_parse_float(m.group(2)), 2)
                        indices[f"{field_prefix}_change_pct"] = round(_parse_float(m.group(3)), 2)
        if not indices["dsex"]:
            intra_m = re.search(r'"initialIntraday":\{"key":"DSEX","points":\[(.*?)\]', unesc)
            if intra_m:
                pts = re.findall(r'"value":([0-9.]+)', intra_m.group(1))
                if pts:
                    val = _parse_float(pts[-1])
                    if 1000.0 <= val <= 25000.0:
                        indices["dsex"] = f"{val:,.2f}"

    # Supplement from live Render /api/market-live if needed
    live_idx = _fetch_remote_json(f"{RENDER_API_BASE}/api/market-live", timeout=15.0)
    if isinstance(live_idx, dict):
        if not indices["dsex"] and _parse_float(live_idx.get("dsex")) >= 1000.0:
            indices["dsex"] = str(live_idx["dsex"])
        if not indices["ds30"] and _parse_float(live_idx.get("ds30")) >= 400.0:
            indices["ds30"] = str(live_idx["ds30"])
    print(f"Indices synced: DSEX={indices.get('dsex') or 'N/A'}, DS30={indices.get('ds30') or 'N/A'}")

    # 2. Fetch verified Top 9 Bullish Setups from live Render /api/daily-picks
    picks: list[dict[str, Any]] = []
    top_picks_resp = _fetch_remote_json(f"{RENDER_API_BASE}/api/daily-picks", timeout=25.0)
    if isinstance(top_picks_resp, dict) and isinstance(top_picks_resp.get("picks"), list):
        picks = [p for p in top_picks_resp["picks"] if isinstance(p, dict) and p.get("symbol")][:9]

    # Preserve existing verified closing indices & fields if upstream omitted any index field
    if MARKET_SNAPSHOT_PATH.exists():
        try:
            prev_snap = json.loads(MARKET_SNAPSHOT_PATH.read_text(encoding="utf-8"))
            prev_idx = prev_snap.get("indices") if isinstance(prev_snap, dict) else None
            if isinstance(prev_idx, dict):
                if not indices["dsex"] and prev_idx.get("dsex"):
                    indices = prev_idx
                else:
                    if not indices["ds30"] and prev_idx.get("ds30"):
                        indices["ds30"] = prev_idx["ds30"]
                        indices["ds30_change"] = prev_idx.get("ds30_change", 0.0)
                        indices["ds30_change_pct"] = prev_idx.get("ds30_change_pct", 0.0)
                    if not indices["dses"] and prev_idx.get("dses"):
                        indices["dses"] = prev_idx["dses"]
                    if indices["dsex_change"] == 0.0 and prev_idx.get("dsex_change"):
                        indices["dsex_change"] = prev_idx["dsex_change"]
                        indices["dsex_change_pct"] = prev_idx.get("dsex_change_pct", 0.0)
        except Exception:
            pass

    # Sync real ML analyses for ALL DSE & CSE board symbols (no cap)
    dse_board_syms: list[str] = []
    if html:
        unesc = html.replace('\\"', '"')
        dse_board_syms = [
            m.upper()
            for m in re.findall(r'"code":"([A-Z0-9&().-]{1,20})","price":"[0-9.,]+"', unesc)
            if SYMBOL_REGEX.match(m.upper())
        ]
    cse_board_remote = fetch_cse_closing_board()

    sync_symbols: list[str] = []
    seen_syms: set[str] = set()
    for p in picks:
        sym = str(p.get("symbol", "")).strip().upper()
        if sym and sym not in seen_syms:
            seen_syms.add(sym)
            sync_symbols.append(sym)
    for sym in [*dse_board_syms, *cse_board_remote.keys(), *CORE_CACHE_SYMBOLS]:
        clean = sym.strip().upper()
        if clean and clean not in seen_syms:
            seen_syms.add(clean)
            sync_symbols.append(clean)

    analyses_cache: dict[str, dict[str, Any]] = {}
    print(f"Syncing real XGBoost + 20-indicator analyses for ALL {len(sync_symbols)} DSE/CSE tickers...")
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
        futures = [executor.submit(_fetch_live_render_analysis, sym, session) for sym in sync_symbols]
        for fut in concurrent.futures.as_completed(futures):
            sym, payload = fut.result()
            if payload:
                analyses_cache[f"DSE:{sym}"] = payload
                analyses_cache[f"CSE:{sym}"] = {**payload, "exchange": "CSE"}

    # Only preserve previous snapshot if both /api/daily-picks and full market scan failed
    if not picks and not analyses_cache and DAILY_PICKS_PATH.exists():
        try:
            existing = json.loads(DAILY_PICKS_PATH.read_text(encoding="utf-8"))
            existing_picks = existing.get("picks") if isinstance(existing, dict) else None
            if isinstance(existing_picks, list) and existing_picks:
                picks = [p for p in existing_picks if isinstance(p, dict)][:9]
        except Exception:
            pass

    market_snapshot = {
        "schema_version": 3,
        "generated_at_bst": generated_at_bst,
        "trading_date": trading_date,
        "market_status": "live" if session["is_live"] else "closing",
        "indices": indices,
        "session": session,
        "picks": picks,
    }
    _atomic_write_json(MARKET_SNAPSHOT_PATH, market_snapshot)
    print(f"Saved market_snapshot.json (DSEX={indices.get('dsex')}, DS30={indices.get('ds30')}, picks={len(picks)})")

    if analyses_cache:
        ml_cache_payload = {
            "schema_version": 3,
            "generated_at_bst": generated_at_bst,
            "trading_date": trading_date,
            "count": len(analyses_cache),
            "analyses": analyses_cache,
        }
        _atomic_write_json(ML_ANALYSIS_CACHE_PATH, ml_cache_payload, compact=True)
        print(f"Saved compact ml_analysis_cache.json ({len(analyses_cache)} DSE/CSE pre-computed ML analyses under 'analyses')")

    if picks:
        daily_payload = {
            "schema_version": 3,
            "generated_at_bst": generated_at_bst,
            "cycle_date": trading_date,
            "picks": picks,
        }
        _atomic_write_json(DAILY_PICKS_PATH, daily_payload)
        print(f"Synced daily_picks.json ({len(picks)} picks)")

    return 0


if __name__ == "__main__":
    if HAS_LOCAL_ML_STACK:
        sys.exit(build_post_market_snapshots())
    sys.exit(build_remote_render_ml_snapshots())
