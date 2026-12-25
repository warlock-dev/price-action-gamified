const test = require('node:test');
const assert = require('node:assert');
const D = require('../.test/components/drill/drillLogic');
const E = require('../.test/engine/matchingEngine');
const R = require('../.test/data/resampler');

const trade = { side: 'long', entry: 100, stop: 94, target: 115, entryT: 1000, tag: 'Pullback', note: '' };

test('clean trade passes every rule', () => {
  assert.ok(D.judge(trade, [95, 101]).every((c) => c.ok));
});

test('entry away from a zone is flagged', () => {
  assert.strictEqual(D.judge({ ...trade, entry: 108 }, [95, 101])[0].ok, false);
});

test('judge respects custom minRR (Sniper 2.5R)', () => {
  assert.strictEqual(D.judge(trade, [95, 101], [], 2.5)[3].ok, true);
  assert.strictEqual(D.judge({ ...trade, target: 112 }, [95, 101], [], 2.5)[3].ok, false);
});

test('score handles zero risk and exit candle wick safely', () => {
  const bars = [
    { time: 1000, open: 100, high: 102, low: 99, close: 100, volume: 1 },
    { time: 1060, open: 100, high: 110, low: 98, close: 104, volume: 1 },
  ];
  const zeroRisk = D.score(bars, { ...trade, stop: 100 }, 1, 104, 'Closed');
  assert.strictEqual(Number.isFinite(zeroRisk.r), true);
  assert.strictEqual(zeroRisk.r, 0);

  const normal = D.score(bars, { ...trade, stop: 96, target: 120 }, 1, 104, 'Closed');
  // Exit candle high of 110 (+10 pts / 4 risk = 2.5R) must be included in MFE
  assert.strictEqual(normal.mfe, 2.5);
});

test('randomIndex terminates safely on short datasets', () => {
  const shortBars = Array.from({ length: 100 }, (_, i) => ({
    time: 1700000000 + i * 60,
    open: 100,
    high: 101,
    low: 99,
    close: 100,
    volume: 1,
  }));
  const idx = D.randomIndex(shortBars, 'morning');
  assert.ok(idx >= 0 && idx < shortBars.length);
});

test('process-first XP rewards clean loss and gives 0 to lucky rule-break', () => {
  assert.strictEqual(D.computeDrillXp({ clean: true, result: { r: 2 } }), 60);
  assert.strictEqual(D.computeDrillXp({ clean: true, result: { r: -1 } }), 45);
  assert.strictEqual(D.computeDrillXp({ clean: false, result: { r: 3 } }), 0);
  assert.strictEqual(D.computeDrillXp({ clean: false, result: undefined }), 15);
  assert.strictEqual(D.computeDrillXp({ retry: true, clean: true, result: { r: 2 } }), 0);
});

test('computeDrillStats triggers anti-tilt cooldown after 2 rule breaks or losses', () => {
  const now = Math.floor(Date.now() / 1000);
  const mk = (idOffset, clean, r) => ({
    id: (now - idOffset) * 1000,
    instId: 'lib_nifty-50',
    symbol: 'NIFTY 50',
    blind: true,
    offset: 0,
    startT: now - 3600,
    endT: now - 1800,
    levels: [],
    clean,
    xp: clean ? (r > 0 ? 60 : 45) : 0,
    trade: { ...trade, checks: [{ ok: clean, good: 'ok', bad: 'Bad habit' }] },
    result: { exit: 100, exitT: now - 1800, reason: 'Stop loss', r, points: r, mfe: 0, mae: 1, ranToTarget: false, leftR: 0 },
  });
  const stats = D.computeDrillStats([mk(10, false, 1.5), mk(20, false, -1)], now);
  assert.strictEqual(stats.shouldCooldown, true);
  assert.strictEqual(stats.ruleBreakWins, 1);
  assert.strictEqual(stats.cleanRate, 0);
});

test('net P&L includes both fees', () => {
  const acc = { balance: 100000, realizedPnL: 0, commissionPerOrder: 20, slippagePoints: 0, fillAssumption: 'conservative' };
  const o = E.openMarketPosition('buy', 1, 100, 1, 90, null, undefined, acc, [], [], []);
  const c = E.closePositionInternal(o.position, 130, 2, 1, 'Manual Close', o.account, [], []);
  assert.strictEqual(c.trade.netPnL, -10);
});

test('areLevelsValidForSide rejects SL/TP on wrong side', () => {
  assert.strictEqual(E.areLevelsValidForSide('buy', 100, 95, 110), true);
  assert.strictEqual(E.areLevelsValidForSide('buy', 100, 101, 110), false);
  assert.strictEqual(E.areLevelsValidForSide('sell', 100, 105, 90), true);
  assert.strictEqual(E.areLevelsValidForSide('sell', 100, 105, 102), false);
});

test('calculateRiskQuantity aligns down to lot size', () => {
  // Risk 1% of 100,000 = 1,000. Distance = 5. Raw qty = 200. Lot size = 65 -> 3 lots = 195
  assert.strictEqual(E.calculateRiskQuantity(100000, 1, 20000, 19995, 65), 195);
  assert.strictEqual(E.calculateRiskQuantity(100000, 1, 20000, 19995, 1), 200);
});

test('processBarExecution respects conservative SL-first vs optimistic TP-first', () => {
  const acc = { startingBalance: 100000, balance: 100000, equity: 100000, unrealizedPnL: 0, realizedPnL: 0, defaultRiskPercent: 1, currency: 'INR', commissionPerOrder: 0, slippagePoints: 0, fillAssumption: 'conservative' };
  const opened = E.openMarketPosition('buy', 10, 100, 1, 95, 110, undefined, acc, [], [], []);
  const volatileBar = { time: 2, open: 100, high: 112, low: 94, close: 108, volume: 100 };

  const cons = E.processBarExecution(volatileBar, opened.account, opened.positions, opened.orders, [], []);
  assert.strictEqual(cons.closedTrades[0].exitReason, 'Stop Loss');

  const opt = E.processBarExecution(volatileBar, { ...opened.account, fillAssumption: 'optimistic' }, opened.positions, opened.orders, [], []);
  assert.strictEqual(opt.closedTrades[0].exitReason, 'Take Profit');
});

test('resampler aggregates OHLCV and respects replay cutoff', () => {
  const bars = [
    { time: 0, open: 100, high: 105, low: 99, close: 102, volume: 10 },
    { time: 60, open: 102, high: 108, low: 101, close: 107, volume: 20 },
    { time: 120, open: 107, high: 120, low: 106, close: 119, volume: 99 },
  ];
  const cut = R.resampleCandles(bars, '1m', '5m', 60, false);
  assert.strictEqual(cut.length, 1);
  assert.strictEqual(cut[0].open, 100);
  assert.strictEqual(cut[0].high, 108);
  assert.strictEqual(cut[0].low, 99);
  assert.strictEqual(cut[0].close, 107);
  assert.strictEqual(cut[0].volume, 30);
});
