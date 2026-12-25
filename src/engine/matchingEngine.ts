import {
  AccountState,
  Candle,
  ClosedTrade,
  EquityPoint,
  ExitReason,
  Order,
  OrderSide,
  Position,
} from '../types/trading';
import { createId } from '../utils/id';

export function computeUnrealizedPnL(side: OrderSide, entryPrice: number, currentPrice: number, quantity: number): number {
  const diff = side === 'buy' ? currentPrice - entryPrice : entryPrice - currentPrice;
  return diff * quantity;
}

export function computeRMultiple(
  side: OrderSide,
  entryPrice: number,
  initialStopLoss: number | null,
  netPnL: number,
  quantity: number
): number | null {
  if (initialStopLoss === null) return null;
  const riskPerUnit = side === 'buy' ? entryPrice - initialStopLoss : initialStopLoss - entryPrice;
  const totalRisk = Math.abs(riskPerUnit) * quantity;
  if (totalRisk <= 1e-9) return null;
  return netPnL / totalRisk;
}

/**
 * Compute position quantity from fixed risk % of account balance and SL distance.
 * When `lotSize > 1` (F&O derivatives), rounds down to the nearest valid lot multiple (min 1 lot).
 */
export function calculateRiskQuantity(
  balance: number,
  riskPercent: number,
  entryPrice: number,
  stopLoss: number | null,
  lotSize = 1
): number {
  const safeLot = Math.max(1, Math.round(lotSize));
  if (stopLoss === null || riskPercent <= 0 || balance <= 0) return safeLot;
  const dist = Math.abs(entryPrice - stopLoss);
  if (dist <= 1e-6) return safeLot;
  const riskAmount = balance * (riskPercent / 100);
  const rawQty = Math.floor(riskAmount / dist);
  if (safeLot <= 1) return Math.max(1, rawQty);
  const lots = Math.max(1, Math.floor(rawQty / safeLot));
  return lots * safeLot;
}

/**
 * Recompute equity, unrealized PnL, and keep balance accurate.
 */
export function markToMarket(
  account: AccountState,
  positions: Position[],
  currentPrice: number
): { account: AccountState; positions: Position[] } {
  let totalUnrealized = 0;
  const nextPositions = positions.map((pos) => {
    const unrealized = computeUnrealizedPnL(pos.side, pos.entryPrice, currentPrice, pos.quantity);
    totalUnrealized += unrealized;
    return { ...pos, unrealizedPnL: unrealized };
  });

  return {
    account: {
      ...account,
      unrealizedPnL: totalUnrealized,
      equity: account.balance + totalUnrealized,
    },
    positions: nextPositions,
  };
}

function appendEquityPoint(
  equityCurve: EquityPoint[],
  time: number,
  balance: number,
  equity: number
): EquityPoint[] {
  let peak = balance;
  for (const pt of equityCurve) {
    if (pt.equity > peak) peak = pt.equity;
  }
  peak = Math.max(peak, equity);
  const drawdownPct = peak > 0 ? ((peak - equity) / peak) * 100 : 0;

  // Replace last point if same timestamp to avoid crowding
  if (equityCurve.length > 0 && equityCurve[equityCurve.length - 1].time === time) {
    const copy = equityCurve.slice();
    copy[copy.length - 1] = { time, balance, equity, drawdownPct };
    return copy;
  }
  return [...equityCurve, { time, balance, equity, drawdownPct }];
}

export interface ExecutionEvent {
  type: 'fill' | 'sl' | 'tp' | 'close';
  side: OrderSide;
  price: number;
  quantity: number;
  pnl?: number;
  label: string;
}

export interface ExecutionResult {
  account: AccountState;
  positions: Position[];
  orders: Order[];
  closedTrades: ClosedTrade[];
  equityCurve: EquityPoint[];
  events: ExecutionEvent[];
}

/** Validate that optional SL/TP sit on the correct side of an execution price. */
export function areLevelsValidForSide(
  side: OrderSide,
  entryPrice: number,
  stopLoss: number | null,
  takeProfit: number | null
): boolean {
  const dir = side === 'buy' ? 1 : -1;
  if (stopLoss !== null && (entryPrice - stopLoss) * dir <= 0) return false;
  if (takeProfit !== null && (takeProfit - entryPrice) * dir <= 0) return false;
  return true;
}

/**
 * Close full or partial quantity of a position and update ledger.
 */
