"""
MukiSoft AI — Post-Market Top-80 Static Edge Pre-Warmer (2:45 PM BST).
Pre-computes full closing OHLCV + 20-indicator consensus + Classical Pivot Point (P)
snapshots for the top 80 most-traded DSE/CSE tickers into static edge JSON
(`public/data/post_market_top80.json` and `dist/data/post_market_top80.json` when present)
so popular tickers load instantaneously (< 200ms) from CDN during closed-market hours.
"""

from __future__ import annotations

import concurrent.futures
import datetime as dt
import json
import os
import sys
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR / "backend"))
sys.path.insert(0, str(ROOT_DIR / "scripts"))

os.environ.setdefault("BDSHARE_SOURCE", "new")

from market_schedule import (  # noqa: E402
    get_bd_market_session,
    get_bst_now,
    get_locked_trading_date,
)
from generate_daily_picks import (  # noqa: E402
    HAS_LOCAL_ML_STACK,
    ML_ANALYSIS_CACHE_PATH,
    SYMBOL_REGEX,
    _analyze_single_symbol,
    _atomic_write_json,
    _fetch_live_render_analysis,
    _parse_float,
    _run_with_retries,
    build_bangla_quantitative_summary,
    fetch_closing_indices_and_home_board,
    fetch_cse_closing_board,
    fetch_dse_legacy_board,
    fetch_dse_live_json_board,
)

if HAS_LOCAL_ML_STACK:
    import pandas as pd
    from bdshare import get_current_trade_data
    from quant_engine import (
        analyze_ohlcv_dataframe,
        build_manual_ohlcv_frame,
    )
else:
    pd = None  # type: ignore[assignment]

PUBLIC_DATA_PATH = ROOT_DIR / "public" / "data" / "post_market_top80.json"
DIST_DATA_PATH = ROOT_DIR / "dist" / "data" / "post_market_top80.json"
FRONTEND_DIST_DATA_PATH = ROOT_DIR / "frontend" / "dist" / "data" / "post_market_top80.json"

TOP_N_TICKERS = 80
EDGE_HISTORY_BARS = 180

# High-interest DSE/CSE flagship tickers guaranteed priority alongside top-volume movers
FLAGSHIP_TICKERS: tuple[str, ...] = (
    "UPGDCL",
    "REPUBLIC",
    "PRIMEBANK",
    "GP",
    "SQURPHARMA",
    "BRACBANK",
    "ROBI",
    "WALTONHIL",
    "BATBC",
    "CITYBANK",
    "EBL",
    "BXPHARMA",
    "RENATA",
    "LHB",
    "BSC",
    "MARICO",
    "OLYMPIC",
    "IDLC",
    "PUBALIBANK",
    "JAMUNAOIL",
    "MPETROLEUM",
    "PADMAOIL",
    "SUMITPOWER",
    "POWERGRID",
    "TITASGAS",
    "BEACONPHAR",
    "IBNSINA",
    "ORIONPHARM",
    "ACI",
    "BSRMSTEEL",
    "GPHISPAT",
    "DUTCHBANGL",
    "TRUSTBANK",
    "UCB",
    "MTB",
    "BANKASIA",
    "LANKABAFIN",
    "HEIDELBCEM",
    "SQUARETEXT",
    "MALEKSPIN",
    "ENVOYTEX",
    "GENEXIL",
    "AGNISYSL",
    "DELTALIFE",
    "GREENDELT",
    "UNIQUEHRL",
    "SEAPEARL",
    "UNILEVERCL",
    "LOVELLO",
    "INTRACO",
)


def _compact_edge_entry(full: dict[str, Any], session: dict[str, Any]) -> dict[str, Any]:
    """Ensures Classical Pivot Point fields and keeps chart_history compact for fast CDN delivery."""
    entry = {k: v for k, v in full.items() if k not in {"quota", "_cached_ts"}}
    history = entry.get("chart_history") or []
    if isinstance(history, list) and len(history) > EDGE_HISTORY_BARS:
        entry["chart_history"] = history[-EDGE_HISTORY_BARS:]

    price = round(float(entry.get("current_price") or 0.0), 2)
    sr = dict(entry.get("support_resistance") or {})
    raw_pivot = entry.get("pivot_point", sr.get("pivot_point"))
    if isinstance(raw_pivot, (int, float)) and raw_pivot > 0:
        pivot_point = round(float(raw_pivot), 2)
    else:
        latest = entry["chart_history"][-1] if entry.get("chart_history") else {}
        c_val = float(latest.get("close") or price)
        h_val = max(float(latest.get("high") or c_val), c_val)
        l_val = min(float(latest.get("low") or c_val), c_val)
        pivot_point = round((h_val + l_val + c_val) / 3.0, 2) if c_val > 0 else price

    pivot_status = "above_pivot" if price >= pivot_point else "below_pivot"
    sr["pivot_point"] = pivot_point
    sr["pivot_status"] = pivot_status
    entry["pivot_point"] = pivot_point
    entry["pivot_status"] = pivot_status
    entry["support_resistance"] = sr
    entry["session"] = session
    entry["is_stale"] = False
    return entry


