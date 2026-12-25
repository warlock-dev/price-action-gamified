import React, { useMemo, useRef } from 'react';
import {
  Activity,
  Award,
  CandlestickChart,
  Crosshair,
  Download,
  Flame,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Target,
  Trophy,
  Upload,
  Zap,
} from 'lucide-react';
import {
  DRILL_PRESETS,
  Drill,
  DrillPreset,
  IST,
  computeDrillStats,
  minuteOf,
} from './drillLogic';
import { exportDrillsJson, parseDrillsImport } from './drillStorage';

interface DrillArenaProps {
  history: Drill[];
  dailyGoal: number;
  challengeSince: number;
  onChangeDailyGoal: (goal: number) => void;
  onStartPreset: (preset: DrillPreset) => void;
  onReviewDrill: (drill: Drill) => void;
  onStartChallenge: () => void;
  onImportHistory: (drills: Drill[]) => void;
  onOpenTerminal: () => void;
  onOpenCloud: () => void;
  cloudConnected: boolean;
}

const fmtR = (r: number) => `${r >= 0 ? '+' : ''}${r.toFixed(2)}R`;

export const DrillArena: React.FC<DrillArenaProps> = ({
  history,
  dailyGoal,
  challengeSince,
  onChangeDailyGoal,
  onStartPreset,
  onReviewDrill,
  onStartChallenge,
  onImportHistory,
  onOpenTerminal,
  onOpenCloud,
  cloudConnected,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const stats = useMemo(() => computeDrillStats(history), [history]);
  const taken = useMemo(() => history.filter((h) => h.result && !h.retry), [history]);

  // Challenge progress (+8R before -4R)
  const challenge = useMemo(() => {
    if (!challengeSince) return null;
    let run = 0;
    let trades = 0;
    let verdict: '' | 'PASSED' | 'FAILED' = '';
    for (const h of [...history].reverse()) {
      if (verdict || h.id < challengeSince || !h.result || h.retry) continue;
      run += h.result.r;
      trades += 1;
      if (run >= 8) verdict = 'PASSED';
      else if (run <= -4) verdict = 'FAILED';
    }
    const pct = Math.max(0, Math.min(100, ((run + 4) / 12) * 100));
    return { run, trades, verdict, pct };
  }, [history, challengeSince]);

  // Setup tag breakdown
  const tagRows = useMemo(() => {
    const map = new Map<string, number[]>();
    for (const h of taken) {
      const tag = h.trade?.tag ?? 'Other';
      const arr = map.get(tag) ?? [];
      arr.push(h.result!.r);
      map.set(tag, arr);
    }
    return Array.from(map.entries())
      .map(([tag, rs]) => ({
        tag,
        count: rs.length,
        winRate: Math.round((100 * rs.filter((r) => r > 0.05).length) / rs.length),
        avgR: rs.reduce((a, b) => a + b, 0) / rs.length,
      }))
      .sort((a, b) => b.count - a.count);
  }, [taken]);

  const timeRows = useMemo(() => {
    const morning = taken.filter((h) => minuteOf(h.trade!.entryT) < 720).map((h) => h.result!.r);
    const afternoon = taken.filter((h) => minuteOf(h.trade!.entryT) >= 720).map((h) => h.result!.r);
    const build = (label: string, rs: number[]) =>
      rs.length
        ? {
            label,
            count: rs.length,
            winRate: Math.round((100 * rs.filter((r) => r > 0.05).length) / rs.length),
            avgR: rs.reduce((a, b) => a + b, 0) / rs.length,
          }
        : null;
    return [build('Before 12:00 IST', morning), build('After 12:00 IST', afternoon)].filter(
      (x): x is NonNullable<typeof x> => x !== null
    );
  }, [taken]);

  const goalPct = Math.min(100, Math.round((stats.todayReps / Math.max(1, dailyGoal)) * 100));
  const ringR = 34;
  const ringC = 2 * Math.PI * ringR;
  const ringOffset = ringC * (1 - goalPct / 100);

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      try {
        const imported = parseDrillsImport(txt);
        onImportHistory(imported);
      } catch {
        window.alert('Could not read that drill backup file.');
      } finally {
        if (fileRef.current) fileRef.current.value = '';
      }
    });
  };

  return (
    <div className="h-[100dvh] w-screen flex flex-col bg-[#0f131d] text-[#d1d4dc] overflow-y-auto">
      {/* Sticky Minimal Top Header */}
      <header className="sticky top-0 z-20 shrink-0 h-12 px-3 md:px-6 bg-[#131722]/95 backdrop-blur border-b border-[#2a2e39] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-[#2962ff] to-[#26a69a] flex items-center justify-center shadow">
            <span className="text-[11px] font-bold text-white tracking-tighter">PA</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-[#e2e8f0] text-[13px] tracking-tight">PA Gamified</span>
            <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-[#f59e0b]/15 border border-[#f59e0b]/40 text-[#fcd34d] text-[9.5px] font-semibold uppercase tracking-wide">
              Drill Arena
            </span>
          </div>
        </div>

        <nav className="flex items-center gap-1.5">
          <button
            onClick={() => onStartPreset(DRILL_PRESETS[0])}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white text-[11.5px] font-semibold transition-colors"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span className="hidden sm:inline">Drill Now</span>
          </button>
          <button
            onClick={onOpenTerminal}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#1e222d] hover:bg-[#2a2e39] border border-[#363c4e] text-[#e2e8f0] text-[11.5px] font-medium transition-colors"
          >
            <CandlestickChart className="w-3.5 h-3.5 text-[#5b8cff]" />
            <span>Replay Terminal</span>
          </button>
          <button
            onClick={onOpenCloud}
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded border text-[11px] font-medium transition-colors ${
              cloudConnected
                ? 'bg-[#26a69a]/12 border-[#26a69a]/40 text-[#5eead4]'
                : 'bg-[#1e222d] border-[#2a2e39] text-[#9ca3af] hover:text-[#e2e8f0]'
            }`}
          >
            <span>{cloudConnected ? 'Cloud Synced' : 'Cloud'}</span>
          </button>
        </nav>
      </header>

      <main className="w-full max-w-6xl mx-auto px-3 md:px-6 py-5 md:py-7 space-y-6 pb-14">
        {/* HERO: Daily Quest + Instant Action */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 rounded-xl bg-gradient-to-br from-[#171e2e] via-[#131722] to-[#111927] border border-[#2a3348] p-5 flex flex-col sm:flex-row items-start sm:items-center gap-5 shadow-xl">
            {/* Daily Goal Ring */}
            <div className="relative shrink-0 w-24 h-24 flex items-center justify-center">
              <svg className="w-24 h-24 -rotate-90" viewBox="0 0 84 84">
                <circle cx="42" cy="42" r={ringR} stroke="#232b3e" strokeWidth="7" fill="none" />
                <circle
                  cx="42"
                  cy="42"
                  r={ringR}
                  stroke={goalPct >= 100 ? '#26a69a' : '#2962ff'}
                  strokeWidth="7"
                  strokeLinecap="round"
                  fill="none"
                  strokeDasharray={ringC}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono font-bold text-[18px] text-white leading-none tabular-nums">
                  {stats.todayReps}/{dailyGoal}
                </span>
                <span className="text-[9.5px] text-[#787b86] uppercase tracking-wider mt-0.5">Today</span>
              </div>
            </div>

            <div className="flex-1 min-w-0 space-y-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border"
                    style={{
                      color: stats.rank.color,
                      borderColor: `${stats.rank.color}55`,
                      backgroundColor: `${stats.rank.color}15`,
                    }}
                  >
                    Lv.{stats.rank.level} {stats.rank.title}
                  </span>
                  <span className="flex items-center gap-1 text-[11px] font-mono text-[#fcd34d]">
                    <Flame className="w-3.5 h-3.5" />
                    {stats.dayStreak}d streak
                  </span>
                  <span className="flex items-center gap-1 text-[11px] font-mono text-[#5eead4]">
                    <Zap className="w-3.5 h-3.5" />
                    {stats.cleanStreak} clean streak
                  </span>
                </div>
                <h1 className="text-[20px] md:text-[24px] font-bold text-white tracking-tight leading-snug">
                  {stats.todayReps >= dailyGoal
                    ? 'Daily goal crushed. Keep sharpening your edge.'
                    : `Train ${Math.max(0, dailyGoal - stats.todayReps)} more clean rep${dailyGoal - stats.todayReps === 1 ? '' : 's'} today.`}
                </h1>
                <p className="text-[12px] text-[#9ca3af] mt-1">
                  XP rewards <strong className="text-[#e2e8f0]">process over luck</strong>: clean losses earn{' '}
                  <span className="text-[#5eead4] font-mono">+45 XP</span>, lucky rule-breaks earn{' '}
                  <span className="text-[#f87171] font-mono">0 XP</span>.
                </p>
              </div>

              {/* XP Bar */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10.5px] font-mono text-[#787b86]">
                  <span>{stats.xp} XP total</span>
                  <span>
                    {stats.rank.next
                      ? `${stats.rank.xpToNext} XP to ${stats.rank.next.title}`
                      : 'Max Rank'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#232b3e] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#2962ff] to-[#26a69a] transition-all duration-500"
                    style={{ width: `${stats.rank.progress}%` }}
                  />
                </div>
              </div>

              {/* Primary Buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  onClick={() => onStartPreset(DRILL_PRESETS[0])}
                  className="px-4 py-2 rounded-lg bg-[#2962ff] hover:bg-[#1e53e5] text-white font-semibold text-[12.5px] flex items-center gap-2 shadow-lg shadow-[#2962ff]/20 transition-all"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Start Drill Session
                </button>
                <button
                  onClick={() => onStartPreset(DRILL_PRESETS.find((p) => p.isRetry)!)}
                  disabled={stats.takenCount === 0}
                  className="px-3.5 py-2 rounded-lg bg-[#ef5350]/15 hover:bg-[#ef5350]/25 border border-[#ef5350]/40 text-[#fca5a5] font-semibold text-[12px] flex items-center gap-1.5 disabled:opacity-40 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Fix My Leak
                </button>
                <div className="flex items-center gap-1 ml-auto text-[10.5px] text-[#787b86]">
                  <span>Goal:</span>
                  {[5, 10, 15, 20].map((g) => (
                    <button
                      key={g}
                      onClick={() => onChangeDailyGoal(g)}
                      className={`px-1.5 py-0.5 rounded font-mono ${
                        dailyGoal === g
                          ? 'bg-[#2962ff]/25 text-[#93c5fd] border border-[#2962ff]/50'
                          : 'bg-[#1e222d] border border-[#2a2e39] hover:text-white'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Funded Eval Challenge Card */}
          <div className="lg:col-span-4 rounded-xl bg-[#131722] border border-[#2a2e39] p-5 flex flex-col justify-between gap-4 shadow-xl">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#fcd34d]">
                  <Trophy className="w-4 h-4" />
                  Funded Eval
                </span>
                {challenge?.verdict && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      challenge.verdict === 'PASSED'
                        ? 'bg-[#26a69a]/20 text-[#5eead4]'
                        : 'bg-[#ef5350]/20 text-[#fca5a5]'
                    }`}
                  >
                    {challenge.verdict}
                  </span>
                )}
              </div>
              <p className="text-[12px] text-[#9ca3af]">
                Hit <span className="text-[#5eead4] font-mono font-semibold">+8.0R</span> before drawing down{' '}
                <span className="text-[#f87171] font-mono font-semibold">-4.0R</span>. Retries excluded.
              </p>
            </div>

            {challenge ? (
              <div className="space-y-2">
                <div className="flex items-baseline justify-between font-mono">
                  <span
                    className={`text-[26px] font-bold tabular-nums ${
                      challenge.run >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'
                    }`}
                  >
                    {fmtR(challenge.run)}
                  </span>
                  <span className="text-[11px] text-[#787b86]">{challenge.trades} trades</span>
                </div>
                <div className="relative h-2.5 rounded-full bg-[#232b3e] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${challenge.pct}%`,
                      backgroundColor: challenge.run >= 0 ? '#26a69a' : '#ef5350',
                    }}
                  />
                  {/* Zero-R marker at 33.3% */}
                  <div className="absolute top-0 bottom-0 left-[33.3%] w-px bg-white/40" />
                </div>
                <div className="flex justify-between text-[10px] font-mono text-[#787b86]">
                  <span>-4R Fail</span>
                  <span>0R</span>
                  <span>+8R Pass</span>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-[#1a2030] border border-[#2a3348] text-[11.5px] text-[#9ca3af]">
                Put your discipline under real prop-firm pressure using historical Blindspot reps.
              </div>
            )}

            <button
              onClick={onStartChallenge}
              className="w-full py-2 rounded-lg bg-[#1e222d] hover:bg-[#2a2e39] border border-[#363c4e] text-[#e2e8f0] text-[12px] font-semibold transition-colors"
            >
              {challenge ? 'Restart Evaluation' : 'Start +8R / -4R Challenge'}
            </button>
          </div>
        </section>

        {/* ANTI-TILT WARNING (if active) */}
        {stats.shouldCooldown && (
          <div className="rounded-lg bg-[#2c191a] border border-[#ef5350]/50 px-4 py-3 flex items-center gap-3">
            <ShieldAlert className="w-5 h-5 text-[#f87171] shrink-0" />
            <div className="text-[12px] text-[#fecaca]">
              <strong>Tilt Guard Active:</strong> {stats.cooldownReason}
            </div>
          </div>
        )}

        {/* DRILL PRESETS */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[12px] font-bold uppercase tracking-wider text-[#9ca3af] flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-[#5b8cff]" />
              Quick Practice Drills
            </h2>
            <span className="text-[11px] text-[#787b86]">Press any card to jump straight into a chart</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {DRILL_PRESETS.map((preset) => (
              <button
                key={preset.id}
                onClick={() => onStartPreset(preset)}
                disabled={preset.isRetry && stats.takenCount === 0}
                className="group text-left rounded-xl bg-[#131722] hover:bg-[#1a2030] border border-[#2a2e39] hover:border-[#3e4b66] p-4 transition-all disabled:opacity-40 flex flex-col justify-between gap-2.5 shadow"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[13.5px] text-white group-hover:text-[#93c5fd] transition-colors">
                    {preset.name}
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold"
                    style={{
                      color: preset.accent,
                      backgroundColor: `${preset.accent}20`,
                    }}
                  >
                    {preset.isRetry ? 'SMART' : `${preset.minRR}R+`}
                  </span>
                </div>
                <p className="text-[11.5px] text-[#9ca3af] leading-relaxed">{preset.subtitle}</p>
              </button>
            ))}
          </div>
        </section>

        {/* KEY METRICS STRIP */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            {
              label: 'Clean Trade Rate',
              value: `${Math.round(stats.cleanRate)}%`,
              sub: `${stats.takenCount} trades • ${stats.skippedCount} skipped`,
              color: stats.cleanRate >= 70 ? '#26a69a' : stats.cleanRate >= 40 ? '#f59e0b' : '#ef5350',
            },
            {
              label: 'Win Rate',
              value: `${Math.round(stats.winRate)}%`,
              sub: stats.ruleBreakWins > 0 ? `${stats.ruleBreakWins} lucky rule-break(s)` : 'Zero lucky wins',
              color: '#e2e8f0',
            },
            {
              label: 'Expectancy',
              value: fmtR(stats.expectancyR),
              sub: `Avg MFE ${stats.avgMfe.toFixed(2)}R • MAE ${stats.avgMae.toFixed(2)}R`,
              color: stats.expectancyR >= 0 ? '#26a69a' : '#ef5350',
            },
            {
              label: 'Top Habit Leak',
              value: stats.topLeaks[0] ? `${stats.topLeaks[0].count}x` : 'None',
              sub: stats.topLeaks[0]?.label ?? 'Every rule respected',
              color: stats.topLeaks[0] ? '#f87171' : '#26a69a',
            },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-xl bg-[#131722] border border-[#2a2e39] p-3.5 space-y-1"
            >
              <div className="text-[10.5px] uppercase tracking-wider text-[#787b86] font-semibold">
                {card.label}
              </div>
              <div
                className="font-mono font-bold text-[22px] leading-tight tabular-nums"
                style={{ color: card.color }}
              >
                {card.value}
              </div>
              <div className="text-[10.5px] text-[#9ca3af] truncate">{card.sub}</div>
            </div>
          ))}
        </section>

        {/* DIAGNOSTICS + GAME TAPE */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Diagnostics */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl bg-[#131722] border border-[#2a2e39] p-4 space-y-3">
              <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#9ca3af] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-[#f59e0b]" />
                Rule Leaks to Eliminate
              </h3>
              {stats.topLeaks.length === 0 ? (
                <p className="text-[11.5px] text-[#787b86]">
                  No broken rules logged yet. Complete a few drills to see your personal edge report.
                </p>
              ) : (
                <div className="space-y-2">
                  {stats.topLeaks.slice(0, 5).map((leak) => {
                    const max = stats.topLeaks[0].count;
                    return (
                      <div key={leak.label} className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-[#d1d4dc] truncate pr-2">{leak.label}</span>
                          <span className="font-mono text-[#f87171] shrink-0">{leak.count}x</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[#1e222d] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#ef5350]"
                            style={{ width: `${Math.max(10, Math.round((leak.count / max) * 100))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-[#131722] border border-[#2a2e39] p-4 space-y-2.5">
              <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#9ca3af] flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-[#26a69a]" />
                Setup &amp; Session Edge
              </h3>
              {tagRows.length === 0 ? (
                <p className="text-[11.5px] text-[#787b86]">Take trades in Drill Lab to unlock setup stats.</p>
              ) : (
                <div className="space-y-1.5 text-[11.5px]">
                  {[...tagRows, ...timeRows].map((row) => {
                    const name = 'tag' in row ? row.tag : row.label;
                    return (
                    <div
                      key={name}
                      className="flex items-center justify-between py-1 border-b border-[#1e222d] last:border-0"
                    >
                      <span className="text-[#d1d4dc]">
                        {name}{' '}
                        <span className="text-[#787b86] font-mono text-[10px]">({row.count})</span>
                      </span>
                      <span
                        className={`font-mono text-[11px] ${
                          row.avgR >= 0 ? 'text-[#26a69a]' : 'text-[#ef5350]'
                        }`}
                      >
                        {row.winRate}% • {fmtR(row.avgR)}
                      </span>
                    </div>
                  );})}
                </div>
              )}
            </div>
          </div>

          {/* Game Tape */}
          <div className="lg:col-span-7 rounded-xl bg-[#131722] border border-[#2a2e39] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[12px] font-bold uppercase tracking-wider text-[#9ca3af] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#a78bfa]" />
                Recent Game Tape ({history.length})
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => exportDrillsJson(history)}
                  disabled={history.length === 0}
                  className="px-2 py-1 rounded bg-[#1e222d] hover:bg-[#2a2e39] border border-[#2a2e39] text-[10.5px] text-[#d1d4dc] flex items-center gap-1 disabled:opacity-40"
                >
                  <Download className="w-3 h-3" />
                  Backup
                </button>
                <button
                  onClick={() => fileRef.current?.click()}
                  className="px-2 py-1 rounded bg-[#1e222d] hover:bg-[#2a2e39] border border-[#2a2e39] text-[10.5px] text-[#d1d4dc] flex items-center gap-1"
                >
                  <Upload className="w-3 h-3" />
                  Restore
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={handleImportFile}
                />
              </div>
            </div>

            {history.length === 0 ? (
              <div className="flex-1 min-h-[160px] rounded-lg border border-dashed border-[#2a2e39] flex flex-col items-center justify-center gap-2 text-center p-6">
                <Crosshair className="w-7 h-7 text-[#5b8cff]" />
                <p className="text-[13px] font-semibold text-[#e2e8f0]">Ready for rep #1?</p>
                <p className="text-[11.5px] text-[#787b86] max-w-sm">
                  Start a Blindspot drill, mark your zone with two taps, skip until price arrives, and
                  score your execution — dates and symbols stay hidden until you finish.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
                {history.slice(0, 40).map((h) => {
                  const res = h.result;
                  const dt = new Date((h.startT + IST) * 1000).toISOString().slice(0, 10);
                  return (
                    <button
                      key={h.id}
                      onClick={() => onReviewDrill(h)}
                      className="w-full px-3 py-2 rounded-lg bg-[#181d29] hover:bg-[#1e2536] border border-[#232b3e] flex items-center justify-between gap-2 text-left transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-[11.5px] text-[#e2e8f0] truncate">
                            {h.symbol}
                          </span>
                          <span className="font-mono text-[10px] text-[#787b86]">{dt}</span>
                          {h.retry && (
                            <span className="px-1 py-0.2 rounded bg-[#a78bfa]/20 text-[#c4b5fd] text-[9px] font-mono">
                              RETRY
                            </span>
                          )}
                          {res && (
                            <span
                              className={`px-1 py-0.2 rounded text-[9px] font-mono font-semibold ${
                                h.clean
                                  ? 'bg-[#26a69a]/20 text-[#5eead4]'
                                  : 'bg-[#ef5350]/20 text-[#fca5a5]'
                              }`}
                            >
                              {h.clean ? 'CLEAN' : 'BROKE RULE'}
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-[#9ca3af] truncate">
                          {res ? `${h.trade!.side.toUpperCase()} • ${h.trade!.tag} • ${res.reason}` : 'Skipped (patience)'}
                        </div>
                      </div>
                      <div className="text-right shrink-0 font-mono">
                        <div
                          className={`text-[12px] font-bold tabular-nums ${
                            !res
                              ? 'text-[#9ca3af]'
                              : res.r > 0.05
                                ? 'text-[#26a69a]'
                                : res.r < -0.05
                                  ? 'text-[#ef5350]'
                                  : 'text-[#f59e0b]'
                          }`}
                        >
                          {res ? fmtR(res.r) : 'NO TRADE'}
                        </div>
                        <div className="text-[9.5px] text-[#787b86]">
                          {h.xp ? `+${h.xp} XP` : '0 XP'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
