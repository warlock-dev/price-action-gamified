import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createChart, IChartApi, IPriceLine, ISeriesApi, UTCTimestamp } from 'lightweight-charts';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  Flame,
  Keyboard,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  SkipForward,
  Trophy,
  XCircle,
} from 'lucide-react';
import { loadLibraryBars, loadManifest, LibraryInstrument } from '../../data/marketLibrary';
import { resampleCandles } from '../../data/resampler';
import { Candle, Timeframe } from '../../types/trading';
import {
  Drill,
  DrillPreset,
  IST,
  MIN_RR,
  SessionFilter,
  Side,
  Trade,
  advance,
  computeDrillStats,
  computeDrillXp,
  dayOf,
  isDayEnd,
  judge,
  pickTargetedRetry,
  randomIndex,
  score,
  zonesOf,
} from './drillLogic';
import { DrillOverlay } from './DrillOverlay';
import { saveOpenDrill } from './drillStorage';

const TAGS = ['Liquidity sweep', 'Breakout', 'Pullback', 'Range rejection', 'Reversal', 'Other'];
const MOODS: Array<NonNullable<Drill['mood']>> = ['calm', 'focused', 'rushed', 'tilted'];
const btn = 'px-2.5 py-1.5 rounded border border-[#363c4e] bg-[#1a1f2b] hover:bg-[#2a2e39] disabled:opacity-40 transition-colors';
const on = 'bg-[#2962ff] border-[#2962ff] text-white hover:bg-[#1e53e5]';
const field = 'w-full bg-[#131722] border border-[#363c4e] focus:border-[#2962ff] rounded px-2 py-1 outline-none font-mono text-[#e2e8f0]';
const fmtR = (r: number) => `${r >= 0 ? '+' : ''}${r.toFixed(2)}R`;
const hhmm = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);

export interface DrillLabProps {
  history: Drill[];
  dailyGoal: number;
  challengeSince: number;
  initialPreset?: DrillPreset | null;
  initialReview?: Drill | null;
  initialOpen?: { drill: Drill; cur: number } | null;
  onSaveDrill: (d: Drill) => void;
  onExitToArena: () => void;
  onOpenTerminal: () => void;
}