export function closePositionInternal(
  position: Position,
  exitPrice: number,
  exitTime: number,
  quantityToClose: number,
  reason: ExitReason,
  account: AccountState,
  closedTrades: ClosedTrade[],
  equityCurve: EquityPoint[]
): {
  updatedPosition: Position | null;
  account: AccountState;
  closedTrades: ClosedTrade[];
  equityCurve: EquityPoint[];
  trade: ClosedTrade;
} {
  const qty = Math.min(position.quantity, Math.max(0, quantityToClose));
  const grossPnL = computeUnrealizedPnL(position.side, position.entryPrice, exitPrice, qty);
  const commission = account.commissionPerOrder;
  const exitNet = grossPnL - commission;

  const nextBalance = account.balance + exitNet;
  const nextRealized = account.realizedPnL + exitNet;
  // Proportional entry fee already deducted from balance when the position opened
  const entryFee = position.initialQuantity > 0 ? (commission * qty) / position.initialQuantity : 0;
  const roundTripNet = exitNet - entryFee;

  const trade: ClosedTrade = {
    id: createId('trd'),
    positionId: position.id,
    side: position.side,
    entryTime: position.entryTime,
    exitTime,
    entryPrice: position.entryPrice,
    exitPrice,
    quantity: qty,
    grossPnL,
    commission: commission + entryFee,
    netPnL: roundTripNet,
    rMultiple: computeRMultiple(position.side, position.entryPrice, position.initialStopLoss, roundTripNet, qty),
    exitReason: reason,
    note: position.note,
    equityAfter: nextBalance,
  };

  const remaining = position.quantity - qty;
  const updatedPosition: Position | null =
    remaining > 1e-8
      ? {
          ...position,
          quantity: remaining,
          realizedPnL: position.realizedPnL + exitNet,
          unrealizedPnL: computeUnrealizedPnL(position.side, position.entryPrice, exitPrice, remaining),
        }
      : null;

  const nextAccount: AccountState = {
    ...account,
    balance: nextBalance,
    realizedPnL: nextRealized,
    equity: nextBalance + (updatedPosition ? updatedPosition.unrealizedPnL : 0),
  };

  return {
    updatedPosition,
    account: nextAccount,
    closedTrades: [trade, ...closedTrades],
    equityCurve: appendEquityPoint(equityCurve, exitTime, nextBalance, nextAccount.equity),
    trade,
  };
}

/**
 * Process a newly revealed replay candle against all pending orders and open positions.
 * Enforces realistic intra-bar fills:
 * - Gap-aware limit/stop fills
 * - Conservative (SL first, default) or Optimistic (TP first) when both SL & TP hit inside same bar
 */
