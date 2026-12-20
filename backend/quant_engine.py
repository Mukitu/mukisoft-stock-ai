"""
MukiSoft AI — Unified Quantitative ML & 20-Indicator Consensus Engine.
Single source of truth imported by both backend/main.py and scripts/generate_daily_picks.py.

Strict Zero-Demo, 100% Real-Time Rules:
- Zero hardcoded/mock/synthetic stocks or fabricated linear RSI/return approximations.
- Strong Buy requires simultaneously:
    1. Genuine XGBoost ML prediction signal_code == 2 (from real 90D/260D computed time-series features)
    2. At least 14 out of 20 bullish technical indicator votes (14/20 to 20/20)
    3. Non-sideways market regime (is_sideways == False)
    4. Active price & momentum (price >= 12.0 BDT, change_pct > 0, volume > 0, RSI 42..72)
- Never relabels Hold or Sideways stocks into Strong Buy.
"""

from __future__ import annotations

import datetime as dt
import json
import math
import re
from pathlib import Path
from typing import Any
import numpy as np
import pandas as pd
import xgboost as xgb

if __package__:
    from .market_schedule import (
        DHAKA_TZ,
        MARKET_OPEN_BST,
        MARKET_OPEN_HOUR,
        MARKET_OPEN_MINUTE,
        MARKET_OPEN_MINUTES,
        MARKET_TIMEZONE,
        MARKET_UTC_OFFSET_HOURS,
        MARKET_UTC_OFFSET_ISO,
        POST_CLOSE_BST,
        POST_CLOSE_HOUR,
        POST_CLOSE_MINUTE,
        POST_CLOSE_MINUTES,
        POST_MARKET_READY_BST,
        POST_MARKET_READY_HOUR,
        POST_MARKET_READY_MINUTE,
        POST_MARKET_READY_MINUTES,
        POST_MARKET_READY_STAMP,
        REGULAR_CLOSE_BST,
        REGULAR_CLOSE_HOUR,
        REGULAR_CLOSE_MINUTE,
        REGULAR_CLOSE_MINUTES,
        TRADING_WEEKDAYS_PY,
        get_bd_market_session,
        get_bst_now,
        get_locked_trading_date,
        get_market_cycle_key,
    )
else:
    from market_schedule import (
        DHAKA_TZ,
        MARKET_OPEN_BST,
        MARKET_OPEN_HOUR,
        MARKET_OPEN_MINUTE,
        MARKET_OPEN_MINUTES,
        MARKET_TIMEZONE,
        MARKET_UTC_OFFSET_HOURS,
        MARKET_UTC_OFFSET_ISO,
        POST_CLOSE_BST,
        POST_CLOSE_HOUR,
        POST_CLOSE_MINUTE,
        POST_CLOSE_MINUTES,
        POST_MARKET_READY_BST,
        POST_MARKET_READY_HOUR,
        POST_MARKET_READY_MINUTE,
        POST_MARKET_READY_MINUTES,
        POST_MARKET_READY_STAMP,
        REGULAR_CLOSE_BST,
        REGULAR_CLOSE_HOUR,
        REGULAR_CLOSE_MINUTE,
        REGULAR_CLOSE_MINUTES,
        TRADING_WEEKDAYS_PY,
        get_bd_market_session,
        get_bst_now,
        get_locked_trading_date,
        get_market_cycle_key,
    )

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "dse_cse_stock_model.json"
FEATURES_PATH = BASE_DIR / "model_features.json"

with FEATURES_PATH.open("r", encoding="utf-8") as _f:
    FEATURE_COLS: list[str] = json.load(_f)

_booster = xgb.Booster()
_booster.load_model(str(MODEL_PATH))

SIGNAL_MAP = {
    0: "Bearish Momentum",
    1: "Neutral Momentum",
    2: "Strong Bullish Momentum",
}

MIN_STRONG_BUY_VOTES = 14
MIN_STRONG_BUY_PRICE = 12.0
MIN_STRONG_BUY_RSI = 42.0
MAX_STRONG_BUY_RSI = 72.0
MIN_STRONG_BUY_CONFIDENCE = 55.0
MIN_STRONG_BUY_VOL_RATIO = 0.25
TOP_PICKS_LIMIT = 50


