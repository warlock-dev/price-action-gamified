import React, { useEffect, useRef, useState } from 'react';
import {
  CandlestickData,
  ColorType,
  CrosshairMode,
  HistogramData,
  IChartApi,
  ISeriesApi,
  Time,
  UTCTimestamp,
  createChart,
} from 'lightweight-charts';
import { useTradingStore } from '../../store/useTradingStore';
import { formatPrice, formatTimestamp, formatVolume } from '../../utils/format';
import { Candle } from '../../types/trading';
import { DrawingOverlay } from './DrawingOverlay';
import { DrawingPropertiesBar } from './DrawingPropertiesBar';
import { PositionLinesOverlay } from './PositionLinesOverlay';

interface ContextMenuState {
  x: number;
  y: number;
}

export const TradingChart: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const prevDataRef = useRef<{ length: number; firstTime: number; lastTime: number; tf: string; dsId: string }>({
    length: 0,
    firstTime: 0,
    lastTime: 0,
    tf: '',
    dsId: '',
  });

  const [chartInstance, setChartInstance] = useState<IChartApi | null>(null);
  const [seriesInstance, setSeriesInstance] = useState<ISeriesApi<'Candlestick'> | null>(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [hoverCandle, setHoverCandle] = useState<Candle | null>(null);
  const [autoScale, setAutoScale] = useState(true);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const displayCandles = useTradingStore((s) => s.displayCandles);
  const datasetMeta = useTradingStore((s) => s.datasetMeta);
  const timeframe = useTradingStore((s) => s.timeframe);
  const timezone = useTradingStore((s) => s.timezone);
  const resetChartToken = useTradingStore((s) => s.resetChartToken);
  const jumpChartToken = useTradingStore((s) => s.jumpChartToken);
  const replay = useTradingStore((s) => s.replay);
  const loading = useTradingStore((s) => s.hydratingDataset);

  // Initialize lightweight-charts instance once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#131722' },
        textColor: '#9ca3af',
        fontFamily: '"JetBrains Mono", "Inter", monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#1c202c' },
        horzLines: { color: '#1c202c' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#4c5265',
          width: 1,
          style: 2,
          labelBackgroundColor: '#2962ff',
        },
        horzLine: {
          color: '#4c5265',
          width: 1,
          style: 2,
          labelBackgroundColor: '#2962ff',
        },
      },
      rightPriceScale: {
        borderColor: '#2a2e39',
        scaleMargins: { top: 0.08, bottom: 0.18 },
        autoScale: true,
        minimumWidth: 70,
      },
      timeScale: {
        borderColor: '#2a2e39',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 16,
        barSpacing: 7,
        minBarSpacing: 1.5,
        tickMarkFormatter: (time: Time) => {
          if (typeof time !== 'number') return '';
          const tz = useTradingStore.getState().timezone;
          const tf = useTradingStore.getState().timeframe;
          return formatTimestamp(time, tz, tf === '1D' ? 'dateOnly' : 'axis');
        },
      },
      localization: {
        timeFormatter: (time: Time) => {
          if (typeof time !== 'number') return '';
          const { timezone: tz, timeframe: tf } = useTradingStore.getState();
          return formatTimestamp(time, tz, tf === '1D' ? 'dateOnly' : 'short');
        },
      },
      handleScale: {
        axisPressedMouseMove: { time: true, price: true },
        mouseWheel: true,
        pinch: true,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#26a69a',
      downColor: '#ef5350',
      borderVisible: false,
      wickUpColor: '#26a69a',
      wickDownColor: '#ef5350',
      priceFormat: {
        type: 'price',
        precision: 2,
        minMove: 0.05,
      },
    });

    const volumeSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      color: 'rgba(38, 166, 154, 0.35)',
    });

    chart.priceScale('volume').applyOptions({
      scaleMargins: { top: 0.84, bottom: 0 },
    });

    // Crosshair hover OHLC HUD
    chart.subscribeCrosshairMove((param) => {
      if (!param.time || typeof param.time !== 'number') {
        setHoverCandle(null);
        return;
      }
      const data = param.seriesData.get(candleSeries) as CandlestickData | undefined;
      const vol = param.seriesData.get(volumeSeries) as HistogramData | undefined;
      if (data) {
        setHoverCandle({
          time: param.time,
          open: data.open,
          high: data.high,
          low: data.low,
          close: data.close,
          volume: vol?.value ?? 0,
        });
      } else {
        setHoverCandle(null);
      }
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    prevDataRef.current = { length: 0, firstTime: 0, lastTime: 0, tf: '', dsId: '' };
    setChartInstance(chart);
    setSeriesInstance(candleSeries);

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width: Math.floor(width), height: Math.floor(height) });
          setDimensions({ width: Math.floor(width), height: Math.floor(height) });
        }
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, []);

  // Update price precision when dataset changes
  useEffect(() => {
    candleSeriesRef.current?.applyOptions({
      priceFormat: {
        type: 'price',
        precision: datasetMeta.pricePrecision,
        minMove: datasetMeta.tickSize,
      },
    });
  }, [datasetMeta.pricePrecision, datasetMeta.tickSize]);

  // Refresh time axis labels immediately when timezone toggles
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.applyOptions({
      timeScale: {
        tickMarkFormatter: (time: Time) => {
          if (typeof time !== 'number') return '';
          return formatTimestamp(time, timezone, timeframe === '1D' ? 'dateOnly' : 'axis');
        },
      },
      localization: {
        timeFormatter: (time: Time) => {
          if (typeof time !== 'number') return '';
          return formatTimestamp(time, timezone, timeframe === '1D' ? 'dateOnly' : 'short');
        },
      },
    });
  }, [timezone, timeframe]);

  // Feed candles into lightweight-charts with zero-flicker incremental replay updates!
  useEffect(() => {
    const cSeries = candleSeriesRef.current;
    const vSeries = volumeSeriesRef.current;
    const chart = chartRef.current;
    if (!cSeries || !vSeries || !chart || displayCandles.length === 0) return;

    const prev = prevDataRef.current;
    const firstTime = displayCandles[0].time;
    const last = displayCandles[displayCandles.length - 1];

    const isSameStream =
      prev.dsId === datasetMeta.id &&
      prev.tf === timeframe &&
      prev.firstTime === firstTime &&
      displayCandles.length >= prev.length &&
      displayCandles.length - prev.length <= 15 &&
      last.time >= prev.lastTime;

    if (isSameStream && prev.length > 0) {
      // Incremental bar update (ultra-fast 60fps replay tick!)
      // Only touch bars at or after prev.lastTime — lightweight-charts throws if updating older timestamps.
      let startIdx = displayCandles.length - 1;
      while (startIdx > 0 && displayCandles[startIdx - 1].time >= prev.lastTime) {
        startIdx -= 1;
      }
      for (let i = startIdx; i < displayCandles.length; i++) {
        const c = displayCandles[i];
        cSeries.update({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        });
        vSeries.update({
          time: c.time as UTCTimestamp,
          value: c.volume,
          color: c.close >= c.open ? 'rgba(38, 166, 154, 0.35)' : 'rgba(239, 83, 80, 0.35)',
        });
      }
    } else {
      // Full dataset / timeframe switch / replay jump
      cSeries.setData(
        displayCandles.map((c) => ({
          time: c.time as UTCTimestamp,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        }))
      );
      vSeries.setData(
        displayCandles.map((c) => ({
          time: c.time as UTCTimestamp,
          value: c.volume,
          color: c.close >= c.open ? 'rgba(38, 166, 154, 0.32)' : 'rgba(239, 83, 80, 0.32)',
        }))
      );

      // Fit a sensible recent window on dataset/timeframe change
      if (prev.dsId !== datasetMeta.id || prev.tf !== timeframe) {
        const visibleCount = Math.min(displayCandles.length, 130);
        chart.timeScale().setVisibleLogicalRange({
          from: Math.max(0, displayCandles.length - visibleCount),
          to: displayCandles.length + 14,
        });
      }
    }

    prevDataRef.current = {
      length: displayCandles.length,
      firstTime,
      lastTime: last.time,
      tf: timeframe,
      dsId: datasetMeta.id,
    };
  }, [displayCandles, datasetMeta.id, timeframe]);

  // Reset chart view trigger
  useEffect(() => {
    if (resetChartToken === 0 || !chartRef.current) return;
    chartRef.current.priceScale('right').applyOptions({ autoScale: true });
    setAutoScale(true);
    const visibleCount = Math.min(displayCandles.length, 130);
    chartRef.current.timeScale().setVisibleLogicalRange({
      from: Math.max(0, displayCandles.length - visibleCount),
      to: displayCandles.length + 14,
    });
  }, [resetChartToken, displayCandles.length]);

  // Smoothly focus chart onto the cutoff candle whenever user jumps via Go to Date / Cut / Exit Replay
  useEffect(() => {
    if (jumpChartToken === 0 || !chartRef.current || displayCandles.length === 0) return;
    chartRef.current.priceScale('right').applyOptions({ autoScale: true });
    setAutoScale(true);
    const visibleCount = Math.min(displayCandles.length, 120);
    chartRef.current.timeScale().setVisibleLogicalRange({
      from: Math.max(0, displayCandles.length - visibleCount),
      to: displayCandles.length + 18,
    });
  }, [jumpChartToken]);

  const toggleAutoScale = () => {
    const next = !autoScale;
    setAutoScale(next);
    chartRef.current?.priceScale('right').applyOptions({ autoScale: next });
    setContextMenu(null);
  };

  const resetView = () => {
    chartRef.current?.priceScale('right').applyOptions({ autoScale: true });
    setAutoScale(true);
    chartRef.current?.timeScale().fitContent();
    setContextMenu(null);
  };

  // Double-click price axis (right 72px) to auto-fit
  const handleDoubleClick = (e: React.MouseEvent) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (e.clientX - rect.left >= rect.width - 74) {
      chartRef.current?.priceScale('right').applyOptions({ autoScale: true });
      setAutoScale(true);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setContextMenu({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  const activeCandle = hoverCandle ?? displayCandles[displayCandles.length - 1];
  const change = activeCandle ? activeCandle.close - activeCandle.open : 0;
  const changePct = activeCandle && activeCandle.open > 0 ? (change / activeCandle.open) * 100 : 0;
  const isUp = change >= 0;

  return (
    <div
      id="pa-chart-stage"
      className="relative flex-1 min-w-0 min-h-0 bg-[#131722] overflow-hidden"
      onContextMenu={handleContextMenu}
      onDoubleClick={handleDoubleClick}
      onClick={() => contextMenu && setContextMenu(null)}
    >
      {/* Top-Left Pure Price Action OHLC Legend */}
      <div className="absolute top-2 left-3 z-20 pointer-events-none flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]">
        <div className="flex items-center gap-1.5">
          <span className="font-semibold text-[#e2e8f0] tracking-tight">{datasetMeta.symbol}</span>
          <span className="text-[#787b86]">•</span>
          <span className="font-mono text-[#9ca3af]">{timeframe}</span>
          {replay.active && (
            <span className="ml-1 px-1.5 py-0.2 rounded bg-[#2962ff]/20 border border-[#2962ff]/40 text-[#5b8cff] text-[10px] font-semibold uppercase tracking-wide">
              Replay
            </span>
          )}
        </div>

        {activeCandle && (
          <div className="flex items-center gap-2 font-mono tabular-nums text-[11px]">
            <span>
              <span className="text-[#787b86]">O </span>
              <span className={isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                {formatPrice(activeCandle.open, datasetMeta.pricePrecision)}
              </span>
            </span>
            <span>
              <span className="text-[#787b86]">H </span>
              <span className={isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                {formatPrice(activeCandle.high, datasetMeta.pricePrecision)}
              </span>
            </span>
            <span>
              <span className="text-[#787b86]">L </span>
              <span className={isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                {formatPrice(activeCandle.low, datasetMeta.pricePrecision)}
              </span>
            </span>
            <span>
              <span className="text-[#787b86]">C </span>
              <span className={isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                {formatPrice(activeCandle.close, datasetMeta.pricePrecision)}
              </span>
            </span>
            <span className={isUp ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
              {change >= 0 ? '+' : ''}
              {change.toFixed(datasetMeta.pricePrecision)} ({changePct >= 0 ? '+' : ''}
              {changePct.toFixed(2)}%)
            </span>
            <span className="text-[#787b86]">
              Vol <span className="text-[#9ca3af]">{formatVolume(activeCandle.volume)}</span>
            </span>
          </div>
        )}
      </div>

      {/* Contextual Properties Bar when a Drawing is Selected */}
      <DrawingPropertiesBar />

      {loading && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#131722] text-[12px] text-[#9ca3af]">
          Loading market data…
        </div>
      )}

      {/* Main 60fps Lightweight Charts Container */}
      <div ref={containerRef} className="absolute inset-0" />

      {/* Synchronized Pure Canvas Drawing Overlay */}
      <DrawingOverlay
        chart={chartInstance}
        series={seriesInstance}
        width={dimensions.width}
        height={dimensions.height}
      />

      {/* Draggable Active Position & Pending Order Lines */}
      <PositionLinesOverlay
        chart={chartInstance}
        series={seriesInstance}
        chartWidth={dimensions.width}
        chartHeight={dimensions.height}
      />

      {/* Right-click context menu for Y-axis Auto-Scale & Reset Chart */}
      {contextMenu && (
        <div
          style={{ left: Math.min(contextMenu.x, dimensions.width - 180), top: Math.min(contextMenu.y, dimensions.height - 100) }}
          className="absolute z-50 w-44 bg-[#1e222d] border border-[#363c4e] rounded-md shadow-2xl py-1 text-[11px]"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={toggleAutoScale}
            className="w-full px-3 py-1.5 text-left hover:bg-[#2a2e39] flex items-center justify-between text-[#d1d4dc]"
          >
            <span>Auto Scale (Y-Axis)</span>
            <span className={`font-mono text-[10px] ${autoScale ? 'text-[#26a69a]' : 'text-[#787b86]'}`}>
              {autoScale ? 'ON' : 'OFF'}
            </span>
          </button>
          <button
            onClick={resetView}
            className="w-full px-3 py-1.5 text-left hover:bg-[#2a2e39] text-[#d1d4dc]"
          >
            Reset Chart View
          </button>
          <button
            onClick={() => {
              useTradingStore.getState().enterCutMode();
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left hover:bg-[#2a2e39] text-[#5b8cff]"
          >
            Start Bar Replay Here…
          </button>
        </div>
      )}
    </div>
  );
};
