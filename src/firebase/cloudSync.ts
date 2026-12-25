import { collection as col, getDocs as readDocs, writeBatch as batchOf } from 'firebase/firestore';
import {
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AccountState,
  ClosedTrade,
  DatasetMeta,
  DrawingObject,
  EquityPoint,
  Order,
  Position,
  Timeframe,
} from '../types/trading';
import { getFirebaseServices } from './config';

export interface SavedChartSummary {
  chartId: string;
  symbol: string;
  datasetId: string;
  timeframe: Timeframe;
  drawingCount: number;
  updatedAtMs: number;
}

export interface CloudPullResult {
  account: AccountState | null;
  positions: Position[] | null;
  orders: Order[] | null;
  equityCurve: EquityPoint[] | null;
  closedTrades: ClosedTrade[] | null;
  drawings: DrawingObject[] | null;
  chartTimeframe: Timeframe | null;
  savedCharts: SavedChartSummary[];
}

function sanitizeChartId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96) || 'default_chart';
}

function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function subscribeToAuth(cb: (user: User | null) => void): () => void {
  const svc = getFirebaseServices();
  if (!svc) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(svc.auth, cb);
}

export async function signInWithGoogle(): Promise<User | null> {
  const svc = getFirebaseServices();
  if (!svc) throw new Error('Firebase is not configured yet.');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await signInWithPopup(svc.auth, provider);
    return cred.user;
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code ?? '';
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(svc.auth, provider);
      return null;
    }
    throw err;
  }
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const svc = getFirebaseServices();
  if (!svc) throw new Error('Firebase is not configured yet.');
  const cred = await signInWithEmailAndPassword(svc.auth, email.trim(), password);
  return cred.user;
}

export async function signUpWithEmail(email: string, password: string): Promise<User> {
  const svc = getFirebaseServices();
  if (!svc) throw new Error('Firebase is not configured yet.');
  const cred = await createUserWithEmailAndPassword(svc.auth, email.trim(), password);
  return cred.user;
}

export async function signOutCloud(): Promise<void> {
  const svc = getFirebaseServices();
  if (!svc) return;
  await signOut(svc.auth);
}

/**
 * Ensures root `/users/{uid}` profile doc exists.
 */