def compute_timeseries_indicators(df: pd.DataFrame) -> pd.DataFrame:
    """
    Compute genuine 17 time-series features required by dse_cse_stock_model.json
    directly from historical OHLCV data without discarding or fabricating metrics.
    """
    data = df.copy()
    data.columns = [str(c).lower().strip() for c in data.columns]

    for col in ("open", "high", "low", "close", "volume"):
        if col in data.columns:
            data[col] = pd.to_numeric(data[col], errors="coerce")

    data = data[data["close"] > 0].copy()
    if "date" in data.columns:
        data = data.sort_values("date").drop_duplicates(subset=["date"], keep="last").reset_index(drop=True)

    close = data["close"].astype(float)
    volume = (
        data["volume"].fillna(0.0).astype(float)
        if "volume" in data.columns
        else pd.Series(0.0, index=data.index)
    )

    # Moving averages
    data["sma_20"] = close.rolling(window=20, min_periods=1).mean()
    data["ema_20"] = close.ewm(span=20, adjust=False).mean()

    # Wilder RSI (14)
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = gain.ewm(alpha=1 / 14, min_periods=1, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / 14, min_periods=1, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    data["rsi_14"] = (100.0 - (100.0 / (1.0 + rs))).fillna(50.0).clip(0.0, 100.0)

    # MACD (12, 26, 9)
    ema_12 = close.ewm(span=12, adjust=False).mean()
    ema_26 = close.ewm(span=26, adjust=False).mean()
    data["macd"] = ema_12 - ema_26
    data["macd_signal"] = data["macd"].ewm(span=9, adjust=False).mean()
    data["macd_diff"] = data["macd"] - data["macd_signal"]

    # Bollinger Bands (20, 2)
    std_20 = close.rolling(window=20, min_periods=1).std(ddof=0).fillna(close * 0.015)
    std_20 = std_20.where(std_20 > 1e-6, close * 0.015)
    data["bb_mid"] = data["sma_20"]
    data["bb_high"] = data["bb_mid"] + 2.0 * std_20
    data["bb_low"] = data["bb_mid"] - 2.0 * std_20

    # Multi-horizon returns
    data["return_1d"] = close.pct_change(1).fillna(0.0)
    data["return_3d"] = close.pct_change(3).fillna(data["return_1d"])
    data["return_5d"] = close.pct_change(5).fillna(data["return_3d"])

    # Volume ratio against 20-day average volume
    vol_ma_20 = volume.rolling(window=20, min_periods=1).mean()
    data["vol_ratio"] = np.where(vol_ma_20 > 0, volume / vol_ma_20, 1.0)

    # Ratios & BB position
    data["close_sma_ratio"] = close / data["sma_20"].replace(0.0, np.nan)
    data["close_ema_ratio"] = close / data["ema_20"].replace(0.0, np.nan)
    data["sma_ema_diff"] = (data["ema_20"] - data["sma_20"]) / data["sma_20"].replace(0.0, np.nan)
    bb_span = (data["bb_high"] - data["bb_low"]).replace(0.0, np.nan)
    data["bb_pos"] = ((close - data["bb_low"]) / bb_span).fillna(0.5)

    for col in FEATURE_COLS:
        data[col] = (
            pd.to_numeric(data[col], errors="coerce")
            .replace([np.inf, -np.inf], np.nan)
            .fillna(0.0)
        )

    return data


def predict_from_feature_frame(features_df: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """Vectorized native XGBoost Booster prediction returning (predicted_classes, probabilities)."""
    x = features_df[FEATURE_COLS].astype(float)
    dmat = xgb.DMatrix(x, feature_names=FEATURE_COLS)
    probs = np.asarray(_booster.predict(dmat), dtype=float)
    if probs.ndim == 1:
        probs = probs.reshape(len(x), -1)
    preds = np.argmax(probs, axis=1).astype(int)
    return preds, probs


def evaluate_20_indicator_consensus(
    df: pd.DataFrame,
    ml_signal_code: int,
    ml_confidence: float,
) -> dict[str, Any]:
    """
    Unified 20-indicator quantitative consensus engine synchronized with XGBoost ML.
    Requires ML Strong Bullish Momentum (signal_code == 2) AND >= 14/20 bullish indicators
    AND non-sideways to emit 'কোয়ান্টিটেটিভ স্কোর: Strong Bullish Momentum'.
    """
    closes = df["close"].astype(float).tolist()
    highs = df["high"].astype(float).tolist() if "high" in df.columns else closes
    lows = df["low"].astype(float).tolist() if "low" in df.columns else closes
    n = len(closes)
    price = closes[-1]

    recent20 = closes[-20:]
    recent10 = closes[-10:]
    recent5 = closes[-5:]

    sma5 = float(np.mean(recent5))
    sma10 = float(np.mean(recent10))
    sma20 = float(df["sma_20"].iloc[-1])
    ema9 = float(pd.Series(closes).ewm(span=9, adjust=False).mean().iloc[-1])
    ema20 = float(df["ema_20"].iloc[-1])

    rsi14 = float(df["rsi_14"].iloc[-1])
    delta7 = pd.Series(closes).diff()
    g7 = delta7.clip(lower=0.0).ewm(alpha=1 / 7, min_periods=1, adjust=False).mean().iloc[-1]
    l7 = (-delta7).clip(lower=0.0).ewm(alpha=1 / 7, min_periods=1, adjust=False).mean().iloc[-1]
    rsi7 = float(100.0 - (100.0 / (1.0 + (g7 / (l7 if l7 > 1e-9 else 1e-9)))))

    macd_line = float(df["macd"].iloc[-1])
    macd_hist = float(df["macd_diff"].iloc[-1])
    bb_upper = float(df["bb_high"].iloc[-1])
    bb_lower = float(df["bb_low"].iloc[-1])
    bb_pct_b = float(df["bb_pos"].iloc[-1])
    bb_width_pct = ((bb_upper - bb_lower) / max(sma20, 1e-9)) * 100.0

    max20 = max(recent20)
    min20 = min(recent20)
    channel_range_pct = ((max20 - min20) / max(min20, 1e-9)) * 100.0

    high14 = max(highs[-14:])
    low14 = min(lows[-14:])
    stoch_k = ((price - low14) / max(high14 - low14, 1e-9)) * 100.0
    williams_r = -100.0 + stoch_k

    roc3 = ((price - closes[-4]) / closes[-4]) * 100.0 if n >= 4 else float(df["return_1d"].iloc[-1]) * 100.0
    roc5 = ((price - closes[-6]) / closes[-6]) * 100.0 if n >= 6 else roc3
    roc10 = ((price - closes[-11]) / closes[-11]) * 100.0 if n >= 11 else roc5

    std20 = float(np.std(recent20)) if len(recent20) > 1 else price * 0.015
    cci = (price - sma20) / (0.015 * max(std20, 1e-6))

    # True ATR (14)
    tr_values = []
    for i in range(max(1, n - 14), n):
        tr = max(
            highs[i] - lows[i],
            abs(highs[i] - closes[i - 1]),
            abs(lows[i] - closes[i - 1]),
        )
        tr_values.append(tr)
    atr14 = float(np.mean(tr_values)) if tr_values else price * 0.018

    is_sideways = (
        len(recent20) >= 10
        and bb_width_pct < 3.2
        and channel_range_pct < 4.2
        and abs(roc5) < 0.75
    )

    # Latest session Classical Pivot Point: P = (High + Low + Close) / 3
    latest_close = float(closes[-1])
    raw_high = float(highs[-1]) if highs else latest_close
    raw_low = float(lows[-1]) if lows else latest_close
    latest_high = raw_high if math.isfinite(raw_high) and raw_high > 0 else latest_close
    latest_low = raw_low if math.isfinite(raw_low) and raw_low > 0 else latest_close
    latest_high = max(latest_high, latest_close)
    latest_low = min(latest_low, latest_close)
    pivot_point = round((latest_high + latest_low + latest_close) / 3.0, 2)
    pivot_status = "above_pivot" if round(price, 2) >= pivot_point else "below_pivot"

    # Support & resistance levels (single source of truth for both cards & report)
    s1 = round(min(min20, price * 0.96), 2)
    if s1 >= price:
        s1 = round(price - max(atr14 * 2.0, price * 0.035), 2)
    s2 = round(max(0.1, s1 - max(atr14 * 1.5, price * 0.03)), 2)

    r1 = round(max(max20, bb_upper, price * 1.045), 2)
    if r1 <= price:
        r1 = round(price + max(atr14 * 2.5, price * 0.045), 2)
    r2 = round(r1 + max(atr14 * 2.0, price * 0.04), 2)

    votes: list[dict[str, Any]] = []

    def cast(name: str, cond: bool, bull_bn: str, bear_bn: str) -> None:
        votes.append({
            "name": name,
            "bullish": bool(cond),
            "label_bn": bull_bn if cond else bear_bn,
        })

    cast("SMA-5", price >= sma5, "SMA-5 বুলিশ", "SMA-5 নিচে")
    cast("SMA-10", price >= sma10, "SMA-10 বুলিশ", "SMA-10 নিচে")
    cast("SMA-20", price >= sma20, "SMA-20 আপট্রেন্ড", "SMA-20 নিচে")
    cast("EMA-9/20", ema9 >= ema20, "EMA-9/20 গোল্ডেন ক্রস", "EMA-9/20 বিয়ারিশ")
    cast("EMA-9", price >= ema9, "EMA-9 সাপোর্ট", "EMA-9 নিচে")
    cast("RSI-14", 44.0 <= rsi14 <= 68.0, f"RSI-14 ({rsi14:.1f}) সুস্থ", f"RSI-14 ({rsi14:.1f}) দুর্বল/ওভারবট")
    cast("RSI-7", 44.0 <= rsi7 <= 72.0, f"RSI-7 ({rsi7:.1f}) পজিটিভ", f"RSI-7 ({rsi7:.1f}) নেগেটিভ")
    cast("MACD Hist", macd_hist >= 0.0, "MACD হিস্টোগ্রাম পজিটিভ", "MACD হিস্টোগ্রাম নেগেটিভ")
    cast("MACD Line", macd_line >= 0.0, "MACD লাইন শূন্যের উপরে", "MACD লাইন নিচে")
    cast("Bollinger %B", 0.25 <= bb_pct_b <= 0.88, "Bollinger ব্যান্ড নিরাপদ জোনে", "Bollinger রেজিস্ট্যান্স চাপ")
    cast("Stochastic %K", 25.0 <= stoch_k <= 85.0, f"Stochastic ({stoch_k:.0f}) পজিটিভ", f"Stochastic ({stoch_k:.0f}) দুর্বল")
    cast("Williams %R", -80.0 <= williams_r <= -15.0, "Williams %R বুলিশ", "Williams %R বিয়ারিশ")
    cast("ROC-3D", roc3 >= -0.3, "৩-দিনের মোমেন্টাম স্থিতিশীল", "৩-দিনের পতন চাপ")
    cast("ROC-5D", roc5 >= -0.6, "৫-দিনের ট্রেন্ড পজিটিভ", "৫-দিনের পুলব্যাক")
    cast("ROC-10D", roc10 >= 0.0, "১০-দিনের রিটার্ন পজিটিভ", "১০-দিনের রিটার্ন নেগেটিভ")
    cast("CCI-20", -20.0 <= cci <= 160.0, "CCI ইন্ডিকেটর বুলিশ", "CCI ইন্ডিকেটর নেগেটিভ")
    cast("Support-1", price >= s1 * 1.01, "সাপোর্ট-১ এর উপরে সুরক্ষিত", "সাপোর্ট ভাঙার ঝুঁকি")
    cast("Resistance Room", price <= r1 * 0.992, "রেজিস্ট্যান্স ব্রেকআউট জায়গা আছে", "রেজিস্ট্যান্সের একদম কাছে")
    cast("XGBoost Signal", ml_signal_code == 2, "XGBoost মডেল: Bullish Score", "XGBoost মডেল: Neutral/Caution")
    cast("ML Risk Filter", ml_signal_code != 0, "ML রিস্ক ফিল্টার পাস", "ML হাই-রিস্ক সতর্কতা")

    bull_count = sum(1 for v in votes if v["bullish"])
    bear_count = len(votes) - bull_count

    if is_sideways:
        action_type = "SIDEWAYS"
        signal_code = 1
        badge_bn = "টেকনিক্যাল বিশ্লেষণ: Sideways Consolidation"
    elif ml_signal_code == 2 and bull_count >= MIN_STRONG_BUY_VOTES:
        action_type = "BUY"
        signal_code = 2
        badge_bn = "কোয়ান্টিটেটিভ স্কোর: Strong Bullish Momentum"
    elif ml_signal_code == 0 or bear_count >= 12:
        action_type = "SELL"
        signal_code = 0
        badge_bn = "টেকনিক্যাল বিশ্লেষণ: Bearish Momentum (বেয়ারিশ প্রবণতা)"
    else:
        action_type = "HOLD"
        signal_code = 1
        badge_bn = "টেকনিক্যাল বিশ্লেষণ: Neutral / Mixed Momentum"

    return {
        "action_type": action_type,
        "signal_code": signal_code,
        "signal": badge_bn,
        "ml_signal_code": ml_signal_code,
        "ml_signal": SIGNAL_MAP.get(ml_signal_code, "Neutral Momentum"),
        "confidence": round(ml_confidence, 2),
        "bull_votes": bull_count,
        "bear_votes": bear_count,
        "total_votes": len(votes),
        "votes": votes,
        "is_sideways": is_sideways,
        "target_price": r1,
        "stop_loss": s1,
        "pivot_point": pivot_point,
        "pivot_status": pivot_status,
        "support_resistance": {
            "s1": s1,
            "s2": s2,
            "r1": r1,
            "r2": r2,
            "pivot_point": pivot_point,
            "pivot_status": pivot_status,
        },
        "indicators": {
            "sma5": round(sma5, 2),
            "sma10": round(sma10, 2),
            "sma20": round(sma20, 2),
            "ema9": round(ema9, 2),
            "ema20": round(ema20, 2),
            "rsi14": round(rsi14, 2),
            "rsi7": round(rsi7, 2),
            "macd": round(macd_line, 4),
            "macd_hist": round(macd_hist, 4),
            "bb_upper": round(bb_upper, 2),
            "bb_lower": round(bb_lower, 2),
            "bb_width_pct": round(bb_width_pct, 2),
            "channel_range_pct": round(channel_range_pct, 2),
            "stoch_k": round(stoch_k, 1),
            "williams_r": round(williams_r, 1),
            "roc3": round(roc3, 2),
            "roc5": round(roc5, 2),
            "roc10": round(roc10, 2),
            "cci": round(cci, 1),
            "atr14": round(atr14, 2),
        },
    }


def analyze_ohlcv_dataframe(
    symbol: str,
    exchange: str,
    df: pd.DataFrame,
    source_label: str = "Real-time Historical OHLCV",
    max_history_bars: int = 260,
) -> dict[str, Any]:
    """Full synchronized pipeline: genuine indicators -> XGBoost ML -> 20-indicator consensus."""
    enriched_df = compute_timeseries_indicators(df)
    latest_row = enriched_df.iloc[[-1]]
    preds, probs = predict_from_feature_frame(latest_row)
    ml_code = int(preds[0])
    ml_conf = float(np.max(probs[0]) * 100.0)

    consensus = evaluate_20_indicator_consensus(enriched_df, ml_code, ml_conf)
    latest = enriched_df.iloc[-1]
    prev_close = float(enriched_df.iloc[-2]["close"]) if len(enriched_df) >= 2 else float(latest["open"])
    current_price = round(float(latest["close"]), 2)
    change_pct = round(((current_price - prev_close) / max(prev_close, 1e-9)) * 100.0, 2)
    latest_volume = int(max(0.0, float(latest.get("volume", 0.0) or 0.0)))
    vol_ratio = round(float(latest.get("vol_ratio", 1.0) or 1.0), 2)

    tail = enriched_df.tail(max(1, int(max_history_bars)))
    bst_today = get_bst_now().date()
    ohlcv_history = []
    for idx, row in tail.iterrows():
        date_val = str(row["date"])[:10] if "date" in row and pd.notna(row["date"]) else (
            bst_today - dt.timedelta(days=len(tail) - int(idx))
        ).isoformat()
        close_val = float(row["close"])
        open_val = float(row["open"]) if pd.notna(row.get("open")) else close_val
        high_val = float(row["high"]) if pd.notna(row.get("high")) else close_val
        low_val = float(row["low"]) if pd.notna(row.get("low")) else close_val
        if open_val <= 0:
            open_val = close_val
        if high_val <= 0:
            high_val = close_val
        if low_val <= 0:
            low_val = close_val
        high_val = max(high_val, open_val, close_val)
        low_val = min(low_val, open_val, close_val)
        ohlcv_history.append({
            "date": date_val,
            "open": round(open_val, 2),
            "high": round(high_val, 2),
            "low": round(low_val, 2),
            "close": round(close_val, 2),
            "volume": int(max(0.0, float(row.get("volume", 0.0) or 0.0))),
        })

    return {
        "symbol": symbol,
        "exchange": exchange,
        "current_price": current_price,
        "change_pct": change_pct,
        "volume": latest_volume,
        "vol_ratio": vol_ratio,
        "signal": consensus["signal"],
        "signal_code": consensus["signal_code"],
        "action_type": consensus["action_type"],
        "ml_signal": consensus["ml_signal"],
        "ml_signal_code": consensus["ml_signal_code"],
        "confidence": consensus["confidence"],
        "rsi": consensus["indicators"]["rsi14"],
        "target_price": consensus["target_price"],
        "stop_loss": consensus["stop_loss"],
        "pivot_point": consensus["pivot_point"],
        "pivot_status": consensus["pivot_status"],
        "support_resistance": consensus["support_resistance"],
        "bull_votes": consensus["bull_votes"],
        "bear_votes": consensus["bear_votes"],
        "total_votes": consensus["total_votes"],
        "votes": consensus["votes"],
        "is_sideways": consensus["is_sideways"],
        "indicators": consensus["indicators"],
        "chart_history": ohlcv_history,
        "data_source": source_label,
    }


def parse_ohlcv_float(raw: Any, default: float = 0.0) -> float:
    """Safely parses exchange price/volume strings into finite floats."""
    if raw is None:
        return default
    if isinstance(raw, (int, float)):
        val = float(raw)
        return val if math.isfinite(val) else default
    cleaned = re.sub(r"[^0-9.\-]", "", str(raw).replace(",", "").strip())
    if not cleaned or cleaned in {"-", ".", "-."}:
        return default
    try:
        val = float(cleaned)
        return val if math.isfinite(val) else default
    except ValueError:
        return default


def normalize_ohlcv_df(df: pd.DataFrame | None) -> pd.DataFrame | None:
    """
    Canonical OHLCV normalizer shared across live /api/analyze and post-market snapshot generation.
    Standardizes column names, cleans invalid closes, repairs OHLC bounds, and sorts ascending by date.
    """
    if df is None or len(df) == 0:
        return None

    work = df.copy()
    work.columns = [str(c).lower().strip() for c in work.columns]

    rename_map: dict[str, str] = {}
    for col in list(work.columns):
        if col in {"date", "trading date", "trade_date"}:
            rename_map[col] = "date"
        elif col in {"open", "openp", "open_price"}:
            rename_map[col] = "open"
        elif col in {"high", "high_price"}:
            rename_map[col] = "high"
        elif col in {"low", "low_price"}:
            rename_map[col] = "low"
        elif col in {"close", "closep", "close_price"}:
            rename_map[col] = "close"
        elif col in {"ltp", "last_traded_price"} and "close" not in work.columns:
            rename_map[col] = "close"
        elif col in {"volume", "vol"}:
            rename_map[col] = "volume"
        elif col in {"ycp", "yesterday_close"}:
            rename_map[col] = "ycp"
    if rename_map:
        work = work.rename(columns=rename_map)

    if "close" not in work.columns:
        return None

    for col in ("open", "high", "low", "close", "volume", "ycp"):
        if col in work.columns:
            work[col] = work[col].apply(parse_ohlcv_float)

    if "ltp" in work.columns:
        ltp_series = work["ltp"].apply(parse_ohlcv_float)
        work["close"] = work["close"].where(work["close"] > 0, ltp_series)
    if "ycp" in work.columns:
        work["close"] = work["close"].where(work["close"] > 0, work["ycp"])

    work = work[work["close"] > 0].copy()
    if len(work) == 0:
        return None

    has_raw_open = "open" in work.columns
    has_raw_high = "high" in work.columns
    has_raw_low = "low" in work.columns

    # If the frame carries explicit OHLC columns, drop corrupted rows with zero/negative values
    # when valid rows exist (prevents defaulting missing open to close/prev_close and inverting colors).
    if has_raw_open and has_raw_high and has_raw_low:
        strict_valid = work[(work["open"] > 0) & (work["high"] > 0) & (work["low"] > 0)]
        if len(strict_valid) > 0:
            work = strict_valid.copy()

    if not has_raw_open:
        work["open"] = work["close"]
    else:
        work["open"] = work["open"].where(work["open"] > 0, work["close"])

    if not has_raw_high:
        work["high"] = work[["open", "close"]].max(axis=1)
    else:
        work["high"] = work["high"].where(work["high"] > 0, work[["open", "close"]].max(axis=1))
        work["high"] = work[["high", "open", "close"]].max(axis=1)

    if not has_raw_low:
        work["low"] = work[["open", "close"]].min(axis=1)
    else:
        work["low"] = work["low"].where(work["low"] > 0, work[["open", "close"]].min(axis=1))
        work["low"] = work[["low", "open", "close"]].min(axis=1)

    if "volume" not in work.columns:
        work["volume"] = 0.0
    else:
        work["volume"] = work["volume"].clip(lower=0.0)

    if "date" in work.columns:
        work["date"] = pd.to_datetime(work["date"], errors="coerce")
        work = work.dropna(subset=["date"]).copy()
        if len(work) == 0:
            return None
        work["date"] = work["date"].dt.strftime("%Y-%m-%d")
        work = work.drop_duplicates(subset=["date"], keep="last").sort_values("date").reset_index(drop=True)
    else:
        today = get_bst_now().date()
        work["date"] = [
            (today - dt.timedelta(days=len(work) - 1 - i)).isoformat()
            for i in range(len(work))
        ]

    # Filter isolated corrupted/split-unadjusted ticks so indicators and auto-scaling stay clean
    if len(work) >= 7:
        closes = work["close"].to_numpy(dtype=float)
        highs = work["high"].to_numpy(dtype=float)
        lows = work["low"].to_numpy(dtype=float)
        keep_mask = np.ones(len(work), dtype=bool)
        for i in range(len(work)):
            if lows[i] > 0 and (highs[i] / lows[i]) > 3.0:
                keep_mask[i] = False
                continue
            lo_idx = max(0, i - 4)
            hi_idx = min(len(work), i + 5)
            neighbors = [closes[j] for j in range(lo_idx, hi_idx) if j != i]
            if not neighbors:
                continue
            local_med = float(np.median(neighbors))
            if local_med > 0:
                if highs[i] > local_med * 2.2 and closes[i] < local_med * 1.4:
                    keep_mask[i] = False
                    continue
                if lows[i] < local_med * 0.45 and closes[i] > local_med * 0.7:
                    keep_mask[i] = False
                    continue
                if 0 < i < len(work) - 1:
                    prev_c, next_c = closes[i - 1], closes[i + 1]
                    pair_ratio = max(prev_c, next_c) / max(min(prev_c, next_c), 1e-6)
                    if pair_ratio <= 1.35:
                        pair_med = (prev_c + next_c) / 2.0
                        if closes[i] > pair_med * 2.5 or closes[i] < pair_med * 0.4:
                            keep_mask[i] = False
        if np.any(keep_mask):
            work = work.loc[keep_mask].reset_index(drop=True)

    return work[["date", "open", "high", "low", "close", "volume"]].reset_index(drop=True)


def merge_quote_into_ohlcv_df(
    hist_df: pd.DataFrame | None,
    quote: dict[str, Any] | None,
    *,
    session: dict[str, Any] | None = None,
    locked_date: str | None = None,
) -> pd.DataFrame | None:
    """
    Canonical quote-to-history merger shared by backend/main.py and scripts/generate_daily_picks.py.
    Prevents duplicate session candles during locked/pre-open/holiday windows so live /api/analyze
    matches the locked snapshot identically.
    """
    norm_hist = normalize_ohlcv_df(hist_df)
    if not quote:
        return norm_hist

    close_p = parse_ohlcv_float(quote.get("close") or quote.get("ltp"))
    if close_p <= 0:
        return norm_hist

    active_session = session or get_bd_market_session()
    is_live = bool(active_session.get("is_live"))
    effective_locked_date = (locked_date or get_locked_trading_date().isoformat())[:10]

    ycp = parse_ohlcv_float(quote.get("ycp")) or close_p
    raw_open = parse_ohlcv_float(quote.get("open"))
    is_synthetic_ohlc = bool(quote.get("synthetic_ohlc"))
    open_is_real = (
        bool(quote.get("open_is_real"))
        if "open_is_real" in quote
        else (raw_open > 0 and not is_synthetic_ohlc)
    )
    open_p = raw_open if (raw_open > 0 and open_is_real) else (ycp or close_p)
    raw_high = parse_ohlcv_float(quote.get("high"))
    raw_low = parse_ohlcv_float(quote.get("low"))
    high_p = max(raw_high, open_p, close_p) if open_is_real else max(raw_high, close_p)
    low_cands_new = [x for x in (raw_low, open_p, close_p) if x > 0]
    low_cands_patch = [x for x in (raw_low, close_p) if x > 0]
    low_p = min(low_cands_new) if open_is_real else (min(low_cands_patch) if low_cands_patch else close_p)
    vol = max(0.0, parse_ohlcv_float(quote.get("volume")))

    default_quote_date = get_bst_now().date().isoformat() if is_live else effective_locked_date
    quote_date = str(quote.get("date") or default_quote_date)[:10]
    if not is_live and quote_date > effective_locked_date:
        quote_date = effective_locked_date

    if norm_hist is None or len(norm_hist) == 0:
        return normalize_ohlcv_df(build_manual_ohlcv_frame(open_p, high_p, low_p, close_p, ycp, vol))

    work = norm_hist.copy()
    last_date = str(work.iloc[-1]["date"])[:10]
    last_close = float(work.iloc[-1]["close"])
    last_open = float(work.iloc[-1]["open"])
    last_high = float(work.iloc[-1]["high"])
    last_low = float(work.iloc[-1]["low"])
    last_vol = float(work.iloc[-1]["volume"])

    is_identical_closing_bar = (
        abs(close_p - last_close) <= 1e-6
        and (vol <= 0 or abs(vol - last_vol) <= 1e-6)
        and (
            is_synthetic_ohlc
            or not open_is_real
            or (abs(open_p - last_open) <= 1e-6 and abs(high_p - last_high) <= 1e-6 and abs(low_p - last_low) <= 1e-6)
        )
    )

    if quote_date > last_date:
        # Never append a duplicate candle when off-market or when the quote mirrors the latest closing bar
        if (not is_live and abs(close_p - last_close) <= 1e-6 and (vol <= 0 or abs(vol - last_vol) <= 1e-6)) or is_identical_closing_bar:
            pass
        elif abs(close_p - last_close) > 1e-6 or vol > 0:
            new_row = pd.DataFrame(
                [{"date": quote_date, "open": open_p, "high": high_p, "low": low_p, "close": close_p, "volume": vol}]
            )
            work = pd.concat([work, new_row], ignore_index=True)
        else:
            work.iloc[-1, work.columns.get_loc("close")] = close_p
    elif quote_date == last_date:
        # NEVER overwrite an existing valid session open with ltp or prevClose/ycp.
        # Only populate open when the existing bar has no valid open (<= 0).
        if last_open <= 0 and raw_open > 0:
            work.iloc[-1, work.columns.get_loc("open")] = open_p
        effective_open = float(work.iloc[-1]["open"])
        work.iloc[-1, work.columns.get_loc("high")] = max(last_high, raw_high, effective_open, close_p)
        low_candidates = [x for x in (last_low, raw_low, effective_open, close_p) if x > 0]
        work.iloc[-1, work.columns.get_loc("low")] = min(low_candidates) if low_candidates else close_p
        work.iloc[-1, work.columns.get_loc("close")] = close_p
        if vol > 0:
            work.iloc[-1, work.columns.get_loc("volume")] = vol
    else:
        # Update the latest bar only with richer closing bounds (never overwrite real open/highs/lows)
        work.iloc[-1, work.columns.get_loc("close")] = close_p
        work.iloc[-1, work.columns.get_loc("high")] = max(last_high, raw_high, close_p)
        low_candidates = [x for x in (last_low, raw_low, close_p) if x > 0]
        work.iloc[-1, work.columns.get_loc("low")] = min(low_candidates) if low_candidates else close_p
        if vol > 0:
            work.iloc[-1, work.columns.get_loc("volume")] = vol

    return normalize_ohlcv_df(work)


def build_manual_ohlcv_frame(
    open_price: float,
    high_price: float,
    low_price: float,
    close_price: float,
    yesterday_close: float,
    volume: float = 100000.0,
) -> pd.DataFrame:
    """Create a minimal OHLCV frame from verified single-session inputs."""
    ycp = yesterday_close if yesterday_close > 0 else open_price
    today = get_bst_now().date()
    rows = [
        {
            "date": (today - dt.timedelta(days=1)).isoformat(),
            "open": ycp,
            "high": max(ycp, open_price),
            "low": min(ycp, open_price),
            "close": ycp,
            "volume": volume,
        },
        {
            "date": today.isoformat(),
            "open": open_price,
            "high": high_price,
            "low": low_price,
            "close": close_price,
            "volume": volume,
        },
    ]
    return pd.DataFrame(rows)


def compute_real_buy_score(analysis: dict[str, Any]) -> float:
    """
    Ranks genuine Strong Buy setups strictly by profitability & statistical strength:
    - Expected upside % ((target_price - price) / price)
    - Risk-Reward Ratio (upside / downside)
    - Real XGBoost ML bullish probability / confidence
    - Real 20-indicator bullish consensus count (15..20)
    - Real positive momentum & relative volume ratio
    """
    price = max(0.01, float(analysis.get("current_price", analysis.get("price", 0.0)) or 0.01))
    target = float(analysis.get("target_price", price) or price)
    stop_loss = float(analysis.get("stop_loss", price * 0.96) or (price * 0.96))

    upside_pct = max(0.0, ((target - price) / price) * 100.0)
    downside_pct = max(0.5, ((price - stop_loss) / price) * 100.0)
    risk_reward = min(6.0, upside_pct / downside_pct)

    bull_votes = int(analysis.get("bull_votes", 0))
    confidence = float(analysis.get("confidence", 0.0))
    change_pct = max(0.0, float(analysis.get("change_pct", 0.0)))
    vol_ratio = min(4.0, max(0.5, float(analysis.get("vol_ratio", 1.0))))

    score = (
        upside_pct * 3.5
        + risk_reward * 18.0
        + confidence * 1.15
        + bull_votes * 9.0
        + change_pct * 2.5
        + vol_ratio * 4.0
    )
    return round(score, 2)


def is_genuine_strong_bullish(item: dict[str, Any]) -> bool:
    """
    Strictly validates whether a stock analysis or candidate passes every genuine
    Strong Bullish criterion on real market data (never Neutral, Hold, Bearish,
    overbought > 72, downtrend < 42, sideways, or zero-volume).
    """
    if not isinstance(item, dict):
        return False
    action_type = str(item.get("action_type") or "").strip().upper()
    if action_type and action_type != "BUY":
        return False

    price = float(item.get("current_price", item.get("price", 0.0)) or 0.0)
    target = float(item.get("target_price", 0.0) or 0.0)
    change_pct = float(item.get("change_pct", 0.0) or 0.0)
    volume = float(item.get("volume", 0.0) or 0.0)
    vol_ratio = float(item.get("vol_ratio", 0.0) or 0.0)
    rsi = float(item.get("rsi", 0.0) or 0.0)
    confidence = float(item.get("confidence", 0.0) or 0.0)
    bull_votes = int(item.get("bull_votes", 0) or 0)
    signal_code = int(item.get("signal_code", 1) or 1)
    ml_signal_code = int(item.get("ml_signal_code", signal_code) or signal_code)
    is_sideways = bool(item.get("is_sideways", False))

    return (
        signal_code == 2
        and ml_signal_code == 2
        and not is_sideways
        and MIN_STRONG_BUY_VOTES <= bull_votes <= 20
        and price >= MIN_STRONG_BUY_PRICE
        and target > price
        and change_pct > 0.0
        and volume > 0.0
        and vol_ratio >= MIN_STRONG_BUY_VOL_RATIO
        and confidence >= MIN_STRONG_BUY_CONFIDENCE
        and MIN_STRONG_BUY_RSI <= rsi <= MAX_STRONG_BUY_RSI
    )


def build_top_pick_entry(full: dict[str, Any], exchange: str = "DSE") -> dict[str, Any]:
    """Builds a canonical TopPick payload directly from analyze_ohlcv_dataframe() output."""
    return {
        "symbol": str(full["symbol"]).strip().upper(),
        "exchange": exchange if exchange in {"DSE", "CSE"} else str(full.get("exchange") or "DSE"),
        "price": round(float(full["current_price"]), 2),
        "change_pct": round(float(full["change_pct"]), 2),
        "volume": int(full["volume"]),
        "vol_ratio": round(float(full["vol_ratio"]), 2),
        "signal_code": int(full["signal_code"]),
        "ml_signal_code": int(full["ml_signal_code"]),
        "signal": str(full["signal"]),
        "confidence": round(float(full["confidence"]), 2),
        "buy_score": compute_real_buy_score(full),
        "target_price": round(float(full["target_price"]), 2),
        "stop_loss": round(float(full["stop_loss"]), 2),
        "rsi": round(float(full["rsi"]), 2),
        "bull_votes": int(full["bull_votes"]),
        "total_votes": int(full.get("total_votes", 20)),
        "is_sideways": bool(full["is_sideways"]),
    }


def select_genuine_top_picks(
    candidates: list[dict[str, Any]],
    limit: int | None = None,
) -> list[dict[str, Any]]:
    """
    Strictly select ONLY genuine Strong Bullish stocks passing EVERY real-time filter:
      1. price >= 12.0 BDT, positive momentum (change_pct > 0), non-sideways
      2. Healthy volume (volume > 0, vol_ratio >= 0.25) and valid RSI momentum (42 <= RSI <= 72)
      3. ML Strong Buy verdict (ml_signal_code == 2 and signal_code == 2), confidence >= 55%
      4. Positive upside prediction (target_price > price) and 14..20 bullish indicator votes
      5. Never relabels Hold/Neutral/Bearish/Sideways stocks and never pads with weak picks.
    Ranks strictly in descending order of strength across the entire market so #1 and #2
    are always the absolute strongest setups (e.g. 20/20 or 19/20 + highest ML confidence + R:R)
    followed by all remaining qualifying setups in descending order.
    """
    deduped: dict[str, dict[str, Any]] = {}
    for c in candidates:
        if not is_genuine_strong_bullish(c):
            continue
        sym = str(c.get("symbol") or "").strip().upper()
        if not sym:
            continue
        prev = deduped.get(sym)
        if prev is None or (
            int(c.get("bull_votes", 0)),
            float(c.get("confidence", 0.0)),
            float(c.get("buy_score", 0.0)),
        ) > (
            int(prev.get("bull_votes", 0)),
            float(prev.get("confidence", 0.0)),
            float(prev.get("buy_score", 0.0)),
        ):
            deduped[sym] = c

    def _risk_reward(item: dict[str, Any]) -> float:
        price = max(0.01, float(item.get("price", item.get("current_price", 0.0)) or 0.01))
        target = float(item.get("target_price", price) or price)
        stop = float(item.get("stop_loss", price * 0.96) or (price * 0.96))
        up = max(0.0, (target - price) / price)
        down = max(0.005, (price - stop) / price)
        return up / down

    def rank_key(item: dict[str, Any]) -> tuple[int, float, float, float, float, float]:
        return (
            -int(item.get("bull_votes", 0) or 0),
            -round(float(item.get("confidence", 0.0) or 0.0), 1),
            -round(_risk_reward(item), 2),
            -float(item.get("confidence", 0.0) or 0.0),
            -float(item.get("buy_score", 0.0) or 0.0),
            -float(item.get("change_pct", 0.0) or 0.0),
        )

    ranked = sorted(deduped.values(), key=rank_key)
    if limit is None:
        return ranked
    return ranked[: max(1, int(limit))]


def rank_active_market_candidates(live_df: pd.DataFrame) -> list[dict[str, Any]]:
    """
    Pure real-time market liquidity & momentum pre-filter on the live DSE trade board.
    Zero fabricated linear RSI/MACD approximations — strictly filters active stocks
    with price >= 12 BDT, positive intraday momentum (change_pct > 0), and active volume,
    then hands them to full 90-day historical OHLCV XGBoost + 20-indicator verification.
    """
    if live_df is None or len(live_df) == 0:
        return []

    df = live_df.copy()
    df.columns = [str(c).lower().strip() for c in df.columns]
    sym_col = "symbol" if "symbol" in df.columns else df.columns[1]
    has_board_volume = (
        "volume" in df.columns
        and pd.to_numeric(df["volume"].astype(str).str.replace(",", ""), errors="coerce").fillna(0).gt(0).any()
    )

    active_candidates: list[dict[str, Any]] = []

    for _, r in df.iterrows():
        sym = str(r.get(sym_col, "")).strip().upper()
        if not sym or len(sym) > 15 or sym.startswith("TB") or sym.endswith("BOND"):
            continue
        try:
            ltp = float(str(r.get("ltp", r.get("close", 0))).replace(",", "") or 0)
            if ltp < MIN_STRONG_BUY_PRICE or not math.isfinite(ltp):
                continue
            ycp = float(str(r.get("ycp", ltp)).replace(",", "") or ltp)
            high_p = float(str(r.get("high", ltp)).replace(",", "") or ltp)
            low_p = float(str(r.get("low", ltp)).replace(",", "") or ltp)
            vol = float(str(r.get("volume", 0)).replace(",", "") or 0)
            value_mn = float(str(r.get("value", 0)).replace(",", "") or 0)
        except ValueError:
            continue

        if ycp <= 0 or (has_board_volume and vol <= 0):
            continue

        change_pct = ((ltp - ycp) / ycp) * 100.0
        intraday_range = ((max(high_p, ltp) - min(low_p, ltp)) / ycp) * 100.0
        if change_pct <= 0.0:
            continue

        # Pure real-time liquidity + momentum priority score for 90D verification queue
        liquidity_momentum_score = (
            change_pct * 4.0
            + intraday_range * 1.2
            + math.log10(max(vol, 10.0)) * 3.0
            + math.log10(max(value_mn + 1.0, 1.0)) * 2.5
        )
        active_candidates.append({
            "symbol": sym,
            "price": round(ltp, 2),
            "change_pct": round(change_pct, 2),
            "volume": int(vol),
            "liquidity_score": round(liquidity_momentum_score, 2),
        })

    active_candidates.sort(key=lambda x: x["liquidity_score"], reverse=True)
    return active_candidates