def _select_top_80_symbols(
    board_map: dict[str, dict[str, Any]],
    cse_board: dict[str, dict[str, Any]],
) -> list[str]:
    """Selects top 80 most-traded tickers by closing volume/turnover plus flagship tickers."""
    volume_scores: dict[str, float] = {}
    for sym, q in board_map.items():
        price = _parse_float(q.get("close"))
        vol = _parse_float(q.get("volume"))
        val = _parse_float(q.get("value"))
        if price > 0:
            turnover = val if val > 0 else (price * vol)
            volume_scores[sym] = turnover + vol * 0.01

    for sym, q in cse_board.items():
        price = _parse_float(q.get("close"))
        vol = _parse_float(q.get("volume"))
        if price > 0 and vol > 0:
            volume_scores[sym] = max(volume_scores.get(sym, 0.0), price * vol)

    ranked_by_activity = sorted(volume_scores.keys(), key=lambda s: volume_scores[s], reverse=True)

    selected: list[str] = []
    seen: set[str] = set()
    # Reserve up to 35 slots for top flagship stocks that traded or exist on board, then fill remaining up to 80 by top volume
    for sym in FLAGSHIP_TICKERS:
        if sym in seen:
            continue
        if not board_map or sym in board_map or sym in cse_board:
            seen.add(sym)
            selected.append(sym)
        if len(selected) >= TOP_N_TICKERS:
            return selected

    for sym in ranked_by_activity:
        if sym in seen:
            continue
        seen.add(sym)
        selected.append(sym)
        if len(selected) >= TOP_N_TICKERS:
            break

    return selected[:TOP_N_TICKERS]


def _write_edge_outputs(payload: dict[str, Any]) -> None:
    _atomic_write_json(PUBLIC_DATA_PATH, payload, compact=True)
    if DIST_DATA_PATH.parent.parent.exists():
        _atomic_write_json(DIST_DATA_PATH, payload, compact=True)
    if FRONTEND_DIST_DATA_PATH.parent.parent.exists():
        _atomic_write_json(FRONTEND_DIST_DATA_PATH, payload, compact=True)


