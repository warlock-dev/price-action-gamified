import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

const STORAGE_KEY = 'pa-replay-firebase-config-v1';

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let initializedProjectId: string | null = null;

function readEnvConfig(): FirebaseClientConfig | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID as string | undefined;
  if (!apiKey || !authDomain || !projectId || !appId) return null;
  return {
    apiKey: apiKey.trim(),
    authDomain: authDomain.trim(),
    projectId: projectId.trim(),
    storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined)?.trim(),
    messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined)?.trim(),
    appId: appId.trim(),
  };
}

export function getSavedFirebaseConfig(): FirebaseClientConfig | null {
  const envCfg = readEnvConfig();
  if (envCfg) return envCfg;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FirebaseClientConfig>;
    if (!parsed.apiKey || !parsed.authDomain || !parsed.projectId || !parsed.appId) return null;
    return parsed as FirebaseClientConfig;
  } catch {
    return null;
  }
}

export function hasFirebaseConfig(): boolean {
  return getSavedFirebaseConfig() !== null;
}

export function saveFirebaseConfig(config: FirebaseClientConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  // Reset cached instances so next call re-initializes with new config
  appInstance = null;
  authInstance = null;
  dbInstance = null;
  initializedProjectId = null;
}

export function clearFirebaseConfig(): void {
  localStorage.removeItem(STORAGE_KEY);
  appInstance = null;
  authInstance = null;
  dbInstance = null;
  initializedProjectId = null;
}

/**
 * Parses either raw JSON or a pasted `const firebaseConfig = { ... };` snippet
 * directly from the Firebase Console.
 */
export function parseFirebaseConfigInput(raw: string): FirebaseClientConfig {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('Paste your Firebase web config JSON or snippet first.');

  // Extract object literal between first `{` and last `}`
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error('Could not find a `{ ... }` config object.');
  }
  const objText = trimmed.slice(start, end + 1);

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(objText) as Record<string, unknown>;
  } catch {
    // Convert JS object literal keys (apiKey: "...") to valid JSON ("apiKey": "...")
    const normalized = objText
      .replace(/(['"])?([a-zA-Z0-9_]+)(['"])?\s*:/g, '"$2":')
      .replace(/'/g, '"')
      .replace(/,\s*}/g, '}');
    parsed = JSON.parse(normalized) as Record<string, unknown>;
  }

  const required = ['apiKey', 'authDomain', 'projectId', 'appId'] as const;
  for (const key of required) {
    if (typeof parsed[key] !== 'string' || !(parsed[key] as string).trim()) {
      throw new Error(`Missing required field: "${key}"`);
    }
  }

  return {
    apiKey: String(parsed.apiKey).trim(),
    authDomain: String(parsed.authDomain).trim(),
    projectId: String(parsed.projectId).trim(),
    storageBucket: parsed.storageBucket ? String(parsed.storageBucket).trim() : undefined,
    messagingSenderId: parsed.messagingSenderId ? String(parsed.messagingSenderId).trim() : undefined,
    appId: String(parsed.appId).trim(),
  };
}

export function getFirebaseServices(): {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
} | null {
  const cfg = getSavedFirebaseConfig();
  if (!cfg) return null;

  if (appInstance && authInstance && dbInstance && initializedProjectId === cfg.projectId) {
    return { app: appInstance, auth: authInstance, db: dbInstance };
  }

  const existing = getApps().find((a) => a.options.projectId === cfg.projectId);
  appInstance = existing ?? initializeApp(cfg, `pa-replay-${cfg.projectId}`);
  authInstance = getAuth(appInstance);
  dbInstance = getFirestore(appInstance);
  initializedProjectId = cfg.projectId;

  return { app: appInstance, auth: authInstance, db: dbInstance };
}