export async function upsertUserProfile(user: User): Promise<void> {
  const svc = getFirebaseServices();
  if (!svc) return;
  await setDoc(
    doc(svc.db, 'users', user.uid),
    {
      displayName: user.displayName ? user.displayName.slice(0, 120) : null,
      email: user.email ? user.email.slice(0, 254) : null,
      schemaVersion: 1,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

/**
 * Save drawn graph objects for one instrument to `/users/{uid}/charts/{chartId}`.
 */
export async function pushDrawingsToCloud(
  uid: string,
  meta: DatasetMeta,
  timeframe: Timeframe,
  drawings: DrawingObject[]
): Promise<void> {
  const svc = getFirebaseServices();
  if (!svc) return;
  const chartId = sanitizeChartId(meta.id);
  const capped = stripUndefined(drawings.slice(-500));
  await setDoc(doc(svc.db, 'users', uid, 'charts', chartId), {
    symbol: meta.symbol.slice(0, 60),
    datasetId: meta.id.slice(0, 100),
    timeframe,
    drawings: capped,
    drawingCount: capped.length,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Save account settings, active positions, pending orders, and equity curve.
 */
export async function pushJournalStateToCloud(
  uid: string,
  payload: {
    account: AccountState;
    positions: Position[];
    orders: Order[];
    equityCurve: EquityPoint[];
  }
): Promise<void> {
  const svc = getFirebaseServices();
  if (!svc) return;

  const batch = writeBatch(svc.db);

  batch.set(doc(svc.db, 'users', uid, 'settings', 'account'), {
    startingBalance: payload.account.startingBalance,
    balance: payload.account.balance,
    equity: payload.account.equity,
    unrealizedPnL: payload.account.unrealizedPnL,
    realizedPnL: payload.account.realizedPnL,
    defaultRiskPercent: payload.account.defaultRiskPercent,
    currency: payload.account.currency,
    commissionPerOrder: payload.account.commissionPerOrder,
    slippagePoints: payload.account.slippagePoints,
    fillAssumption: payload.account.fillAssumption,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(svc.db, 'users', uid, 'journal', 'state'), {
    positions: stripUndefined(payload.positions.slice(-200)),
    orders: stripUndefined(payload.orders.slice(-500)),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(svc.db, 'users', uid, 'journal', 'equity'), {
    points: stripUndefined(payload.equityCurve.slice(-2000)),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
}

/**
 * Save closed trade journal entries (batched in chunks <= 400 to respect Firestore limits).
 */
export async function pushTradesToCloud(
  uid: string,
  symbol: string,
  trades: ClosedTrade[]
): Promise<void> {
  const svc = getFirebaseServices();
  if (!svc || trades.length === 0) return;

  const safeSymbol = symbol.slice(0, 60) || 'NIFTY50';
  const chunkSize = 350;
  for (let i = 0; i < trades.length; i += chunkSize) {
    const batch = writeBatch(svc.db);
    const slice = trades.slice(i, i + chunkSize);
    for (const t of slice) {
      batch.set(doc(svc.db, 'users', uid, 'trades', t.id), {
        id: t.id,
        positionId: t.positionId,
        symbol: safeSymbol,
        side: t.side,
        entryTime: t.entryTime,
        exitTime: t.exitTime,
        entryPrice: Math.max(0.0001, t.entryPrice),
        exitPrice: Math.max(0.0001, t.exitPrice),
        quantity: Math.max(0.0001, t.quantity),
        grossPnL: t.grossPnL,
        commission: Math.max(0, t.commission),
        netPnL: t.netPnL,
        rMultiple: t.rMultiple !== null && Number.isFinite(t.rMultiple) ? t.rMultiple : null,
        exitReason: t.exitReason.slice(0, 60),
        note: t.note ? t.note.slice(0, 500) : null,
        equityAfter: t.equityAfter,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }
}

export async function pushAllToCloud(
  user: User,
  payload: {
    meta: DatasetMeta;
    timeframe: Timeframe;
    drawings: DrawingObject[];
    account: AccountState;
    positions: Position[];
    orders: Order[];
    closedTrades: ClosedTrade[];
    equityCurve: EquityPoint[];
  }
): Promise<void> {
  await upsertUserProfile(user);
  await Promise.all([
    pushDrawingsToCloud(user.uid, payload.meta, payload.timeframe, payload.drawings),
    pushJournalStateToCloud(user.uid, {
      account: payload.account,
      positions: payload.positions,
      orders: payload.orders,
      equityCurve: payload.equityCurve,
    }),
    pushTradesToCloud(user.uid, payload.meta.symbol, payload.closedTrades),
  ]);
}

export async function listSavedCharts(uid: string): Promise<SavedChartSummary[]> {
  const svc = getFirebaseServices();
  if (!svc) return [];
  const snap = await getDocs(collection(svc.db, 'users', uid, 'charts'));
  const list: SavedChartSummary[] = [];
  snap.forEach((d) => {
    const data = d.data();
    const ts = data.updatedAt?.toMillis?.() ?? 0;
    list.push({
      chartId: d.id,
      symbol: String(data.symbol ?? d.id),
      datasetId: String(data.datasetId ?? d.id),
      timeframe: (data.timeframe as Timeframe) ?? '15m',
      drawingCount: Number(data.drawingCount ?? 0),
      updatedAtMs: ts,
    });
  });
  return list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function pullDrawingsForChart(
  uid: string,
  datasetId: string
): Promise<{ drawings: DrawingObject[]; timeframe: Timeframe } | null> {
  const svc = getFirebaseServices();
  if (!svc) return null;
  const chartId = sanitizeChartId(datasetId);
  const snap = await getDoc(doc(svc.db, 'users', uid, 'charts', chartId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    drawings: (Array.isArray(data.drawings) ? data.drawings : []) as DrawingObject[],
    timeframe: (data.timeframe as Timeframe) ?? '15m',
  };
}

export async function pullAllFromCloud(uid: string, datasetId: string): Promise<CloudPullResult> {
  const svc = getFirebaseServices();
  if (!svc) throw new Error('Firebase is not configured.');

  const chartId = sanitizeChartId(datasetId);

  const [acctSnap, stateSnap, equitySnap, chartSnap, tradesSnap, savedCharts] = await Promise.all([
    getDoc(doc(svc.db, 'users', uid, 'settings', 'account')),
    getDoc(doc(svc.db, 'users', uid, 'journal', 'state')),
    getDoc(doc(svc.db, 'users', uid, 'journal', 'equity')),
    getDoc(doc(svc.db, 'users', uid, 'charts', chartId)),
    getDocs(query(collection(svc.db, 'users', uid, 'trades'), orderBy('exitTime', 'desc'))),
    listSavedCharts(uid),
  ]);

  const trades: ClosedTrade[] = [];
  tradesSnap.forEach((docSnap) => {
    const t = docSnap.data();
    trades.push({
      id: String(t.id ?? docSnap.id),
      positionId: String(t.positionId ?? ''),
      side: t.side === 'sell' ? 'sell' : 'buy',
      entryTime: Number(t.entryTime ?? 0),
      exitTime: Number(t.exitTime ?? 0),
      entryPrice: Number(t.entryPrice ?? 0),
      exitPrice: Number(t.exitPrice ?? 0),
      quantity: Number(t.quantity ?? 1),
      grossPnL: Number(t.grossPnL ?? 0),
      commission: Number(t.commission ?? 0),
      netPnL: Number(t.netPnL ?? 0),
      rMultiple: typeof t.rMultiple === 'number' ? t.rMultiple : null,
      exitReason: (t.exitReason ?? 'Manual Close') as ClosedTrade['exitReason'],
      note: t.note ?? undefined,
      equityAfter: Number(t.equityAfter ?? 0),
    });
  });

  return {
    account: acctSnap.exists() ? (acctSnap.data() as AccountState) : null,
    positions: stateSnap.exists() ? ((stateSnap.data().positions ?? []) as Position[]) : null,
    orders: stateSnap.exists() ? ((stateSnap.data().orders ?? []) as Order[]) : null,
    equityCurve: equitySnap.exists() ? ((equitySnap.data().points ?? []) as EquityPoint[]) : null,
    // Always apply cloud trade list when an account snapshot exists, so a reset cloud clears local stale trades
    closedTrades: trades.length > 0 || acctSnap.exists() ? trades : null,
    drawings: chartSnap.exists() ? ((chartSnap.data().drawings ?? []) as DrawingObject[]) : null,
    chartTimeframe: chartSnap.exists() ? ((chartSnap.data().timeframe as Timeframe) ?? null) : null,
    savedCharts,
  };
}

/** Remove the signed-in user's cloud trades and reset journal state/equity docs. */
export async function clearCloudTrades(): Promise<void> {
  const svc = getFirebaseServices();
  const uid = svc?.auth.currentUser?.uid;
  if (!svc || !uid) return;
  const snap = await readDocs(col(svc.db, 'users', uid, 'trades'));
  for (let i = 0; i < snap.docs.length; i += 350) {
    const batch = batchOf(svc.db);
    snap.docs.slice(i, i + 350).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  const resetBatch = writeBatch(svc.db);
  resetBatch.set(doc(svc.db, 'users', uid, 'journal', 'state'), {
    positions: [],
    orders: [],
    updatedAt: serverTimestamp(),
  });
  resetBatch.set(doc(svc.db, 'users', uid, 'journal', 'equity'), {
    points: [],
    updatedAt: serverTimestamp(),
  });
  await resetBatch.commit();
}
