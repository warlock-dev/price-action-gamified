import { Drill } from './drillLogic';

const HISTORY_KEY = 'pa-drills-v1';
const OPEN_KEY = 'pa-open-drill';
const CHALLENGE_KEY = 'pa-challenge';
const DAILY_GOAL_KEY = 'pa-daily-goal';

export interface SavedOpenDrill {
  drill: Drill;
  cur: number;
}

export function loadDrillHistory(): Drill[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Drill[]) : [];
  } catch {
    return [];
  }
}

export function saveDrillHistory(history: Drill[]): boolean {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 5000)));
    return true;
  } catch {
    return false;
  }
}

export function loadOpenDrill(): SavedOpenDrill | null {
  try {
    const raw = localStorage.getItem(OPEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedOpenDrill;
    return parsed?.drill ? parsed : null;
  } catch {
    return null;
  }
}

export function saveOpenDrill(open: SavedOpenDrill | null): boolean {
  try {
    if (open) localStorage.setItem(OPEN_KEY, JSON.stringify(open));
    else localStorage.removeItem(OPEN_KEY);
    return true;
  } catch {
    return false;
  }
}

export function loadChallengeStart(): number {
  try {
    return Number(localStorage.getItem(CHALLENGE_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

export function saveChallengeStart(ts: number): void {
  try {
    if (ts > 0) localStorage.setItem(CHALLENGE_KEY, String(ts));
    else localStorage.removeItem(CHALLENGE_KEY);
  } catch {
    // Ignore
  }
}

export function loadDailyGoal(): number {
  try {
    const val = Number(localStorage.getItem(DAILY_GOAL_KEY) ?? 10);
    return [5, 10, 15, 20].includes(val) ? val : 10;
  } catch {
    return 10;
  }
}

export function saveDailyGoal(goal: number): void {
  try {
    localStorage.setItem(DAILY_GOAL_KEY, String(goal));
  } catch {
    // Ignore
  }
}

export function exportDrillsJson(history: Drill[]): void {
  const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), drills: history }, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pa-gamified-drills-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseDrillsImport(text: string): Drill[] {
  const parsed = JSON.parse(text);
  const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.drills) ? parsed.drills : null;
  if (!list) throw new Error('Invalid drill backup file.');
  return list.filter(
    (item: unknown): item is Drill =>
      !!item &&
      typeof item === 'object' &&
      typeof (item as Drill).id === 'number' &&
      typeof (item as Drill).instId === 'string' &&
      typeof (item as Drill).startT === 'number'
  );
}
