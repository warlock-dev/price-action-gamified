import { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { useTradingStore } from '../store/useTradingStore';
import {
  pushDrawingsToCloud,
  pushJournalStateToCloud,
  pushTradesToCloud,
  subscribeToAuth,
  upsertUserProfile,
} from '../firebase/cloudSync';

const AUTOSYNC_KEY = 'pa-replay-autosync-v1';

const isLinked = (uid: string) => localStorage.getItem(`pa-linked-${uid}`) === '1';

export function useCloudSync(configVersion: number) {
  const [user, setUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [autoSync, setAutoSync] = useState<boolean>(() => {
    try {
      return localStorage.getItem(AUTOSYNC_KEY) !== 'false';
    } catch {
      return true;
    }
  });

  const drawings = useTradingStore((s) => s.drawings);
  const datasetMeta = useTradingStore((s) => s.datasetMeta);
  const timeframe = useTradingStore((s) => s.timeframe);
  const account = useTradingStore((s) => s.account);
  const positions = useTradingStore((s) => s.positions);
  const orders = useTradingStore((s) => s.orders);
  const closedTrades = useTradingStore((s) => s.closedTrades);
  const equityCurve = useTradingStore((s) => s.equityCurve);

  const drawingsTimerRef = useRef<number | null>(null);
  const journalTimerRef = useRef<number | null>(null);
  const initialMountRef = useRef(true);
  const prevTradesCountRef = useRef(closedTrades.length);

  // Subscribe to Firebase auth changes whenever config changes
  useEffect(() => {
    const unsub = subscribeToAuth((nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        upsertUserProfile(nextUser).catch(() => {});
        setSyncStatus('idle');
      } else {
        setSyncStatus('idle');
      }
    });
    return () => unsub();
  }, [configVersion]);

  // Debounced auto-sync for drawn graphs
  useEffect(() => {
    if (initialMountRef.current) return;
    if (!user || !autoSync || !isLinked(user.uid)) return;

    if (drawingsTimerRef.current) window.clearTimeout(drawingsTimerRef.current);
    drawingsTimerRef.current = window.setTimeout(async () => {
      setSyncStatus('syncing');
      try {
        await pushDrawingsToCloud(user.uid, datasetMeta, timeframe, drawings);
        setSyncStatus('synced');
        setLastSyncedAt(Date.now());
      } catch {
        setSyncStatus('error');
      }
    }, 2500);

    return () => {
      if (drawingsTimerRef.current) window.clearTimeout(drawingsTimerRef.current);
    };
  }, [drawings, timeframe, datasetMeta, user, autoSync]);

  // Debounced auto-sync for trading journal (account, positions, orders, equity, new closed trades)
  useEffect(() => {
    if (initialMountRef.current) {
      initialMountRef.current = false;
      prevTradesCountRef.current = closedTrades.length;
      return;
    }
    if (!user || !autoSync || !isLinked(user.uid)) return;

    if (journalTimerRef.current) window.clearTimeout(journalTimerRef.current);
    journalTimerRef.current = window.setTimeout(async () => {
      setSyncStatus('syncing');
      try {
        await pushJournalStateToCloud(user.uid, { account, positions, orders, equityCurve });
        if (closedTrades.length > prevTradesCountRef.current) {
          const newest = closedTrades.slice(0, closedTrades.length - prevTradesCountRef.current);
          await pushTradesToCloud(user.uid, datasetMeta.symbol, newest);
        }
        prevTradesCountRef.current = closedTrades.length;
        setSyncStatus('synced');
        setLastSyncedAt(Date.now());
      } catch {
        setSyncStatus('error');
      }
    }, 2500);

    return () => {
      if (journalTimerRef.current) window.clearTimeout(journalTimerRef.current);
    };
  }, [account, positions, orders, closedTrades, equityCurve, datasetMeta.symbol, user, autoSync]);

  const toggleAutoSync = () => {
    setAutoSync((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(AUTOSYNC_KEY, String(next));
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const markSynced = (status: 'synced' | 'error') => {
    // Auto-sync starts only after one manual push or pull, so a new device cannot overwrite the cloud.
    if (status === 'synced' && user) localStorage.setItem(`pa-linked-${user.uid}`, '1');
    setSyncStatus(status);
    if (status === 'synced') setLastSyncedAt(Date.now());
  };

  return {
    user,
    syncStatus,
    lastSyncedAt,
    autoSync,
    toggleAutoSync,
    markSynced,
  };
}
