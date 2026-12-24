import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudDownload,
  CloudOff,
  CloudUpload,
  LogOut,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { useTradingStore } from '../../store/useTradingStore';
import {
  clearFirebaseConfig,
  getSavedFirebaseConfig,
  hasFirebaseConfig,
  parseFirebaseConfigInput,
  saveFirebaseConfig,
} from '../../firebase/config';
import {
  SavedChartSummary,
  listSavedCharts,
  pullAllFromCloud,
  pushAllToCloud,
  signInWithEmail,
  signInWithGoogle,
  signOutCloud,
  signUpWithEmail,
} from '../../firebase/cloudSync';
import { DEMO_INSTRUMENT_IDS } from '../../data/sampleData';

interface CloudSyncModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  lastSyncedAt: number | null;
  autoSync: boolean;
  onToggleAutoSync: () => void;
  onConfigChanged: () => void;
  onSyncComplete: (status: 'synced' | 'error', err?: string) => void;
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  open,
  onClose,
  user,
  syncStatus,
  lastSyncedAt,
  autoSync,
  onToggleAutoSync,
  onConfigChanged,
  onSyncComplete,
}) => {
  const configured = hasFirebaseConfig();
  const [tab, setTab] = useState<'account' | 'setup'>(configured ? 'account' : 'setup');
  const [configText, setConfigText] = useState('');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedCharts, setSavedCharts] = useState<SavedChartSummary[]>([]);

  const pushToast = useTradingStore((s) => s.pushToast);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const cfg = getSavedFirebaseConfig();
    if (cfg) {
      setConfigText(JSON.stringify(cfg, null, 2));
      setTab('account');
    } else {
      setTab('setup');
    }
    if (user) {
      listSavedCharts(user.uid)
        .then(setSavedCharts)
        .catch(() => {});
    }
  }, [open, user]);

  if (!open) return null;

  const handleSaveConfig = () => {
    setError(null);
    try {
      const cfg = parseFirebaseConfigInput(configText);
      saveFirebaseConfig(cfg);
      onConfigChanged();
      setTab('account');
      pushToast(`Connected to Firebase project: ${cfg.projectId}`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid Firebase configuration.');
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      pushToast('Signed in with Google', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (authMode === 'signin') {
        await signInWithEmail(email, password);
        pushToast('Signed in to Cloud Sync', 'success');
      } else {
        await signUpWithEmail(email, password);
        pushToast('Created account & signed in', 'success');
      }
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePush = async () => {
    if (!user) return;
    setError(null);
    setBusy(true);
    try {
      const s = useTradingStore.getState();
      await pushAllToCloud(user, {
        meta: s.datasetMeta,
        timeframe: s.timeframe,
        drawings: s.drawings,
        account: s.account,
        positions: s.positions,
        orders: s.orders,
        closedTrades: s.closedTrades,
        equityCurve: s.equityCurve,
      });
      const charts = await listSavedCharts(user.uid);
      setSavedCharts(charts);
      onSyncComplete('synced');
      pushToast('Journal & drawn graphs saved to Firebase Cloud', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud upload failed.';
      setError(msg);
      onSyncComplete('error', msg);
    } finally {
      setBusy(false);
    }
  };

  const handlePull = async (overrideChartId?: string) => {
    if (!user) return;
    setError(null);
    setBusy(true);
    try {
      const store = useTradingStore.getState();
      const targetId = overrideChartId ?? store.datasetMeta.id;
      if (overrideChartId && DEMO_INSTRUMENT_IDS.has(overrideChartId) && overrideChartId !== store.datasetMeta.id) {
        store.switchDemoInstrument(overrideChartId);
      } else if (overrideChartId?.startsWith('lib_') && overrideChartId !== store.datasetMeta.id) {
        await store.switchLibraryInstrument(overrideChartId);
      }
      const res = await pullAllFromCloud(user.uid, targetId);
      store.applyCloudSnapshot({
        account: res.account ?? undefined,
        positions: res.positions ?? undefined,
        orders: res.orders ?? undefined,
        closedTrades: res.closedTrades ?? undefined,
        equityCurve: res.equityCurve ?? undefined,
        drawings: res.drawings ?? undefined,
        timeframe: res.chartTimeframe ?? undefined,
      });
      setSavedCharts(res.savedCharts);
      onSyncComplete('synced');
      pushToast('Synced journal & drawings from Firebase Cloud', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cloud download failed.';
      setError(msg);
      onSyncComplete('error', msg);
    } finally {
      setBusy(false);
    }
  };

  const currentProjectId = getSavedFirebaseConfig()?.projectId;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-[#1e222d] border border-[#363c4e] rounded-t-xl sm:rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#2a2e39] flex items-center justify-between">
          <div className="flex items-center gap-2">
            {user ? (
              <Cloud className="w-4 h-4 text-[#26a69a]" />
            ) : (
              <CloudOff className="w-4 h-4 text-[#787b86]" />
            )}
            <h2 className="text-[13px] font-semibold text-[#e2e8f0]">
              Firebase Cloud Sync
            </h2>
            {currentProjectId && (
              <span className="px-1.5 py-0.5 rounded bg-[#131722] border border-[#2a2e39] text-[10px] font-mono text-[#787b86]">
                {currentProjectId}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-[#787b86] hover:text-[#e2e8f0] hover:bg-[#2a2e39]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 border-b border-[#2a2e39] flex items-center gap-2 bg-[#1a1e28]">
          <button
            onClick={() => setTab('account')}
            className={`py-2 px-2 text-[11.5px] font-medium border-b-2 transition-colors ${
              tab === 'account'
                ? 'border-[#2962ff] text-[#e2e8f0]'
                : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
            }`}
          >
            Account &amp; Sync
          </button>
          <button
            onClick={() => setTab('setup')}
            className={`py-2 px-2 text-[11.5px] font-medium border-b-2 flex items-center gap-1 transition-colors ${
              tab === 'setup'
                ? 'border-[#2962ff] text-[#e2e8f0]'
                : 'border-transparent text-[#787b86] hover:text-[#d1d4dc]'
            }`}
          >
            <Settings className="w-3 h-3" />
            <span>Project Setup</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-3.5 text-[11.5px]">
          {tab === 'setup' ? (
            <>
              <div className="p-3 rounded bg-[#131722] border border-[#2a2e39] text-[11px] text-[#9ca3af] space-y-1.5">
                <div className="font-semibold text-[#e2e8f0]">Connect Your Firebase Project (3 Steps)</div>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>
                    In Firebase Console, enable <strong>Authentication</strong> (Google &amp; Email/Password)
                    and add <code className="text-[#93c5fd]">warlock-dev.github.io</code> under <em>Authorized domains</em>.
                  </li>
                  <li>
                    Create a <strong>Cloud Firestore</strong> database and deploy <code className="text-[#93c5fd]">firestore.rules</code> from this repo.
                  </li>
                  <li>
                    Paste your Web App config JSON (or the <code className="text-[#93c5fd]">const firebaseConfig = {'{...}'}</code> snippet) below:
                  </li>
                </ol>
              </div>

              <textarea
                rows={7}
                value={configText}
                onChange={(e) => setConfigText(e.target.value)}
                placeholder={`{\n  "apiKey": "...",\n  "authDomain": "your-app.firebaseapp.com",\n  "projectId": "your-app",\n  "appId": "1:..."\n}`}
                className="w-full p-2.5 rounded bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] font-mono text-[11px] text-[#e2e8f0] outline-none resize-none"
              />

              <div className="flex items-center justify-between gap-2">
                {configured ? (
                  <button
                    onClick={() => {
                      clearFirebaseConfig();
                      setConfigText('');
                      onConfigChanged();
                      pushToast('Cleared Firebase config from this device', 'info');
                    }}
                    className="px-2.5 py-1.5 rounded text-[11px] text-[#f87171] hover:bg-[#ef5350]/10"
                  >
                    Disconnect Project
                  </button>
                ) : (
                  <span />
                )}
                <button
                  onClick={handleSaveConfig}
                  className="px-4 py-1.5 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white font-medium"
                >
                  Save &amp; Connect Firebase
                </button>
              </div>
            </>
          ) : !configured ? (
            <div className="p-4 rounded bg-[#131722] border border-[#2a2e39] text-center space-y-2.5">
              <CloudOff className="w-7 h-7 text-[#787b86] mx-auto" />
              <p className="text-[#d1d4dc] font-medium">Firebase is not connected yet</p>
              <p className="text-[11px] text-[#787b86]">
                Paste your Firebase Web App config to sync your trading journal &amp; drawn graphs across phone and desktop.
              </p>
              <button
                onClick={() => setTab('setup')}
                className="px-3.5 py-1.5 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white font-medium"
              >
                Open Project Setup
              </button>
            </div>
          ) : !user ? (
            <div className="space-y-3">
              <button
                disabled={busy}
                onClick={handleGoogleSignIn}
                className="w-full py-2.5 rounded bg-white hover:bg-gray-100 text-[#111827] font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-2 text-[10px] text-[#5d606b]">
                <div className="h-px flex-1 bg-[#2a2e39]" />
                <span>OR EMAIL</span>
                <div className="h-px flex-1 bg-[#2a2e39]" />
              </div>

              <form onSubmit={handleEmailAuth} className="space-y-2.5">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full px-3 py-2 rounded bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] text-[#e2e8f0] outline-none"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password (min 6 chars)"
                  className="w-full px-3 py-2 rounded bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] text-[#e2e8f0] outline-none"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white font-medium disabled:opacity-50"
                >
                  {authMode === 'signin' ? 'Sign In' : 'Create Account'}
                </button>
              </form>

              <button
                type="button"
                onClick={() => setAuthMode((m) => (m === 'signin' ? 'signup' : 'signin'))}
                className="w-full text-center text-[11px] text-[#5b8cff] hover:underline"
              >
                {authMode === 'signin'
                  ? 'New here? Create a free cloud account'
                  : 'Already have an account? Sign in'}
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {/* Signed-In User Card */}
              <div className="p-3 rounded bg-[#131722] border border-[#2a2e39] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[#e2e8f0] truncate">
                    {user.displayName || user.email}
                  </div>
                  <div className="text-[10.5px] text-[#787b86] flex items-center gap-1.5 mt-0.5">
                    {syncStatus === 'syncing' ? (
                      <>
                        <RefreshCw className="w-3 h-3 animate-spin text-[#5b8cff]" />
                        <span>Syncing…</span>
                      </>
                    ) : syncStatus === 'synced' ? (
                      <>
                        <CheckCircle2 className="w-3 h-3 text-[#26a69a]" />
                        <span>
                          Synced{' '}
                          {lastSyncedAt
                            ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                            : ''}
                        </span>
                      </>
                    ) : (
                      <span>Connected to Firestore</span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => signOutCloud()}
                  className="px-2 py-1 rounded bg-[#252936] hover:bg-[#ef5350]/20 text-[#9ca3af] hover:text-[#f87171] text-[10.5px] flex items-center gap-1 shrink-0"
                >
                  <LogOut className="w-3 h-3" />
                  Sign Out
                </button>
              </div>

              {/* Manual Push / Pull */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  disabled={busy}
                  onClick={handlePush}
                  className="py-2 rounded bg-[#26a69a] hover:bg-[#2bbd9e] text-white font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <CloudUpload className="w-4 h-4" />
                  <span>Push to Cloud</span>
                </button>
                <button
                  disabled={busy}
                  onClick={() => handlePull()}
                  className="py-2 rounded bg-[#2962ff] hover:bg-[#1e53e5] text-white font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <CloudDownload className="w-4 h-4" />
                  <span>Pull from Cloud</span>
                </button>
              </div>

              {/* Auto-Sync Toggle */}
              <label className="flex items-center justify-between px-3 py-2 rounded bg-[#131722] border border-[#2a2e39] cursor-pointer">
                <div>
                  <div className="font-medium text-[#e2e8f0]">Auto-Sync Drawings &amp; Journal</div>
                  <div className="text-[10px] text-[#787b86]">
                    Saves automatically ~2.5s after edits or trades
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoSync}
                  onChange={onToggleAutoSync}
                  className="w-4 h-4 accent-[#26a69a]"
                />
              </label>

              {/* Saved Drawn Graphs in Cloud */}
              {savedCharts.length > 0 && (
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#787b86] mb-1.5">
                    Saved Drawn Graphs ({savedCharts.length})
                  </div>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {savedCharts.map((c) => (
                      <button
                        key={c.chartId}
                        onClick={() => handlePull(c.datasetId)}
                        className="w-full px-2.5 py-2 rounded bg-[#131722] hover:bg-[#252936] border border-[#2a2e39] flex items-center justify-between text-left"
                      >
                        <div>
                          <div className="font-semibold text-[#e2e8f0]">
                            {c.symbol}{' '}
                            <span className="font-mono text-[10px] text-[#5b8cff]">{c.timeframe}</span>
                          </div>
                          <div className="text-[10px] text-[#787b86]">
                            {c.drawingCount} drawing{c.drawingCount === 1 ? '' : 's'}
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-[#787b86]">
                          {c.updatedAtMs
                            ? new Date(c.updatedAtMs).toLocaleDateString([], { day: '2-digit', month: 'short' })
                            : 'Load'}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 px-3 py-2 rounded bg-[#ef5350]/12 border border-[#ef5350]/40 text-[#f87171] text-[11px]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words">{error}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
