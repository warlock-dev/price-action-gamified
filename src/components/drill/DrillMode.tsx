import { useEffect, useRef, useState } from 'react';
import { createChart, IChartApi, IPriceLine, ISeriesApi, UTCTimestamp } from 'lightweight-charts';
import { loadLibraryBars, loadManifest, LibraryInstrument } from '../../data/marketLibrary';
import { resampleCandles } from '../../data/resampler';
import { Candle, Timeframe } from '../../types/trading';
import { advance, dayOf, Drill, IST, isDayEnd, minuteOf, randomIndex, score, Side, Trade, judge, zonesOf } from './drillLogic';

const KEY = 'pa-drills-v1';
const TAGS = ['Liquidity sweep', 'Breakout', 'Pullback', 'Range rejection', 'Reversal', 'Other'];
const btn = 'px-2.5 py-1.5 rounded border border-[#363c4e] hover:bg-[#2a2e39] disabled:opacity-40';
const on = 'bg-[#2962ff] border-[#2962ff] text-white';
const field = 'w-full bg-[#131722] border border-[#363c4e] rounded px-2 py-1';
const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const fmtR = (r: number) => `${r >= 0 ? '+' : ''}${r.toFixed(2)}R`;
const hhmm = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);
const load = (): Drill[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };

export function DrillMode() {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<LibraryInstrument[]>([]);
  const [pick, setPick] = useState('mix');
  const [blind, setBlind] = useState(true);
  const [history, setHistory] = useState<Drill[]>(load);
  const [bars, setBars] = useState<Candle[]>([]);
  const [drill, setDrill] = useState<Drill | null>(null);
  const [cur, setCur] = useState(0);
  const [tf, setTf] = useState<Timeframe>('5m');
  const [click, setClick] = useState<'level' | 'stop' | 'target' | 'fib'>('level');
  const [side, setSide] = useState<Side>('long');
  const [stop, setStop] = useState<number>();
  const [target, setTarget] = useState<number>();
  const [tag, setTag] = useState(TAGS[0]);
  const [note, setNote] = useState('');
  const [playing, setPlaying] = useState(false);
  const [msg, setMsg] = useState('');
  const [board, setBoard] = useState(false);
  const hud = useRef<HTMLDivElement>(null);
  const [peek, setPeek] = useState(false);
  const [tap, setTap] = useState(0); // refreshes the price boxes after a chart tap
  const [since, setSince] = useState(() => Number(localStorage.getItem('pa-challenge') ?? 0));
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi>();
  const series = useRef<ISeriesApi<'Candlestick'>>();
  const lines = useRef<IPriceLine[]>([]);
  const onClick = useRef<(y: number) => void>(() => {});
  const done = !!drill?.result || (!!drill && drill.endT > 0);
  const off = drill?.offset ?? 0;
  const price = bars[cur]?.close ?? 0;
  const trade = drill?.trade;

  // An open trade survives a refresh, so a loser cannot be dropped by reloading.
  useEffect(() => {
    try {
      const raw = localStorage.getItem('pa-open-drill');
      if (!raw) return;
      const saved: { drill: Drill; cur: number } = JSON.parse(raw);
      setOpen(true);
      setMsg('Loading your open trade…');
      loadLibraryBars(saved.drill.instId, '1m')
        .then((b) => { setBars(b); setCur(saved.cur); setDrill(saved.drill); setMsg('Your open trade is back.'); })
        .catch(() => setMsg('Could not load your open trade. Refresh to try again.'));
    } catch { setMsg('Could not restore your open trade.'); }
  }, []);

  useEffect(() => {
    try {
      if (drill?.trade && !done) localStorage.setItem('pa-open-drill', JSON.stringify({ drill, cur }));
      else if (done) localStorage.removeItem('pa-open-drill');
    } catch { setMsg('Could not save: browser storage is full or blocked.'); }
  }, [drill, cur, done]);

  const save = (d: Drill) => {
    const next = (history.some((h) => h.id === d.id) ? history.map((h) => (h.id === d.id ? d : h)) : [d, ...history]).slice(0, 5000);
    setHistory(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { setMsg('Could not save: browser storage is full or blocked.'); }
  };

  const reset = () => { setStop(undefined); setTarget(undefined); setNote(''); setPlaying(false); setMsg(''); setBoard(false); setPeek(false); setClick('level'); };

  // Same chart and start point as one of your five worst trades, with a clean slate.
  const retake = async () => {
    if (trade && !done) return closeNow();
    const worst = history.filter((h) => h.result && h.result.r < 0).sort((a, b) => a.result!.r - b.result!.r).slice(0, 5);
    const h = worst[Math.floor(Math.random() * worst.length)];
    if (!h) return setMsg('No losing trades to retry yet.');
    reset();
    try {
      const b = await loadLibraryBars(h.instId, '1m');
      setBars(b);
      setCur(Math.max(0, b.findIndex((x) => x.time >= h.startT)));
      setDrill({ id: Date.now(), instId: h.instId, symbol: h.symbol, blind: h.blind, offset: h.offset, startT: h.startT, endT: 0, levels: [], retry: true });
    } catch { setMsg('Could not load data. Check your connection and try again.'); }
  };

  const startChallenge = () => { const now = Date.now(); localStorage.setItem('pa-challenge', String(now)); setSince(now); };
  let run = 0, verdict = '';
  if (since) for (const h of [...history].reverse()) {
    if (verdict || h.id < since || !h.result || h.retry) continue;
    run += h.result.r;
    if (run >= 8) verdict = 'PASSED'; else if (run <= -4) verdict = 'FAILED';
  }

  const newRound = async () => {
    if (trade && !done) return closeNow(); // an open trade is always recorded
    reset();
    setMsg('Loading chart…');
    try {
      const all = list.length ? list : await loadManifest();
      setList(all);
      const id = pick === 'mix' ? ['lib_nifty-50', 'lib_nifty-bank'][Math.floor(Math.random() * 2)] : pick;
      const b = await loadLibraryBars(id, '1m');
      const i = randomIndex(b);
      setBars(b);
      setCur(i);
      setDrill({ id: Date.now(), instId: id, symbol: all.find((x) => x.id === id)!.symbol, blind,
        offset: blind ? Math.round(b[i].close - 1000) : 0, startT: b[i].time, endT: 0, levels: [] });
      setMsg('');
    } catch { setMsg('Could not load data. Check your connection and try again.'); }
  };

  const review = async (d: Drill) => {
    if (trade && !done) return closeNow();
    reset();
    setPeek(true);
    try {
      const b = await loadLibraryBars(d.instId, '1m');
      setBars(b);
      setCur(b.findIndex((c) => c.time === d.endT));
      setDrill(d);
    } catch { setMsg('Could not load that chart. Try again.'); }
  };

  const finish = (d: Drill, i: number) => { const checks = d.result ? d.trade?.checks ?? [] : [];
    const passed = checks.filter((c) => c.ok).length;
    const full = { ...d, endT: bars[i].time, xp: d.retry ? 0 : passed * 10, clean: !!checks.length && passed === checks.length }; setDrill(full); save(full); setPlaying(false); };

  const go = (n: number) => {
    if (!drill || done) return;
    const res = advance(bars, cur, n, drill.levels, trade);
    setCur(res.i);
    if (trade && res.exit !== undefined) finish({ ...drill, result: score(bars, trade, res.i, res.exit, res.reason!) }, res.i);
    else if (res.touched) { setPlaying(false); setMsg('Price is in your zone. Take the trade or keep going.'); }
    else { setMsg(isDayEnd(bars, res.i) ? 'Session is over. Record it as no trade.' : ''); if (isDayEnd(bars, res.i)) setPlaying(false); }
  };

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => go(1), 250);
    return () => clearTimeout(t);
  });

  useEffect(() => {
    if (!open || !box.current) return;
    const c = createChart(box.current, { autoSize: true, layout: { background: { color: '#131722' }, textColor: '#9ca3af' },
      grid: { vertLines: { color: '#1c202c' }, horzLines: { color: '#1c202c' } }, timeScale: { timeVisible: true }, crosshair: { mode: 0 } }); // 0: follow the pointer, do not snap to the close
    series.current = c.addCandlestickSeries({ upColor: '#26a69a', downColor: '#ef5350', borderVisible: false, wickUpColor: '#26a69a', wickDownColor: '#ef5350' });
    c.subscribeCrosshairMove((p) => {
      const price = p.point ? series.current?.coordinateToPrice(p.point.y) : null;
      const k = series.current ? (p.seriesData.get(series.current) as { open: number; high: number; low: number; close: number } | undefined) : undefined;
      if (hud.current) hud.current.textContent = price == null ? '' : `Price ${price.toFixed(2)}` + (k ? `  O ${k.open.toFixed(2)} H ${k.high.toFixed(2)} L ${k.low.toFixed(2)} C ${k.close.toFixed(2)}` : '');
    });
    c.subscribeClick((p) => p.point && onClick.current(p.point.y));
    chart.current = c;
    return () => { c.remove(); chart.current = undefined; };
  }, [open]);

  onClick.current = (y) => {
    const p = series.current?.coordinateToPrice(y);
    if (p == null || !drill || done) return;
    const real = Math.round((p + off) * 20) / 20;
    if (click === 'fib') {
      const fib = drill.fib?.length === 1 ? [drill.fib[0], real] : [real];
      setDrill({ ...drill, fib });
    }
    else if (click === 'level') {
      const levels = [...drill.levels, real];
      const k = levels.length / 2 - 1;
      const z = zonesOf(levels)[k];
      const late = z && Number.isInteger(k) && bars[cur].low <= z[1] && bars[cur].high >= z[0];
      setDrill({ ...drill, levels, late: late ? [...(drill.late ?? []), k] : drill.late });
    }
    else if (!trade) { (click === 'stop' ? setStop : setTarget)(real); setTap((n) => n + 1); }
  };

  // Candles: 3 earlier sessions plus today up to the cursor (whole day once finished). Dates stay hidden until then.
  useEffect(() => {
    const s = series.current;
    if (!s || !drill || !bars.length) return;
    let a = cur;
    for (let days = 0; a > 0 && days <= 3; a--) if (dayOf(bars[a - 1].time) !== dayOf(bars[a].time)) days++;
    let z = cur;
    while (peek && z < bars.length - 1 && dayOf(bars[z + 1].time) === dayOf(bars[z].time)) z++;
    const data = resampleCandles(bars.slice(a + 2, z + 1), '1m', tf, null, true);
    s.setData(data.map((c) => ({ time: (c.time + IST) as UTCTimestamp, open: c.open - off, high: c.high - off, low: c.low - off, close: c.close - off })));
    const label = (t: unknown) => (done ? new Date((t as number) * 1000).toISOString().slice(0, 16).replace('T', ' ') : hhmm(t as number));
    chart.current!.applyOptions({ localization: { timeFormatter: label }, timeScale: { tickMarkFormatter: (t: unknown) => hhmm(t as number) } });
  }, [bars, cur, tf, drill?.id, done, off, peek]);

  useEffect(() => {
    const s = series.current;
    if (!s || !drill) return;
    lines.current.forEach((l) => s.removePriceLine(l));
    const line = (p: number | undefined, color: string, title: string) =>
      p === undefined ? [] : [s.createPriceLine({ price: p - off, color, title, lineWidth: 1, lineStyle: 2, axisLabelVisible: true })];
    lines.current = [...drill.levels.flatMap((l) => line(l, '#f59e0b', 'Zone')), ...line(trade?.entry, '#5b8cff', 'Entry'),
      ...line(trade?.stop ?? stop, '#ef5350', 'Stop'), ...line(trade?.target ?? target, '#26a69a', 'Target'), ...line(drill.result?.exit, '#e2e8f0', 'Exit'),
      // 0 sits at the swing end, 1 at the swing start
      ...(drill.fib?.length === 2 ? [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1].flatMap((r) => line(drill.fib![1] + (drill.fib![0] - drill.fib![1]) * r, '#a78bfa', String(r))) : line(drill.fib?.[0], '#a78bfa', 'Fib start'))];
  }, [drill, stop, target, off]);

  useEffect(() => { chart.current?.timeScale().scrollToRealTime(); }, [drill?.id, tf]);

  const s = side === 'long' ? 1 : -1;
  const valid = stop !== undefined && target !== undefined && (price - stop) * s > 0 && (target - price) * s > 0;
  const enter = () => {
    const t: Trade = { side, entry: price, stop: stop!, target: target!, entryT: bars[cur].time, tag, note };
    t.checks = judge(t, drill!.levels, drill!.late);
    setDrill({ ...drill!, trade: t });
    setMsg('Locked in. Play it out.');
  };
  const closeNow = () => finish({ ...drill!, result: score(bars, trade!, cur, price, 'Closed by you') }, cur);

  const taken = history.filter((h) => h.result && !h.retry);
  const misses: Record<string, number> = {};
  history.forEach((h) => h.trade?.checks?.forEach((c) => { if (!c.ok) misses[c.bad.split(/ only| \(/)[0]] = (misses[c.bad.split(/ only| \(/)[0]] ?? 0) + 1; }));
  const weakest = Object.entries(misses).sort((a, b) => b[1] - a[1])[0];
  const xp = history.reduce((n, h) => n + (h.xp ?? 0), 0);
  let streak = 0;
  for (const h of taken) { if (h.clean) streak++; else break; }
  const group = (label: string, f: (h: Drill) => boolean) => {
    const g = taken.filter(f).map((h) => h.result!.r);
    return g.length ? <div key={label} className="flex justify-between gap-2"><span>{label} ({g.length})</span><span>{Math.round((100 * g.filter((r) => r > 0.05).length) / g.length)}% won, {fmtR(avg(g))}</span></div> : null;
  };
  const res = drill?.result;
  const numInput = (v: number | undefined, set: (n?: number) => void) => (
    <input key={`${tap}-${drill?.id}`} type="number" inputMode="decimal" step="0.05" className={field} defaultValue={v === undefined ? '' : +(v - off).toFixed(2)}
      onChange={(e) => set(e.target.value ? +e.target.value + off : undefined)} />
  );

  if (!open) return <button onClick={() => setOpen(true)} className="fixed bottom-16 md:bottom-4 left-14 z-40 px-4 py-2 rounded-full bg-[#f59e0b] text-[#131722] text-[12px] font-bold shadow-xl">Practice</button>;

  return (
    <div id="drill-root" className="fixed inset-0 z-50 flex flex-col bg-[#131722] text-[#d1d4dc] text-[12px]" onKeyDown={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap items-center gap-1.5 p-2 border-b border-[#2a2e39]">
        <button className={`${btn} ${on}`} onClick={newRound}>Random chart</button>
        <select className="bg-[#1e222d] border border-[#363c4e] rounded px-1 py-1.5" value={pick} onChange={(e) => setPick(e.target.value)} onFocus={() => loadManifest().then(setList).catch(() => setMsg('Could not load the index list.'))}>
          <option value="mix">Nifty 50 + Bank Nifty</option>
          {list.map((i) => <option key={i.id} value={i.id}>{i.symbol}</option>)}
        </select>
        <label title="Hides index, date and real price. Applies from the next chart."><input type="checkbox" checked={blind} onChange={(e) => setBlind(e.target.checked)} /> Blindspot</label>
        {(['1m', '5m', '15m', '1H'] as Timeframe[]).map((t) => <button key={t} className={`${btn} ${tf === t ? on : ''}`} onClick={() => setTf(t)}>{t}</button>)}
        <span className="ml-auto">Level {Math.floor(Math.sqrt(xp / 50)) + 1}, {xp} XP, clean streak {streak}{weakest ? `. Fix next: ${weakest[0]}` : ''}</span>
        <button onClick={startChallenge}>{since ? `Challenge ${run.toFixed(1)}R of +8R ${verdict} (restart)` : 'Start challenge'}</button>
        <button onClick={retake}>Retry a worst trade</button>
        <button className={btn} onClick={() => setBoard(!board)}>Scoreboard</button>
        <button className={btn} onClick={() => { if (trade && !done) return closeNow(); setPlaying(false); setOpen(false); setDrill(null); }}>Exit</button>
      </div>
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        <div className="relative flex-1 min-h-[45%] min-w-0">
          <div ref={box} className="absolute inset-0" />
          <div ref={hud} className="absolute top-1 left-2 z-10 pointer-events-none text-[13px] text-white" />
        </div>
        <div className="md:w-72 max-h-[50%] md:max-h-none overflow-y-auto p-3 space-y-2 border-t md:border-t-0 md:border-l border-[#2a2e39]">
          {msg && <p className="text-[#fcd34d]">{msg}</p>}
          {board ? (
            <>
              <b>{history.length} reps, {taken.length} trades, {history.length - taken.length} skipped</b>
              {group('All trades', () => true)}
              {TAGS.map((t) => group(t, (h) => h.trade!.tag === t))}
              {group('Long', (h) => h.trade!.side === 'long')}
              {group('Short', (h) => h.trade!.side === 'short')}
              {group('Entry before 12:00', (h) => minuteOf(h.trade!.entryT) < 720)}
              {group('Entry after 12:00', (h) => minuteOf(h.trade!.entryT) >= 720)}
              {!!taken.length && <p>Average MFE {avg(taken.map((h) => h.result!.mfe)).toFixed(2)}R, MAE {avg(taken.map((h) => h.result!.mae)).toFixed(2)}R. The average R above is your expectancy.</p>}
              <b className="block pt-2">Game tape</b>
              {history.map((h) => <button key={h.id} className={`${btn} w-full text-left`} onClick={() => review(h)}>{new Date((h.startT + IST) * 1000).toISOString().slice(0, 10)} {h.symbol}: {h.result ? `${h.trade!.side} ${fmtR(h.result.r)}` : 'no trade'}</button>)}
            </>
          ) : !drill ? (
            <p>Press Random chart. Tap twice to mark each zone (top and bottom), skip until price gets there, then decide.</p>
          ) : done ? (
            <>
              <b className="block text-[18px]" style={{ color: !res ? '#d1d4dc' : res.r > 0.05 ? '#26a69a' : res.r < -0.05 ? '#ef5350' : '#f59e0b' }}>
                {!res ? 'No trade' : `${res.r > 0.05 ? 'Win' : res.r < -0.05 ? 'Loss' : 'Breakeven'} ${fmtR(res.r)}`}
              </b>
              {res && drill.trade?.checks && (() => {
                const bad = drill.trade.checks.filter((c) => !c.ok).length;
                return <>
                  <b className="block">{bad === 0 ? (res.r > 0 ? 'Clean trade, and it paid.' : 'Good trade that lost. That is normal, keep taking these.') : res.r > 0 ? 'Profit, but you broke rules. Do not repeat it.' : 'Loss with broken rules. Fix these first.'}</b>
                  {drill.trade.checks.map((c) => <p key={c.good} style={{ color: c.ok ? '#26a69a' : '#ef5350' }}>{c.ok ? '✓ ' + c.good : '✗ ' + c.bad}</p>)}
                  <p>{drill.retry ? 'Retry: no XP, not counted in your stats' : `Discipline +${drill.xp} XP`}</p>
                  <p>{res.reason}. Best for you {res.mfe.toFixed(2)}R, worst against {res.mae.toFixed(2)}R.</p>
                  {res.r < 0 && res.mfe >= 1 && <p className="text-[#fcd34d]">It went 1R your way before failing. Plan when to protect it.</p>}
                </>;
              })()}
              {!peek ? <>
                <button className={`${btn} w-full`} onClick={() => { reset(); setDrill({ ...drill, id: Date.now(), startT: bars[cur].time, endT: 0, trade: undefined, result: undefined, xp: undefined, clean: undefined }); }}>Keep trading this chart</button>
                <button className={`${btn} w-full`} onClick={() => setPeek(true)}>Show what happened after</button>
              </> : <>
                <p>{drill.symbol}, {new Date((drill.startT + IST) * 1000).toDateString()}</p>
                {res?.reason === 'Stop loss' && res.ranToTarget && <p className="text-[#fcd34d]">Price reached your target after stopping you out. Check the stop placement.</p>}
                {res && res.reason !== 'Stop loss' && res.leftR >= 1 && <p className="text-[#fcd34d]">It ran another {res.leftR.toFixed(1)}R after your exit.</p>}
              </>}
              <button className={`${btn} ${on} w-full`} onClick={newRound}>Next chart</button>
            </>
          ) : (
            <>
              <p>Time {hhmm(bars[cur].time + IST)}, price {(price - off).toFixed(2)}</p>
              <div className="flex flex-wrap gap-1">
                <button className={btn} onClick={() => go(1)}>+1m</button>
                <button className={btn} onClick={() => go(5)}>+5m</button>
                <button className={btn} onClick={() => go(15)}>+15m</button>
                <button className={btn} onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
                {!trade && <button className={btn} disabled={drill.levels.length < 2} onClick={() => go(999)}>Skip to my zone</button>}
              </div>
              {trade ? <button className={`${btn} w-full`} onClick={closeNow}>Close at market</button> : <>
                <p>A tap on the chart sets:</p>
                <div className="flex gap-1">
                  {(['level', 'stop', 'target', 'fib'] as const).map((c) => <button key={c} className={`${btn} ${click === c ? on : ''}`} onClick={() => setClick(c)}>{c === 'level' ? 'zone' : c}</button>)}
              {drill.fib && <button className={btn} onClick={() => setDrill({ ...drill, fib: undefined })}>Clear fib</button>}
                  <button className={btn} onClick={() => { const levels = drill.levels.slice(0, -1); setDrill({ ...drill, levels, late: drill.late?.filter((k) => k < Math.floor(levels.length / 2)) }); }}>Undo</button>
                </div>
                <div className="flex gap-1">
                  {(['long', 'short'] as Side[]).map((v) => <button key={v} className={`${btn} flex-1 ${side === v ? (v === 'long' ? 'bg-[#26a69a]' : 'bg-[#ef5350]') + ' text-white' : ''}`} onClick={() => setSide(v)}>{v}</button>)}
                </div>
                <label className="block">Stop loss{numInput(stop, setStop)}</label>
                <label className="block">Target{numInput(target, setTarget)}</label>
                <select className={field} value={tag} onChange={(e) => setTag(e.target.value)}>{TAGS.map((t) => <option key={t}>{t}</option>)}</select>
                <input className={field} placeholder="Why this trade?" value={note} onChange={(e) => setNote(e.target.value)} />
                <button className={`${btn} ${on} w-full`} disabled={!valid} onClick={enter}>Enter {side} at market</button>
                <button className={`${btn} w-full`} onClick={() => finish(drill, cur)}>No trade</button>
              </>}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