export function DrillMode({
  history,
  dailyGoal,
  challengeSince,
  initialPreset,
  initialReview,
  initialOpen,
  onSaveDrill,
  onExitToArena,
  onOpenTerminal,
}: DrillLabProps) {
  const [list, setList] = useState<LibraryInstrument[]>([]);
  const [pick, setPick] = useState<string>(initialPreset?.pick ?? 'mix');
  const [blind, setBlind] = useState<boolean>(initialPreset?.blind ?? true);
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>(initialPreset?.session ?? 'any');
  const [minRR, setMinRR] = useState<number>(initialPreset?.minRR ?? MIN_RR);

  const [bars, setBars] = useState<Candle[]>([]);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [cur, setCur] = useState(0);
  const [tf, setTf] = useState<Timeframe>('5m');
  const [click, setClick] = useState<'level' | 'stop' | 'target' | 'fib'>('level');
  const [side, setSide] = useState<Side>('long');
  const [stopStr, setStopStr] = useState('');
  const [targetStr, setTargetStr] = useState('');
  const [tag, setTag] = useState(TAGS[0]);
  const [mood, setMood] = useState<NonNullable<Drill['mood']>>('focused');
  const [note, setNote] = useState('');
  const [playing, setPlaying] = useState(false);
  const [msg, setMsg] = useState('');
  const [peek, setPeek] = useState(false);
  const [showHotkeys, setShowHotkeys] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);

  const hud = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi>();
  const series = useRef<ISeriesApi<'Candlestick'>>();
  const lines = useRef<IPriceLine[]>([]);
  const onClickRef = useRef<(y: number) => void>(() => {});
  const launchedRef = useRef(false);

  const stats = useMemo(() => computeDrillStats(history), [history]);
  const done = !!drill?.result || (!!drill && drill.endT > 0);
  const off = drill?.offset ?? 0;
  const price = bars[cur]?.close ?? 0;
  const trade = drill?.trade;
  const activeMinRR = drill?.minRR ?? minRR;

  const stop = stopStr.trim() !== '' && Number.isFinite(Number(stopStr)) ? Number(stopStr) + off : undefined;
  const target = targetStr.trim() !== '' && Number.isFinite(Number(targetStr)) ? Number(targetStr) + off : undefined;

  const setStopPrice = useCallback((real?: number) => {
    setStopStr(real === undefined ? '' : (real - off).toFixed(2));
  }, [off]);
  const setTargetPrice = useCallback((real?: number) => {
    setTargetStr(real === undefined ? '' : (real - off).toFixed(2));
  }, [off]);

  // Challenge ticker
  const challenge = useMemo(() => {
    if (!challengeSince) return null;
    let run = 0;
    let verdict = '';
    for (const h of [...history].reverse()) {
      if (verdict || h.id < challengeSince || !h.result || h.retry) continue;
      run += h.result.r;
      if (run >= 8) verdict = 'PASSED';
      else if (run <= -4) verdict = 'FAILED';
    }
    return { run, verdict };
  }, [history, challengeSince]);

  // Persist open trade so refreshing cannot dodge a loser
  useEffect(() => {
    if (drill?.trade && !done) {
      saveOpenDrill({ drill, cur });
    } else if (done) {
      saveOpenDrill(null);
    }
  }, [drill, cur, done]);

  // Cooldown countdown timer (anti-tilt)
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const resetInputs = useCallback(() => {
    setStopStr('');
    setTargetStr('');
    setNote('');
    setPlaying(false);
    setMsg('');
    setPeek(false);
    setClick('level');
  }, []);

  const ensureManifest = useCallback(async () => {
    if (list.length) return list;
    const all = await loadManifest();
    setList(all);
    return all;
  }, [list]);

  const startRound = useCallback(
    async (opts?: { pick?: string; blind?: boolean; session?: SessionFilter; minRR?: number; presetId?: string }) => {
      const targetPick = opts?.pick ?? pick;
      const targetBlind = opts?.blind ?? blind;
      const targetSession = opts?.session ?? sessionFilter;
      const targetMinRR = opts?.minRR ?? minRR;

      setPick(targetPick);
      setBlind(targetBlind);
      setSessionFilter(targetSession);
      setMinRR(targetMinRR);
      resetInputs();
      setLoading(true);
      setMsg('Loading historical chart…');

      try {
        const all = await ensureManifest();
        const id =
          targetPick === 'mix'
            ? ['lib_nifty-50', 'lib_nifty-bank'][Math.floor(Math.random() * 2)]
            : targetPick;
        const b = await loadLibraryBars(id, '1m');
        if (b.length === 0) throw new Error('Empty dataset');
        const i = randomIndex(b, targetSession);
        const sym = all.find((x) => x.id === id)?.symbol ?? 'INDEX';
        setBars(b);
        setCur(i);
        setDrill({
          id: Date.now(),
          instId: id,
          symbol: sym,
          blind: targetBlind,
          offset: targetBlind ? Math.round(b[i].close - 1000) : 0,
          startT: b[i].time,
          endT: 0,
          levels: [],
          presetId: opts?.presetId,
          minRR: targetMinRR,
          mood,
        });
        setMsg('');
      } catch {
        setMsg('Could not load data. Check your connection and try again.');
      } finally {
        setLoading(false);
      }
    },
    [pick, blind, sessionFilter, minRR, mood, resetInputs, ensureManifest]
  );

  const startRetry = useCallback(async () => {
    const target = pickTargetedRetry(history);
    if (!target) {
      setMsg('No losing or rule-break trades to retry yet.');
      return;
    }
    resetInputs();
    setLoading(true);
    setMsg('Loading your leak to retry…');
    try {
      const b = await loadLibraryBars(target.instId, '1m');
      const idx = Math.max(0, b.findIndex((x) => x.time >= target.startT));
      setBars(b);
      setCur(idx);
      setDrill({
        id: Date.now(),
        instId: target.instId,
        symbol: target.symbol,
        blind: target.blind,
        offset: target.offset,
        startT: target.startT,
        endT: 0,
        levels: [],
        retry: true,
        minRR: target.minRR ?? MIN_RR,
        mood,
      });
      setMsg('Retry rep: mark your zone cleanly and beat your previous decision.');
    } catch {
      setMsg('Could not load retry chart.');
    } finally {
      setLoading(false);
    }
  }, [history, mood, resetInputs]);

  const loadReview = useCallback(
    async (d: Drill) => {
      resetInputs();
      setPeek(true);
      setLoading(true);
      try {
        const b = await loadLibraryBars(d.instId, '1m');
        const found = b.findIndex((c) => c.time >= d.endT);
        const safeIdx = found >= 0 ? found : Math.max(0, b.length - 1);
        setBars(b);
        setCur(safeIdx);
        setDrill(d);
      } catch {
        setMsg('Could not load that chart. Try again.');
      } finally {
        setLoading(false);
      }
    },
    [resetInputs]
  );

  // Launch initial preset / review / saved open trade once on mount
  useEffect(() => {
    if (launchedRef.current) return;
    launchedRef.current = true;

    if (initialOpen) {
      setLoading(true);
      setMsg('Restoring your open trade…');
      loadLibraryBars(initialOpen.drill.instId, '1m')
        .then((b) => {
          const safeCur = Math.max(0, Math.min(b.length - 1, initialOpen.cur));
          setBars(b);
          setCur(safeCur);
          setDrill(initialOpen.drill);
          setMsg('Open trade restored.');
        })
        .catch(() => setMsg('Could not restore your open trade.'))
        .finally(() => setLoading(false));
    } else if (initialReview) {
      loadReview(initialReview);
    } else if (initialPreset?.isRetry) {
      startRetry();
    } else if (initialPreset) {
      startRound({
        pick: initialPreset.pick,
        blind: initialPreset.blind,
        session: initialPreset.session,
        minRR: initialPreset.minRR,
        presetId: initialPreset.id,
      });
    } else {
      startRound();
    }
  }, [initialOpen, initialReview, initialPreset, loadReview, startRetry, startRound]);

  const finish = useCallback(
    (d: Drill, i: number) => {
      const safeI = Math.max(0, Math.min(bars.length - 1, i));
      const checks = d.result ? d.trade?.checks ?? [] : [];
      const clean = !!checks.length && checks.every((c) => c.ok);
      const xp = computeDrillXp({ ...d, clean });
      const full: Drill = {
        ...d,
        endT: bars[safeI]?.time ?? d.startT,
        xp,
        clean,
      };
      setDrill(full);
      setPlaying(false);
      onSaveDrill(full);

      // Trigger anti-tilt cooldown if last 2 non-retry trades broke rules or lost
      if (!d.retry && d.result) {
        const nextStats = computeDrillStats([full, ...history]);
        if (nextStats.shouldCooldown) setCooldown(10);
      }
    },
    [bars, history, onSaveDrill]
  );

  const go = useCallback(
    (n: number) => {
      if (!drill || done || bars.length === 0) return;
      const res = advance(bars, cur, n, drill.levels, trade);
      setCur(res.i);
      if (trade && res.exit !== undefined) {
        finish({ ...drill, result: score(bars, trade, res.i, res.exit, res.reason!) }, res.i);
      } else if (res.touched) {
        setPlaying(false);
        setMsg('Price tapped your zone. Take the trade or pass.');
      } else if (isDayEnd(bars, res.i)) {
        setPlaying(false);
        setMsg('Session ended (15:15). Record as no trade.');
      } else {
        setMsg('');
      }
    },
    [drill, done, bars, cur, trade, finish]
  );

  // Fixed playback timer with explicit dependencies
  useEffect(() => {
    if (!playing || !drill || done) return;
    const t = window.setTimeout(() => go(1), 260);
    return () => window.clearTimeout(t);
  }, [playing, cur, drill, done, go]);

  // Mount lightweight-charts instance
  useEffect(() => {
    if (!box.current) return;
    const c = createChart(box.current, {
      autoSize: true,
      layout: { background: { color: '#131722' }, textColor: '#9ca3af' },
      grid: { vertLines: { color: '#1c202c' }, horzLines: { color: '#1c202c' } },
      timeScale: { timeVisible: true, rightOffset: 10 },
      crosshair: { mode: 0 },
    });
    series.current = c.addCandlestickSeries({
      upColor: '#26a69a',
      downColor: '#ef5350',
      borderVisible: false,
      wickUpColor: '#26a69a',
      wickDownColor: '#ef5350',
    });
    c.subscribeCrosshairMove((p) => {
      const pVal = p.point ? series.current?.coordinateToPrice(p.point.y) : null;
      const k = series.current
        ? (p.seriesData.get(series.current) as
            | { open: number; high: number; low: number; close: number }
            | undefined)
        : undefined;
      if (hud.current) {
        hud.current.textContent =
          pVal == null
            ? ''
            : `${pVal.toFixed(2)}` +
              (k ? `  O ${k.open.toFixed(2)}  H ${k.high.toFixed(2)}  L ${k.low.toFixed(2)}  C ${k.close.toFixed(2)}` : '');
      }
    });
    c.subscribeClick((p) => p.point && onClickRef.current(p.point.y));
    chart.current = c;
    return () => {
      c.remove();
      chart.current = undefined;
      series.current = undefined;
    };
  }, []);

  onClickRef.current = (y) => {
    const p = series.current?.coordinateToPrice(y);
    if (p == null || !drill || done || !bars[cur]) return;
    const real = Math.round((p + off) * 20) / 20;
    if (click === 'fib') {
      const fib = drill.fib?.length === 1 ? [drill.fib[0], real] : [real];
      setDrill({ ...drill, fib });
    } else if (click === 'level') {
      const levels = [...drill.levels, real];
      const k = levels.length / 2 - 1;
      const z = zonesOf(levels)[k];
      const late = z && Number.isInteger(k) && bars[cur].low <= z[1] && bars[cur].high >= z[0];
      setDrill({ ...drill, levels, late: late ? [...(drill.late ?? []), k] : drill.late });
    } else if (!trade) {
      if (click === 'stop') setStopPrice(real);
      else setTargetPrice(real);
    }
  };

  // Feed candles (3 prior sessions + today up to cursor, without dropping bars at index 0)
  useEffect(() => {
    const s = series.current;
    if (!s || !drill || !bars.length) return;
    const safeCur = Math.max(0, Math.min(bars.length - 1, cur));
    let a = safeCur;
    for (let days = 0; a > 0 && days <= 3; a--) {
      if (dayOf(bars[a - 1].time) !== dayOf(bars[a].time)) days++;
    }
    const startIdx = a > 0 ? Math.min(safeCur, a + 2) : 0;
    let z = safeCur;
    while (peek && z < bars.length - 1 && dayOf(bars[z + 1].time) === dayOf(bars[z].time)) z++;
    const data = resampleCandles(bars.slice(startIdx, z + 1), '1m', tf, null, true);
    s.setData(
      data.map((c) => ({
        time: (c.time + IST) as UTCTimestamp,
        open: c.open - off,
        high: c.high - off,
        low: c.low - off,
        close: c.close - off,
      }))
    );
    const label = (t: unknown) =>
      done ? new Date((t as number) * 1000).toISOString().slice(0, 16).replace('T', ' ') : hhmm(t as number);
    chart.current?.applyOptions({
      localization: { timeFormatter: label },
      timeScale: { tickMarkFormatter: (t: unknown) => hhmm(t as number) },
    });
  }, [bars, cur, tf, drill?.id, done, off, peek]);

  // Price axis lines (Fib, Entry, Stop, Target, Exit)
  useEffect(() => {
    const s = series.current;
    if (!s || !drill) return;
    lines.current.forEach((l) => {
      try { s.removePriceLine(l); } catch { /* Chart recreated */ }
    });
    const line = (p: number | undefined, color: string, title: string, style = 2) =>
      p === undefined
        ? []
        : [s.createPriceLine({ price: p - off, color, title, lineWidth: 1, lineStyle: style, axisLabelVisible: true })];
    lines.current = [
      ...line(trade?.entry, '#5b8cff', 'Entry', 0),
      ...line(trade?.stop ?? stop, '#ef5350', 'Stop'),
      ...line(trade?.target ?? target, '#26a69a', 'Target'),
      ...line(drill.result?.exit, '#e2e8f0', 'Exit', 0),
      ...(drill.fib?.length === 2
        ? [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].flatMap((r) =>
            line(drill.fib![1] + (drill.fib![0] - drill.fib![1]) * r, '#a78bfa', String(r), 1)
          )
        : line(drill.fib?.[0], '#a78bfa', 'Fib 1', 1)),
    ];
  }, [drill, stop, target, off, trade]);

  useEffect(() => {
    chart.current?.timeScale().scrollToRealTime();
  }, [drill?.id, tf]);

  const dir = side === 'long' ? 1 : -1;
  const valid =
    stop !== undefined &&
    target !== undefined &&
    price > 0 &&
    (price - stop) * dir > 0 &&
    (target - price) * dir > 0;

  // Live pre-entry checklist so discipline feedback happens BEFORE locking the trade
  const liveChecks = useMemo(() => {
    if (!drill || !valid || trade) return null;
    const preview: Trade = { side, entry: price, stop: stop!, target: target!, entryT: bars[cur]?.time ?? 0, tag, note };
    return judge(preview, drill.levels, drill.late, activeMinRR);
  }, [drill, valid, trade, side, price, stop, target, bars, cur, tag, note, activeMinRR]);

  const setQuickRR = useCallback(
    (mult: number) => {
      if (stop === undefined || price <= 0) return;
      const risk = (price - stop) * dir;
      if (risk <= 0) return;
      setTargetPrice(price + risk * mult * dir);
    },
    [stop, price, dir, setTargetPrice]
  );

  const enter = useCallback(() => {
    if (!drill || !valid || trade || done) return;
    const t: Trade = { side, entry: price, stop: stop!, target: target!, entryT: bars[cur].time, tag, note };
    t.checks = judge(t, drill.levels, drill.late, activeMinRR);
    setDrill({ ...drill, trade: t, mood });
    setMsg('Locked in. Play it out!');
  }, [drill, valid, trade, done, side, price, stop, target, bars, cur, tag, note, activeMinRR, mood]);

  const closeNow = useCallback(() => {
    if (!drill || !trade || done) return;
    finish({ ...drill, result: score(bars, trade, cur, price, 'Closed by you') }, cur);
  }, [drill, trade, done, finish, bars, cur, price]);

  const undoZone = useCallback(() => {
    if (!drill || done || drill.levels.length === 0) return;
    const levels = drill.levels.slice(0, -1);
    setDrill({
      ...drill,
      levels,
      late: drill.late?.filter((k) => k < Math.floor(levels.length / 2)),
    });
  }, [drill, done]);

  const safeLeave = useCallback(
    (next: () => void) => {
      if (trade && !done) {
        if (!window.confirm('Close your open drill trade at market and leave?')) return;
        closeNow();
        return;
      }
      setPlaying(false);
      next();
    },
    [trade, done, closeNow]
  );

  // Full keyboard-first drill hotkeys
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      if (targetEl && ['INPUT', 'TEXTAREA', 'SELECT'].includes(targetEl.tagName)) return;
      const k = e.key.toLowerCase();

      if (e.code === 'Space' && drill && !done) {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key === 'ArrowRight' && drill && !done) {
        e.preventDefault();
        go(e.shiftKey ? 5 : 1);
      } else if (k === 'j' && drill && !done) {
        go(15);
      } else if (k === 's' && drill && !done && !trade && drill.levels.length >= 2) {
        go(999);
      } else if (k === '1') setClick('level');
      else if (k === '2') setClick('stop');
      else if (k === '3') setClick('target');
      else if (k === '4') setClick('fib');
      else if (k === 'l' && !trade) setSide('long');
      else if (k === 'k' && !trade) setSide('short');
      else if (k === 'q' && !trade) setQuickRR(2);
      else if (k === 'w' && !trade) setQuickRR(3);
      else if (k === 'z' && !trade && !done) undoZone();
      else if (k === 'n' && drill && !trade && !done) finish(drill, cur);
      else if (e.key === 'Enter' && drill && !trade && !done && valid && cooldown === 0) enter();
      else if (k === 'r' && done && cooldown === 0) startRound();
      else if (e.key === 'Escape') safeLeave(onExitToArena);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drill, done, trade, valid, cooldown, cur, go, setQuickRR, undoZone, finish, enter, startRound, safeLeave, onExitToArena]);

  const res = drill?.result;

  return (
    <div id="drill-root" className="fixed inset-0 z-50 flex flex-col bg-[#0f131d] text-[#d1d4dc] text-[12px]">
      {/* Top Bar */}
      <header className="shrink-0 flex flex-wrap items-center gap-1.5 px-2.5 py-2 bg-[#131722] border-b border-[#2a2e39]">
        <button onClick={() => safeLeave(onExitToArena)} className={`${btn} flex items-center gap-1`}>
          <ArrowLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Arena</span>
        </button>

        <button onClick={() => safeLeave(() => startRound())} className={`${btn} ${on} font-semibold`}>
          New Chart
        </button>

        <select
          className="bg-[#1a1f2b] border border-[#363c4e] rounded px-1.5 py-1.5 text-[11.5px]"
          value={pick}
          onChange={(e) => setPick(e.target.value)}
          onFocus={() => ensureManifest().catch(() => setMsg('Could not load index list.'))}
        >
          <option value="mix">Nifty + BankNifty</option>
          {list.map((i) => (
            <option key={i.id} value={i.id}>
              {i.symbol}
            </option>
          ))}
        </select>

        <label className="flex items-center gap-1 px-1.5 py-1 rounded bg-[#1a1f2b] border border-[#2a2e39] cursor-pointer text-[11px]" title="Hides symbol, date & price">
          <input type="checkbox" checked={blind} onChange={(e) => setBlind(e.target.checked)} className="accent-[#2962ff]" />
          <span>Blind</span>
        </label>

        <div className="flex items-center bg-[#0f131d] border border-[#2a2e39] rounded p-0.5">
          {(['1m', '5m', '15m', '1H'] as Timeframe[]).map((t) => (
            <button
              key={t}
              className={`px-2 py-0.5 rounded text-[11px] font-mono ${tf === t ? 'bg-[#2962ff] text-white font-semibold' : 'text-[#9ca3af] hover:text-white'}`}
              onClick={() => setTf(t)}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Gamified Status Strip */}
        <div className="ml-auto flex items-center gap-2 text-[11px] font-mono">
          <span className="px-2 py-0.5 rounded bg-[#1a1f2b] border border-[#2a2e39] text-[#93c5fd]">
            {stats.todayReps}/{dailyGoal} today
          </span>
          <span className="hidden md:flex items-center gap-1 text-[#fcd34d]">
            <Flame className="w-3.5 h-3.5" />
            {stats.cleanStreak} clean
          </span>
          <span className="hidden lg:inline text-[#9ca3af]">
            Lv.{stats.rank.level} • {stats.xp} XP
          </span>
          {challenge && (
            <span className="hidden sm:flex items-center gap-1 px-2 py-0.5 rounded bg-[#1a1f2b] border border-[#363c4e] text-[#5eead4]">
              <Trophy className="w-3 h-3" />
              {fmtR(challenge.run)} {challenge.verdict}
            </span>
          )}
          <button onClick={() => setShowHotkeys((v) => !v)} className={btn} title="Keyboard Shortcuts">
            <Keyboard className="w-3.5 h-3.5" />
          </button>
          <button onClick={() => safeLeave(onOpenTerminal)} className="hidden md:block px-2 py-1.5 rounded border border-[#2a2e39] text-[#9ca3af] hover:text-white text-[11px]">
            Terminal
          </button>
        </div>
      </header>

      {/* Main Split */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        {/* Chart Stage */}
        <div className="relative flex-1 min-h-[45%] min-w-0 bg-[#131722]">
          <div ref={box} className="absolute inset-0" />
          {drill && (
            <DrillOverlay
              chart={chart.current ?? null}
              series={series.current ?? null}
              drill={drill}
              offset={off}
              side={side}
              livePrice={price}
              stop={stop}
              target={target}
              lateIndices={drill.late ?? []}
            />
          )}
          <div ref={hud} className="absolute top-1.5 left-2.5 z-10 pointer-events-none text-[12px] font-mono text-white/90 drop-shadow" />
          {loading && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#131722]/80 text-[#9ca3af] text-[12.5px]">
              Loading chart…
            </div>
          )}
          {showHotkeys && (
            <div className="absolute bottom-3 left-3 z-20 p-3 rounded-lg bg-[#1a1f2b]/95 border border-[#363c4e] shadow-2xl text-[11px] space-y-1 max-w-xs">
              <div className="font-bold text-white mb-1">Speed Shortcuts</div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[#9ca3af] font-mono">
                <span><kbd className="text-white">1-4</kbd> Zone/SL/TP/Fib</span>
                <span><kbd className="text-white">L / K</kbd> Long / Short</span>
                <span><kbd className="text-white">Q / W</kbd> Set 2R / 3R</span>
                <span><kbd className="text-white">S</kbd> Skip to zone</span>
                <span><kbd className="text-white">→ / J</kbd> +1m / +15m</span>
                <span><kbd className="text-white">Space</kbd> Play / Pause</span>
                <span><kbd className="text-white">Enter</kbd> Lock Trade</span>
                <span><kbd className="text-white">N / R</kbd> Skip / Next</span>
                <span><kbd className="text-white">Z</kbd> Undo Zone Tap</span>
                <span><kbd className="text-white">Esc</kbd> Back to Arena</span>
              </div>
            </div>
          )}
        </div>

        {/* Right Control & Coaching Panel */}
        <aside className="md:w-80 max-h-[52%] md:max-h-none overflow-y-auto p-3 space-y-3 bg-[#131722] border-t md:border-t-0 md:border-l border-[#2a2e39]">
          {msg && (
            <div className="px-2.5 py-1.5 rounded bg-[#f59e0b]/15 border border-[#f59e0b]/40 text-[#fcd34d] text-[11.5px]">
              {msg}
            </div>
          )}

          {cooldown > 0 && (
            <div className="p-3 rounded-lg bg-[#2c191a] border border-[#ef5350]/50 space-y-2">
              <div className="flex items-center gap-2 text-[#fca5a5] font-semibold">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Tilt Guard ({cooldown}s)</span>
              </div>
              <p className="text-[11px] text-[#fecaca]">{stats.cooldownReason}</p>
              <button onClick={() => setCooldown(0)} className="text-[10.5px] text-[#9ca3af] hover:text-white underline">
                Skip cooldown
              </button>
            </div>
          )}

          {!drill ? (
            <p className="text-[#9ca3af]">Pick a chart to begin drilling.</p>
          ) : done ? (
            /* Post-Rep Process Review */
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-[#1a1f2b] border border-[#2a3348]">
                <div
                  className="text-[22px] font-mono font-bold tabular-nums"
                  style={{
                    color: !res
                      ? '#d1d4dc'
                      : res.r > 0.05
                        ? '#26a69a'
                        : res.r < -0.05
                          ? '#ef5350'
                          : '#f59e0b',
                  }}
                >
                  {!res ? 'No Trade' : `${res.r > 0.05 ? 'Win' : res.r < -0.05 ? 'Loss' : 'BE'} ${fmtR(res.r)}`}
                </div>
                <div className="flex items-center justify-between text-[11px] mt-1">
                  <span className="text-[#9ca3af]">{res ? res.reason : 'Disciplined skip'}</span>
                  <span
                    className={`font-mono font-bold ${
                      (drill.xp ?? 0) > 0 ? 'text-[#5eead4]' : 'text-[#f87171]'
                    }`}
                  >
                    {drill.retry ? 'RETRY (0 XP)' : `+${drill.xp ?? 0} XP`}
                  </span>
                </div>
              </div>

              {res && drill.trade?.checks && (
                <div className="space-y-1.5">
                  <div className="text-[11.5px] font-semibold text-white">
                    {drill.clean
                      ? res.r > 0
                        ? 'Clean trade — and it paid. Textbook execution.'
                        : 'Good trade that lost. Process > outcome — keep going.'
                      : res.r > 0
                        ? 'Lucky profit with broken rules. Zero XP awarded.'
                        : 'Loss with broken rules. Added to your Fix My Leak queue.'}
                  </div>
                  {drill.trade.checks.map((c) => (
                    <div
                      key={c.good}
                      className="flex items-start gap-1.5 text-[11px]"
                      style={{ color: c.ok ? '#5eead4' : '#fca5a5' }}
                    >
                      {c.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      )}
                      <span>{c.ok ? c.good : c.bad}</span>
                    </div>
                  ))}
                  <div className="p-2 rounded bg-[#181d29] border border-[#232b3e] text-[10.5px] font-mono text-[#9ca3af]">
                    MFE {res.mfe.toFixed(2)}R • MAE {res.mae.toFixed(2)}R • {res.points >= 0 ? '+' : ''}
                    {res.points.toFixed(1)} pts
                  </div>
                  {res.r < 0 && res.mfe >= 1 && (
                    <p className="text-[11px] text-[#fcd34d]">
                      Reached +1R before stopping out. Review trailing/protection rules.
                    </p>
                  )}
                </div>
              )}

              {!peek ? (
                <div className="space-y-1.5">
                  <button
                    className={`${btn} w-full flex items-center justify-center gap-1.5`}
                    onClick={() => setPeek(true)}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Reveal Symbol &amp; What Happened After
                  </button>
                  <button
                    className={`${btn} w-full`}
                    onClick={() => {
                      resetInputs();
                      setDrill({
                        ...drill,
                        id: Date.now(),
                        startT: bars[cur].time,
                        endT: 0,
                        trade: undefined,
                        result: undefined,
                        xp: undefined,
                        clean: undefined,
                      });
                    }}
                  >
                    Keep Trading This Chart
                  </button>
                </div>
              ) : (
                <div className="p-2.5 rounded bg-[#181d29] border border-[#232b3e] text-[11px] space-y-1">
                  <div className="font-semibold text-white">
                    {drill.symbol} • {new Date((drill.startT + IST) * 1000).toDateString()}
                  </div>
                  {res?.reason === 'Stop loss' && res.ranToTarget && (
                    <p className="text-[#fcd34d]">Price hit your target after stopping you out — check stop buffer.</p>
                  )}
                  {res && res.reason !== 'Stop loss' && res.leftR >= 1 && (
                    <p className="text-[#fcd34d]">Left +{res.leftR.toFixed(1)}R on the table after exit.</p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  disabled={cooldown > 0}
                  onClick={() => startRetry()}
                  className={`${btn} flex items-center justify-center gap-1`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry Leak
                </button>
                <button
                  disabled={cooldown > 0}
                  onClick={() => startRound()}
                  className={`${btn} ${on} font-semibold`}
                >
                  Next Chart (R)
                </button>
              </div>
            </div>
          ) : (
            /* Active Drill Controls */
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[11px] font-mono bg-[#181d29] border border-[#232b3e] rounded px-2.5 py-1.5">
                <span className="text-[#9ca3af]">
                  {drill.blind ? 'BLIND' : drill.symbol} • {hhmm(bars[cur]?.time ? bars[cur].time + IST : 0)}
                </span>
                <span className="text-white font-semibold">{(price - off).toFixed(2)}</span>
              </div>

              {/* Playback Controls */}
              <div className="flex flex-wrap gap-1">
                <button className={btn} onClick={() => go(1)}>+1m</button>
                <button className={btn} onClick={() => go(5)}>+5m</button>
                <button className={btn} onClick={() => go(15)}>+15m</button>
                <button className={`${btn} flex items-center gap-1`} onClick={() => setPlaying((p) => !p)}>
                  {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  {playing ? 'Pause' : 'Play'}
                </button>
                {!trade && (
                  <button
                    className={`${btn} flex-1 flex items-center justify-center gap-1 text-[#fcd34d]`}
                    disabled={drill.levels.length < 2}
                    onClick={() => go(999)}
                  >
                    <SkipForward className="w-3 h-3" />
                    To Zone
                  </button>
                )}
              </div>

              {trade ? (
                <div className="space-y-2">
                  <div className="p-2.5 rounded bg-[#181d29] border border-[#232b3e] text-[11px] space-y-1 font-mono">
                    <div className="flex justify-between">
                      <span className="text-[#9ca3af]">Side</span>
                      <span className={trade.side === 'long' ? 'text-[#26a69a]' : 'text-[#ef5350]'}>
                        {trade.side.toUpperCase()}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#9ca3af]">Entry / SL / TP</span>
                      <span className="text-white">
                        {(trade.entry - off).toFixed(1)} / {(trade.stop - off).toFixed(1)} / {(trade.target - off).toFixed(1)}
                      </span>
                    </div>
                  </div>
                  <button className={`${btn} w-full border-[#ef5350]/50 text-[#fca5a5] font-semibold`} onClick={closeNow}>
                    Close at Market
                  </button>
                </div>
              ) : (
                <>
                  {/* Chart Tap Tool Selector */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10.5px] text-[#9ca3af]">
                      <span>Chart tap sets:</span>
                      <div className="flex gap-2">
                        {drill.fib && (
                          <button onClick={() => setDrill({ ...drill, fib: undefined })} className="text-[#a78bfa] hover:underline">
                            Clear fib
                          </button>
                        )}
                        <button onClick={undoZone} className="hover:text-white">
                          Undo (Z)
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {(['level', 'stop', 'target', 'fib'] as const).map((c) => (
                        <button
                          key={c}
                          className={`${btn} px-1 text-[11px] capitalize ${click === c ? on : ''}`}
                          onClick={() => setClick(c)}
                        >
                          {c === 'level' ? 'Zone' : c}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Direction */}
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['long', 'short'] as Side[]).map((v) => (
                      <button
                        key={v}
                        className={`${btn} font-semibold capitalize ${
                          side === v
                            ? v === 'long'
                              ? 'bg-[#26a69a] border-[#26a69a] text-white'
                              : 'bg-[#ef5350] border-[#ef5350] text-white'
                            : ''
                        }`}
                        onClick={() => setSide(v)}
                      >
                        {v}
                      </button>
                    ))}
                  </div>

                  {/* Stop & Target Inputs (separate controlled state — no cross-wiping!) */}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-0.5 text-[10.5px] text-[#fca5a5]">
                      Stop loss
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.05"
                        className={field}
                        value={stopStr}
                        onChange={(e) => setStopStr(e.target.value)}
                      />
                    </label>
                    <label className="block space-y-0.5 text-[10.5px] text-[#5eead4]">
                      Target
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.05"
                        className={field}
                        value={targetStr}
                        onChange={(e) => setTargetStr(e.target.value)}
                      />
                    </label>
                  </div>

                  {/* 1-Click Auto Target Buttons */}
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-[#787b86] mr-1">Auto TP:</span>
                    {[2, 2.5, 3, 4].map((r) => (
                      <button
                        key={r}
                        disabled={stop === undefined}
                        onClick={() => setQuickRR(r)}
                        className="flex-1 py-1 rounded bg-[#181d29] hover:bg-[#232b3e] border border-[#2a3348] text-[10px] font-mono text-[#5eead4] disabled:opacity-40"
                      >
                        {r}R
                      </button>
                    ))}
                  </div>

                  {/* Pre-Entry Live Rule Checklist */}
                  {liveChecks && (
                    <div className="p-2 rounded bg-[#181d29] border border-[#232b3e] space-y-0.5">
                      {liveChecks.map((c) => (
                        <div
                          key={c.good}
                          className="flex items-center gap-1.5 text-[10.5px]"
                          style={{ color: c.ok ? '#5eead4' : '#fca5a5' }}
                        >
                          {c.ok ? (
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                          ) : (
                            <XCircle className="w-3 h-3 shrink-0" />
                          )}
                          <span className="truncate">{c.ok ? c.good : c.bad}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Setup Tag + Mood */}
                  <select className={field} value={tag} onChange={(e) => setTag(e.target.value)}>
                    {TAGS.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1">
                    {MOODS.map((m) => (
                      <button
                        key={m}
                        onClick={() => setMood(m)}
                        className={`flex-1 py-1 rounded text-[10px] capitalize border ${
                          mood === m
                            ? 'bg-[#2962ff]/20 border-[#2962ff]/60 text-[#93c5fd]'
                            : 'bg-[#181d29] border-[#232b3e] text-[#787b86]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>

                  <input
                    className={`${field} font-sans`}
                    placeholder="Why this trade? (optional)"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />

                  <button
                    className={`${btn} ${on} w-full py-2 font-bold text-[12.5px]`}
                    disabled={!valid || cooldown > 0}
                    onClick={enter}
                  >
                    Enter {side} at market (Enter)
                  </button>
                  <button className={`${btn} w-full text-[#9ca3af]`} onClick={() => finish(drill, cur)}>
                    No trade — disciplined skip (+15 XP)
                  </button>
                </>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