export function processBarExecution(
  bar: Candle,
  inputAccount: AccountState,
  inputPositions: Position[],
  inputOrders: Order[],
  inputClosedTrades: ClosedTrade[],
  inputEquityCurve: EquityPoint[],
  tickSize = 0.05
): ExecutionResult {
  let account = { ...inputAccount };
  let positions = inputPositions.map((p) => ({ ...p }));
  let orders = inputOrders.map((o) => ({ ...o }));
  let closedTrades = [...inputClosedTrades];
  let equityCurve = [...inputEquityCurve];
  const events: ExecutionEvent[] = [];

  // Step 1: Check pending orders for trigger inside [bar.low, bar.high]
  const newlyOpenedIds = new Set<string>();
  orders = orders.map((order) => {
    if (order.status !== 'pending') return order;

    let triggered = false;
    let fillPrice = order.limitPrice;

    if (order.type === 'limit') {
      if (order.side === 'buy' && bar.low <= order.limitPrice) {
        triggered = true;
        fillPrice = Math.min(bar.open, order.limitPrice);
      } else if (order.side === 'sell' && bar.high >= order.limitPrice) {
        triggered = true;
        fillPrice = Math.max(bar.open, order.limitPrice);
      }
    } else if (order.type === 'stop') {
      if (order.side === 'buy' && bar.high >= order.limitPrice) {
        triggered = true;
        fillPrice = Math.max(bar.open, order.limitPrice) + account.slippagePoints;
      } else if (order.side === 'sell' && bar.low <= order.limitPrice) {
        triggered = true;
        fillPrice = Math.min(bar.open, order.limitPrice) - account.slippagePoints;
      }
    }

    if (!triggered) return order;

    const commission = account.commissionPerOrder;
    account.balance -= commission;
    account.realizedPnL -= commission;

    const posId = createId('pos');
    const newPos: Position = {
      id: posId,
      side: order.side,
      entryPrice: fillPrice,
      entryTime: bar.time,
      quantity: order.quantity,
      initialQuantity: order.quantity,
      stopLoss: order.stopLoss,
      takeProfit: order.takeProfit,
      initialStopLoss: order.stopLoss,
      unrealizedPnL: computeUnrealizedPnL(order.side, fillPrice, bar.close, order.quantity),
      realizedPnL: -commission,
      note: order.note,
    };
    positions.push(newPos);
    newlyOpenedIds.add(posId);

    events.push({
      type: 'fill',
      side: order.side,
      price: fillPrice,
      quantity: order.quantity,
      label: `${order.side.toUpperCase()} ${order.type.toUpperCase()} filled @ ${fillPrice.toFixed(2)}`,
    });

    return {
      ...order,
      status: 'filled' as const,
      filledAtTime: bar.time,
      filledPrice: fillPrice,
    };
  });

  // Step 2: Check SL/TP hits for all open positions
  const survivingPositions: Position[] = [];
  for (const pos of positions) {
    const isBuy = pos.side === 'buy';
    const isSameBarFill = newlyOpenedIds.has(pos.id);

    let slHit = false;
    let tpHit = false;
    let slFill = pos.stopLoss ?? 0;
    let tpFill = pos.takeProfit ?? 0;

    if (pos.stopLoss !== null) {
      if (isBuy && bar.low <= pos.stopLoss) {
        slHit = true;
        slFill = (isSameBarFill ? pos.stopLoss : Math.min(bar.open, pos.stopLoss)) - account.slippagePoints;
      } else if (!isBuy && bar.high >= pos.stopLoss) {
        slHit = true;
        slFill = (isSameBarFill ? pos.stopLoss : Math.max(bar.open, pos.stopLoss)) + account.slippagePoints;
      }
    }

    if (pos.takeProfit !== null) {
      // On same-bar entry, check full range symmetrically; conservative mode still awards SL on tie.
      if (isBuy && bar.high >= pos.takeProfit) {
        tpHit = true;
        tpFill = isSameBarFill ? pos.takeProfit : Math.max(bar.open, pos.takeProfit);
      } else if (!isBuy && bar.low <= pos.takeProfit) {
        tpHit = true;
        tpFill = isSameBarFill ? pos.takeProfit : Math.min(bar.open, pos.takeProfit);
      }
    }

    // Resolve SL/TP hit (with ambiguity rule when both hit in the same bar)
    if (slHit || tpHit) {
      const chooseSL = slHit && (!tpHit || account.fillAssumption === 'conservative');
      const beTolerance = Math.max(tickSize * 1.5, pos.entryPrice * 1e-6);
      const isBE =
        chooseSL && pos.stopLoss !== null && Math.abs(pos.stopLoss - pos.entryPrice) <= beTolerance;
      const reason: ExitReason = chooseSL ? (isBE ? 'Breakeven SL' : 'Stop Loss') : 'Take Profit';
      const fillPrice = chooseSL ? slFill : tpFill;

      const res = closePositionInternal(
        pos,
        fillPrice,
        bar.time,
        pos.quantity,
        reason,
        account,
        closedTrades,
        equityCurve
      );
      account = res.account;
      closedTrades = res.closedTrades;
      equityCurve = res.equityCurve;

      events.push({
        type: chooseSL ? 'sl' : 'tp',
        side: pos.side,
        price: fillPrice,
        quantity: pos.quantity,
        pnl: res.trade.netPnL,
        label: `${reason} @ ${fillPrice.toFixed(2)}`,
      });
    } else {
      survivingPositions.push(pos);
    }
  }

  // Step 3: Mark surviving positions to current bar Close
  const marked = markToMarket(account, survivingPositions, bar.close);
  account = marked.account;
  positions = marked.positions;

  return { account, positions, orders, closedTrades, equityCurve, events };
}

/**
 * Open a market order immediately at the supplied current close price.
 */
export function openMarketPosition(
  side: OrderSide,
  quantity: number,
  currentPrice: number,
  barTime: number,
  stopLoss: number | null,
  takeProfit: number | null,
  note: string | undefined,
  account: AccountState,
  positions: Position[],
  orders: Order[],
  equityCurve: EquityPoint[]
): {
  account: AccountState;
  positions: Position[];
  orders: Order[];
  equityCurve: EquityPoint[];
  position: Position;
} {
  const fillPrice = side === 'buy' ? currentPrice + account.slippagePoints : currentPrice - account.slippagePoints;
  const commission = account.commissionPerOrder;

  const position: Position = {
    id: createId('pos'),
    side,
    entryPrice: fillPrice,
    entryTime: barTime,
    quantity,
    initialQuantity: quantity,
    stopLoss,
    takeProfit,
    initialStopLoss: stopLoss,
    unrealizedPnL: computeUnrealizedPnL(side, fillPrice, currentPrice, quantity),
    realizedPnL: -commission,
    note,
  };

  const filledOrder: Order = {
    id: createId('ord'),
    side,
    type: 'market',
    status: 'filled',
    quantity,
    limitPrice: currentPrice,
    stopLoss,
    takeProfit,
    note,
    createdAtTime: barTime,
    filledAtTime: barTime,
    filledPrice: fillPrice,
  };

  const nextBalance = account.balance - commission;
  const nextRealized = account.realizedPnL - commission;
  const nextPositions = [...positions, position];
  const marked = markToMarket(
    { ...account, balance: nextBalance, realizedPnL: nextRealized },
    nextPositions,
    currentPrice
  );

  return {
    account: marked.account,
    positions: marked.positions,
    orders: [filledOrder, ...orders],
    equityCurve: appendEquityPoint(equityCurve, barTime, marked.account.balance, marked.account.equity),
    position,
  };
}
