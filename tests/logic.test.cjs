const test = require('node:test');
const assert = require('node:assert');
const D = require('../.test/components/drill/drillLogic');
const E = require('../.test/engine/matchingEngine');

const trade = { side: 'long', entry: 100, stop: 94, target: 115 };

test('clean trade passes every rule', () => {
  assert.ok(D.judge(trade, [95, 101]).every((c) => c.ok));
});

test('entry away from a zone is flagged', () => {
  assert.strictEqual(D.judge({ ...trade, entry: 108 }, [95, 101])[0].ok, false);
});

test('net P&L includes both fees', () => {
  const acc = { balance: 100000, realizedPnL: 0, commissionPerOrder: 20, slippagePoints: 0 };
  const o = E.openMarketPosition('buy', 1, 100, 1, 90, null, undefined, acc, [], [], []);
  const c = E.closePositionInternal(o.position, 130, 2, 1, 'Manual Close', o.account, [], []);
  assert.strictEqual(c.trade.netPnL, -10);
});
