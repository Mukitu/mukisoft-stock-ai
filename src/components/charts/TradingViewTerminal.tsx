import { useEffect, useRef } from 'react';
import {
  ColorType,
  CrosshairMode,
  TickMarkType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from 'lightweight-charts';
import type { OhlcvPoint, TerminalTimeframe } from '../../types/market';
import { MARKET_TIMEZONE } from '../../config/marketSchedule';
import { computeProChartIndicators } from '../../utils/quantConsensus';

export interface TerminalIndicatorToggles {
  sma: boolean;
  ema: boolean;
  bb: boolean;
  vol: boolean;
  rsi: boolean;
}

const DHAKA_CROSSHAIR_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: MARKET_TIMEZONE,
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const DHAKA_TIME_TICK_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: MARKET_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const DHAKA_DAY_TICK_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: MARKET_TIMEZONE,
  day: '2-digit',
  month: 'short',
});

const BUSINESS_DAY_CROSSHAIR_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: '2-digit',
  month: 'short',
  year: '2-digit',
});

function toChartTime(dateStr: string): Time {
  if (dateStr.includes('T')) {
    const ms = Date.parse(dateStr);
    if (Number.isFinite(ms)) {
      return Math.floor(ms / 1000) as Time;
    }
  }
  return dateStr.slice(0, 10) as Time;
}

function formatCrosshairTime(time: Time): string {
  if (typeof time === 'number') {
    return `${DHAKA_CROSSHAIR_FMT.format(new Date(time * 1000))} BST`;
  }
  if (typeof time === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(time)) {
    const [y, m, d] = time.split('-').map(Number);
    return BUSINESS_DAY_CROSSHAIR_FMT.format(new Date(Date.UTC(y, (m || 1) - 1, d || 1)));
  }
  return String(time);
}

function formatAxisTickMark(time: Time, tickMarkType: TickMarkType): string | null {
  if (typeof time === 'number') {
    const dt = new Date(time * 1000);
    if (
      tickMarkType === TickMarkType.Year ||
      tickMarkType === TickMarkType.Month ||
      tickMarkType === TickMarkType.DayOfMonth
    ) {
      return DHAKA_DAY_TICK_FMT.format(dt);
    }
    return DHAKA_TIME_TICK_FMT.format(dt);
  }
  return null;
}