def build_top80_from_local_ml_stack() -> int:
    now_bst = get_bst_now()
    session = get_bd_market_session(now_bst)
    generated_at_bst = now_bst.strftime("%d %b %Y, %I:%M %p")
    trading_date = get_locked_trading_date(now_bst).isoformat()

    print(f"[sync_post_market_ml] Starting Top-80 post-market sync at {generated_at_bst} BST ({trading_date})...")

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pre_exec:
        idx_fut = pre_exec.submit(fetch_closing_indices_and_home_board)
        cse_fut = pre_exec.submit(fetch_cse_closing_board)
        _indices, home_board_df = idx_fut.result()
        cse_board = cse_fut.result()

    live_df: Any = _run_with_retries(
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
            val = _parse_float(row.get("value"))
            prev_entry = board_map.get(sym)
            if prev_entry and prev_entry.get("volume", 0) > 0 and vol <= 0:
                continue
            board_map[sym] = {
                "open": opn,
                "high": max(_parse_float(row.get("high")), opn, ltp),
                "low": min(_parse_float(row.get("low")) or ltp, opn, ltp),
                "close": ltp,
                "ycp": ycp,
                "volume": vol,
                "value": val,
            }

    if len(board_map) < 200:
        for fallback_board in (fetch_dse_live_json_board(), fetch_dse_legacy_board()):
            for sym, row_q in fallback_board.items():
                if sym not in board_map or (board_map[sym].get("volume", 0) <= 0 and row_q.get("volume", 0) > 0):
                    board_map[sym] = row_q

    top80_symbols = _select_top_80_symbols(board_map, cse_board)
    print(f"[sync_post_market_ml] Selected {len(top80_symbols)} most-traded DSE/CSE symbols...")

    # Reuse existing same-day ml_analysis_cache.json entries if already computed in the same cycle
    existing_same_day: dict[str, dict[str, Any]] = {}
    if ML_ANALYSIS_CACHE_PATH.exists():
        try:
            ml_raw = json.loads(ML_ANALYSIS_CACHE_PATH.read_text(encoding="utf-8"))
            if isinstance(ml_raw, dict) and str(ml_raw.get("trading_date") or "")[:10] == trading_date:
                raw_analyses = ml_raw.get("analyses") or {}
                if isinstance(raw_analyses, dict):
                    existing_same_day = raw_analyses
        except Exception:
            existing_same_day = {}

    end_date = now_bst.date()
    start_date = end_date - dt.timedelta(days=115)
    analyses_out: dict[str, dict[str, Any]] = {}
    symbols_to_compute: list[str] = []

    for sym in top80_symbols:
        dse_cached = existing_same_day.get(f"DSE:{sym}")
        if isinstance(dse_cached, dict) and _parse_float(dse_cached.get("current_price")) > 0:
            analyses_out[f"DSE:{sym}"] = _compact_edge_entry(dse_cached, session)
            cse_cached = existing_same_day.get(f"CSE:{sym}")
            if isinstance(cse_cached, dict) and _parse_float(cse_cached.get("current_price")) > 0:
                analyses_out[f"CSE:{sym}"] = _compact_edge_entry(cse_cached, session)
        else:
            symbols_to_compute.append(sym)

    if symbols_to_compute:
        print(f"[sync_post_market_ml] Computing fresh ML + Pivot snapshots for {len(symbols_to_compute)} DSE symbols...")
        with concurrent.futures.ThreadPoolExecutor(max_workers=12) as executor:
            futures = [
                executor.submit(_analyze_single_symbol, sym, str(start_date), str(end_date), board_map, trading_date)
                for sym in symbols_to_compute
            ]
            for fut in concurrent.futures.as_completed(futures):
                sym, full, _has_90d = fut.result()
                if not full:
                    continue
                analyses_out[f"DSE:{sym}"] = _compact_edge_entry(full, session)

    # Sync CSE entries for all Top-80 symbols (live CSE closing bar if traded, else DSE-CSE parity)
    for sym in top80_symbols:
        if f"CSE:{sym}" in analyses_out:
            continue
        base_dse = analyses_out.get(f"DSE:{sym}")
        cse_q = cse_board.get(sym)
        has_fresh_cse = bool(cse_q and float(cse_q.get("volume") or 0) > 0 and float(cse_q.get("close") or 0) > 0)

        if not has_fresh_cse and base_dse:
            cse_parity = {
                **base_dse,
                "exchange": "CSE",
                "data_source": "Official DSE-CSE Parity Closing Feed (XGBoost + 20 Indicators)",
            }
            cse_parity["ai_analysis_bn"] = build_bangla_quantitative_summary(cse_parity)
            analyses_out[f"CSE:{sym}"] = _compact_edge_entry(cse_parity, session)
        elif cse_q and float(cse_q.get("close") or 0) > 0:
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
            analyses_out[f"CSE:{sym}"] = _compact_edge_entry(cse_full, session)

    if not analyses_out:
        print("[sync_post_market_ml] Warning: zero analyses produced; preserving previous static edge JSON.")
        return 1

    payload = {
        "schema_version": 1,
        "generated_at_bst": generated_at_bst,
        "trading_date": trading_date,
        "top_symbols": top80_symbols,
        "count": len(analyses_out),
        "analyses": analyses_out,
    }
    _write_edge_outputs(payload)
    print(f"[sync_post_market_ml] Saved {len(analyses_out)} Top-80 DSE/CSE snapshots to {PUBLIC_DATA_PATH}")
    return 0


def build_top80_from_remote_render() -> int:
    now_bst = get_bst_now()
    session = get_bd_market_session(now_bst)
    generated_at_bst = now_bst.strftime("%d %b %Y, %I:%M %p")
    trading_date = get_locked_trading_date(now_bst).isoformat()

    top80_symbols = list(FLAGSHIP_TICKERS[:TOP_N_TICKERS])
    analyses_out: dict[str, dict[str, Any]] = {}

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as executor:
        futures = [executor.submit(_fetch_live_render_analysis, sym, session) for sym in top80_symbols]
        for fut in concurrent.futures.as_completed(futures):
            sym, payload = fut.result()
            if payload:
                analyses_out[f"DSE:{sym}"] = _compact_edge_entry(payload, session)

    if not analyses_out:
        return 1

    edge_payload = {
        "schema_version": 1,
        "generated_at_bst": generated_at_bst,
        "trading_date": trading_date,
        "top_symbols": sorted({k.split(":", 1)[1] for k in analyses_out}),
        "count": len(analyses_out),
        "analyses": analyses_out,
    }
    _write_edge_outputs(edge_payload)
    print(f"[sync_post_market_ml] Remote fallback saved {len(analyses_out)} snapshots to {PUBLIC_DATA_PATH}")
    return 0


def main() -> int:
    if HAS_LOCAL_ML_STACK:
        return build_top80_from_local_ml_stack()
    return build_top80_from_remote_render()


if __name__ == "__main__":
    raise SystemExit(main())