export function TradingViewTerminal({
  ohlcv,
  toggles,
  timeframe,
  symbol,
  resetSignal,
}: {
  ohlcv: OhlcvPoint[];
  toggles: TerminalIndicatorToggles;
  timeframe: TerminalTimeframe;
  symbol: string;
  resetSignal: number;
}) {
  const mainRef = useRef<HTMLDivElement | null>(null);
  const rsiRef = useRef<HTMLDivElement | null>(null);

  const mainChartRef = useRef<IChartApi | null>(null);
  const rsiChartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<{
    candles?: ISeriesApi<'Candlestick'>;
    volume?: ISeriesApi<'Histogram'>;
    sma?: ISeriesApi<'Line'>;
    ema?: ISeriesApi<'Line'>;
    bbUpper?: ISeriesApi<'Line'>;
    bbLower?: ISeriesApi<'Line'>;
    rsi?: ISeriesApi<'Line'>;
  }>({});

  // Initialize charts once & attach ResizeObserver for clean teardown
  useEffect(() => {
    const mainEl = mainRef.current;
    const rsiEl = rsiRef.current;
    if (!mainEl || !rsiEl) return;

    const mainChart = createChart(mainEl, {
      width: Math.max(300, mainEl.clientWidth || 600),
      height: 420,
      layout: {
        background: { type: ColorType.Solid, color: '#FFFFFF' },
        textColor: '#334155',
        fontFamily: 'IBM Plex Mono, monospace',
      },
      grid: {
        vertLines: { color: '#F1F5F9' },
        horzLines: { color: '#F1F5F9' },
      },
      localization: {
        timeFormatter: formatCrosshairTime,
      },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#CBD5E1' },
      timeScale: {
        borderColor: '#CBD5E1',
        timeVisible: timeframe === '1m',
        secondsVisible: false,
        tickMarkFormatter: formatAxisTickMark,
      },
    });

    const candles = mainChart.addCandlestickSeries({
      upColor: '#16A34A',
      downColor: '#DC2626',
      borderUpColor: '#16A34A',
      borderDownColor: '#DC2626',
      wickUpColor: '#16A34A',
      wickDownColor: '#DC2626',
    });

    const volume = mainChart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: '',
      visible: toggles.vol,
    });
    mainChart.priceScale('').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });

    const sma = mainChart.addLineSeries({
      color: '#D97706',
      lineWidth: 2,
      title: 'SMA 20',
      visible: toggles.sma,
    });
    const ema = mainChart.addLineSeries({
      color: '#0284C7',
      lineWidth: 2,
      title: 'EMA 20',
      visible: toggles.ema,
    });
    const bbUpper = mainChart.addLineSeries({
      color: 'rgba(126, 34, 206, 0.65)',
      lineWidth: 1,
      lineStyle: 2,
      title: 'BB Upper',
      visible: toggles.bb,
    });
    const bbLower = mainChart.addLineSeries({
      color: 'rgba(126, 34, 206, 0.65)',
      lineWidth: 1,
      lineStyle: 2,
      title: 'BB Lower',
      visible: toggles.bb,
    });

    const rsiChart = createChart(rsiEl, {
      width: Math.max(300, rsiEl.clientWidth || 600),
      height: 150,
      layout: {
        background: { type: ColorType.Solid, color: '#FFFFFF' },
        textColor: '#334155',
        fontFamily: 'IBM Plex Mono, monospace',
      },
      grid: {
        vertLines: { color: '#F1F5F9' },
        horzLines: { color: '#F1F5F9' },
      },
      localization: {
        timeFormatter: formatCrosshairTime,
      },
      rightPriceScale: { borderColor: '#CBD5E1' },
      timeScale: { visible: false },
    });

    const rsi = rsiChart.addLineSeries({ color: '#16A34A', lineWidth: 2, title: 'RSI (14)' });
    rsi.createPriceLine({ price: 70, color: '#DC2626', lineWidth: 1, lineStyle: 2, title: '70 Overbought' });
    rsi.createPriceLine({ price: 30, color: '#1D4ED8', lineWidth: 1, lineStyle: 2, title: '30 Oversold' });

    const handleRangeSync = (range: ReturnType<ReturnType<IChartApi['timeScale']>['getVisibleLogicalRange']>) => {
      if (range) {
        rsiChart.timeScale().setVisibleLogicalRange(range);
      }
    };
    mainChart.timeScale().subscribeVisibleLogicalRangeChange(handleRangeSync);

    const resizeObserver = new ResizeObserver(() => {
      if (mainEl.clientWidth > 0) {
        mainChart.applyOptions({ width: mainEl.clientWidth });
      }
      if (rsiEl.clientWidth > 0) {
        rsiChart.applyOptions({ width: rsiEl.clientWidth });
      }
    });
    resizeObserver.observe(mainEl);
    resizeObserver.observe(rsiEl);

    mainChartRef.current = mainChart;
    rsiChartRef.current = rsiChart;
    seriesRef.current = { candles, volume, sma, ema, bbUpper, bbLower, rsi };

    return () => {
      resizeObserver.disconnect();
      mainChart.timeScale().unsubscribeVisibleLogicalRangeChange(handleRangeSync);
      mainChart.remove();
      rsiChart.remove();
      mainChartRef.current = null;
      rsiChartRef.current = null;
      seriesRef.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update time axis granularity cleanly when switching between 1m / 1D / 1W
  useEffect(() => {
    mainChartRef.current?.timeScale().applyOptions({
      timeVisible: timeframe === '1m',
      secondsVisible: false,
    });
  }, [timeframe]);

  // Push OHLCV and genuinely calculated 20-period & 14-period indicators into chart series
  useEffect(() => {
    const s = seriesRef.current;
    if (!s.candles || !ohlcv.length) return;

    // Deduplicate and sort strictly ascending by timestamp/date for lightweight-charts
    const byDate = new Map<string, OhlcvPoint>();
    for (const pt of ohlcv) {
      if (
        pt &&
        pt.date &&
        Number.isFinite(pt.open) &&
        Number.isFinite(pt.high) &&
        Number.isFinite(pt.low) &&
        Number.isFinite(pt.close) &&
        pt.close > 0
      ) {
        byDate.set(pt.date, pt);
      }
    }
    const sorted = Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
    if (sorted.length === 0) return;

    const candleData = sorted.map((d) => ({
      time: toChartTime(d.date),
      open: d.open,
      high: d.high,
      low: d.low,
      close: d.close,
    }));

    const volumeData = sorted.map((d) => ({
      time: toChartTime(d.date),
      value: d.volume,
      color: d.close >= d.open ? 'rgba(22, 163, 74, 0.35)' : 'rgba(220, 38, 38, 0.35)',
    }));

    const inds = computeProChartIndicators(sorted);

    s.candles.setData(candleData);
    s.volume?.setData(volumeData);
    s.sma?.setData(inds.sma20.map((p) => ({ time: toChartTime(p.time), value: p.value })));
    s.ema?.setData(inds.ema20.map((p) => ({ time: toChartTime(p.time), value: p.value })));
    s.bbUpper?.setData(inds.bbUpper.map((p) => ({ time: toChartTime(p.time), value: p.value })));
    s.bbLower?.setData(inds.bbLower.map((p) => ({ time: toChartTime(p.time), value: p.value })));
    s.rsi?.setData(inds.rsi14.map((p) => ({ time: toChartTime(p.time), value: p.value })));

    mainChartRef.current?.timeScale().fitContent();
    rsiChartRef.current?.timeScale().fitContent();

    const rafId = window.requestAnimationFrame(() => {
      mainChartRef.current?.timeScale().fitContent();
      rsiChartRef.current?.timeScale().fitContent();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [ohlcv, timeframe, symbol]);

  // Toggle visibility without destroying series
  useEffect(() => {
    const s = seriesRef.current;
    s.sma?.applyOptions({ visible: toggles.sma });
    s.ema?.applyOptions({ visible: toggles.ema });
    s.bbUpper?.applyOptions({ visible: toggles.bb });
    s.bbLower?.applyOptions({ visible: toggles.bb });
    s.volume?.applyOptions({ visible: toggles.vol });

    if (toggles.rsi) {
      const rafId = window.requestAnimationFrame(() => {
        const rsiEl = rsiRef.current;
        if (rsiEl && rsiEl.clientWidth > 0) {
          rsiChartRef.current?.applyOptions({ width: rsiEl.clientWidth });
        }
        const mainRange = mainChartRef.current?.timeScale().getVisibleLogicalRange();
        if (mainRange) {
          rsiChartRef.current?.timeScale().setVisibleLogicalRange(mainRange);
        } else {
          rsiChartRef.current?.timeScale().fitContent();
        }
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [toggles]);

  // Reset zoom on explicit user click
  useEffect(() => {
    if (resetSignal > 0) {
      mainChartRef.current?.timeScale().fitContent();
      rsiChartRef.current?.timeScale().fitContent();
    }
  }, [resetSignal]);

  return (
    <div className="space-y-3">
      <div
        ref={mainRef}
        className="w-full h-[420px] rounded-xl overflow-hidden border border-slate-200 bg-white"
      />
      <div className={toggles.rsi ? 'block pt-1' : 'hidden'}>
        <div className="text-xs font-semibold text-slate-600 mb-1.5 px-1">
          RSI (14) Momentum Oscillator · 70 Overbought / 30 Oversold
        </div>
        <div
          ref={rsiRef}
          className="w-full h-[150px] rounded-xl overflow-hidden border border-slate-200 bg-white"
        />
      </div>
    </div>
  );
}
