import { Capacitor } from '@capacitor/core';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  browserPopupRedirectResolver,
  getAuth,
  GoogleAuthProvider,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth as primaryAuth } from '../firebase/config';
import { openExternalHttpsUrl } from '../utils/clipboard';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
] as const;

const DRIVE_AUTH_APP_NAME = 'grihakosh-drive-oauth';
const APK_OAUTH_HOST_STORAGE_KEY = 'grihakosh_apk_oauth_bridge_origin';
const APK_OAUTH_PENDING_STATE_KEY = 'grihakosh_apk_oauth_pending_state';
const APK_OAUTH_STATE_TTL_MS = 15 * 60 * 1000;
const APK_OAUTH_RETURN_SCHEME = 'com.grihakosh.app://oauth-return';
const DEFAULT_APK_OAUTH_BRIDGE_ORIGIN =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_APP_URL) ||
  'https://ais-pre-k74lsy23msw5cpcbqfcwyx-201419730325.asia-northeast1.run.app';

// In-memory cache only (never store OAuth access tokens in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let cachedDriveTokenExpiresAt = 0;
let cachedGrantedScopes: string[] = [];

type DriveTokenListener = (token: string | null) => void;
const driveTokenListeners = new Set<DriveTokenListener>();

export function subscribeDriveTokenChanges(listener: DriveTokenListener): () => void {
  driveTokenListeners.add(listener);
  return () => {
    driveTokenListeners.delete(listener);
  };
}

function notifyDriveTokenListeners(): void {
  const token = getDriveAccessToken();
  for (const listener of driveTokenListeners) {
    try {
      listener(token);
    } catch {
      // Ignore listener errors
    }
  }
}

export function isCapacitorNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isEmbeddedWebViewOrApk(): boolean {
  if (typeof window === 'undefined') return false;
  if (isCapacitorNativeApp()) {
    return true;
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  return /;\s*wv\)|FBAN|FBAV|Instagram|Line\/|MicroMessenger/i.test(ua);
}

export function isMissingInitialStateError(err: unknown): boolean {
  if (!err) return false;
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  const message = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    code === 'auth/missing-initial-state' ||
    code === 'auth/missing-or-invalid-nonce' ||
    message.includes('missing initial state') ||
    message.includes('sessionstorage is inaccessible') ||
    message.includes('storage-partitioned')
  );
}

export function getApkOAuthReturnScheme(): string {
  return APK_OAUTH_RETURN_SCHEME;
}

export function getApkOAuthBridgeOrigin(): string {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(APK_OAUTH_HOST_STORAGE_KEY)?.trim();
      if (saved && /^https:\/\/(?!localhost\b|127\.0\.0\.1\b)[^/\s]+$/i.test(saved)) {
        return saved.replace(/\/+$/, '');
      }
    } catch {
      // Ignore storage failures
    }
  }
  return DEFAULT_APK_OAUTH_BRIDGE_ORIGIN.replace(/\/+$/, '');
}

export function setApkOAuthBridgeOrigin(rawOrigin: string): boolean {
  const trimmed = rawOrigin.trim().replace(/\/+$/, '');
  if (!trimmed) {
    try {
      window.localStorage.removeItem(APK_OAUTH_HOST_STORAGE_KEY);
    } catch {
      // Ignore
    }
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1'
    ) {
      return false;
    }
    window.localStorage.setItem(APK_OAUTH_HOST_STORAGE_KEY, parsed.origin);
    return true;
  } catch {
    return false;
  }
}

// Dedicated secondary Firebase Auth instance using default browser persistence (NOT inMemoryPersistence,
// which breaks Firebase's /__/auth/handler popup state handoff with "The requested action is invalid").
// Keeping a separate named app isolates Drive OAuth from the main app/Firestore user session.
let driveAuthInstance: Auth | null = null;

function getDriveAuth(): Auth {
  if (driveAuthInstance) {
    return driveAuthInstance;
  }

  let driveApp: FirebaseApp;
  const existing = getApps().find((a) => a.name === DRIVE_AUTH_APP_NAME);
  if (existing) {
    driveApp = existing;
  } else {
    try {
      driveApp = initializeApp(firebaseConfig, DRIVE_AUTH_APP_NAME);
    } catch {
      driveApp = getApp(DRIVE_AUTH_APP_NAME);
    }
  }

  driveAuthInstance = getAuth(driveApp);
  return driveAuthInstance;
}

export function setDriveAccessToken(
  token: string | null,
  expiresInSeconds = 3500,
  grantedScopes: string[] = [],
): void {
  cachedDriveAccessToken = token;
  cachedDriveTokenExpiresAt = token ? Date.now() + Math.max(60, expiresInSeconds - 60) * 1000 : 0;
  cachedGrantedScopes = token ? grantedScopes : [];
  notifyDriveTokenListeners();
}

export function getDriveAccessToken(): string | null {
  if (!cachedDriveAccessToken) return null;
  if (cachedDriveTokenExpiresAt > 0 && Date.now() >= cachedDriveTokenExpiresAt) {
    cachedDriveAccessToken = null;
    cachedDriveTokenExpiresAt = 0;
    cachedGrantedScopes = [];
    return null;
  }
  return cachedDriveAccessToken;
}

export function hasDrivePickerScope(): boolean {
  if (!getDriveAccessToken()) return false;
  if (cachedGrantedScopes.length === 0) return true;
  return DRIVE_SCOPES.every((scope) => cachedGrantedScopes.includes(scope));
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  cachedDriveTokenExpiresAt = 0;
  cachedGrantedScopes = [];
  notifyDriveTokenListeners();
}

export function disconnectGoogleDrive(): void {
  const token = cachedDriveAccessToken;
  clearDriveAccessToken();

  if (token) {
    void fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    }).catch(() => undefined);
  }

  if (driveAuthInstance) {
    void signOut(driveAuthInstance).catch(() => undefined);
  }
}

export interface DriveOAuthConfigInfo {
  isConfigured: boolean;
  projectId: string;
  authDomain: string;
  clientId: string;
  scopes: readonly string[];
  consentConsoleUrl: string;
  credentialsConsoleUrl: string;
  firebaseAuthDomainsUrl: string;
}

export function getDriveOAuthConfig(): DriveOAuthConfigInfo {
  const projectId = firebaseConfig.projectId || '';
  const authDomain = firebaseConfig.authDomain || '';
  const clientId = firebaseConfig.oAuthClientId || '';
  const projectQuery = projectId ? `?project=${encodeURIComponent(projectId)}` : '';
  return {
    isConfigured: Boolean(authDomain && firebaseConfig.apiKey),
    projectId,
    authDomain,
    clientId,
    scopes: DRIVE_SCOPES,
    consentConsoleUrl: `https://console.cloud.google.com/auth/audience${projectQuery}`,
    credentialsConsoleUrl: `https://console.cloud.google.com/apis/credentials${projectQuery}`,
    firebaseAuthDomainsUrl: projectId
      ? `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/authentication/settings`
      : 'https://console.firebase.google.com/',
  };
}

export interface DomainAuthorizationStatus {
  hostname: string;
  authorized: boolean | null;
  authorizedDomains: string[];
}

export async function checkFirebaseDomainAuthorized(): Promise<DomainAuthorizationStatus> {
  const hostname =
    typeof window !== 'undefined' ? window.location.hostname.trim().toLowerCase() : '';
  if (!hostname || !firebaseConfig.apiKey) {
    return { hostname, authorized: null, authorizedDomains: [] };
  }
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { hostname, authorized: null, authorizedDomains: [] };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
    );
    if (!res.ok) {
      return { hostname, authorized: null, authorizedDomains: [] };
    }
    const data = (await res.json()) as { authorizedDomains?: string[] };
    const domains = Array.isArray(data.authorizedDomains)
      ? data.authorizedDomains.map((d) => String(d).trim().toLowerCase()).filter(Boolean)
      : [];
    if (domains.length === 0) {
      return { hostname, authorized: null, authorizedDomains: [] };
    }
    const isMatch = domains.some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
    );
    return { hostname, authorized: isMatch, authorizedDomains: domains };
  } catch {
    return { hostname, authorized: null, authorizedDomains: [] };
  }
}

async function verifyTokenScopesAndExpiry(
  accessToken: string,
): Promise<{ expiresIn: number; scopes: string[] }> {
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`,
    );
    if (!res.ok) {
      return { expiresIn: 3500, scopes: [] };
    }
    const info = (await res.json()) as { expires_in?: string | number; scope?: string };
    const scopes = (info.scope || '').split(/\s+/).filter(Boolean);
    const expiresIn = Number(info.expires_in) || 3500;
    return { expiresIn, scopes };
  } catch {
    return { expiresIn: 3500, scopes: [] };
  }
}

// ---------- Pending APK System-Browser OAuth State Management ----------

interface PendingApkOAuth {
  state: string;
  createdAt: number;
  resolve?: (token: string) => void;
  reject?: (err: Error) => void;
  timeoutId?: number;
}

let pendingApkOAuth: PendingApkOAuth | null = null;

function generateCsrfState(): string {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function persistPendingState(state: string, createdAt: number): void {
  try {
    window.sessionStorage.setItem(
      APK_OAUTH_PENDING_STATE_KEY,
      JSON.stringify({ state, createdAt }),
    );
  } catch {
    // Ignore storage quota / privacy errors
  }
}

function readPersistedPendingState(): { state: string; createdAt: number } | null {
  try {
    const raw = window.sessionStorage.getItem(APK_OAUTH_PENDING_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: string; createdAt?: number };
    if (
      typeof parsed.state === 'string' &&
      typeof parsed.createdAt === 'number' &&
      Date.now() - parsed.createdAt <= APK_OAUTH_STATE_TTL_MS
    ) {
      return { state: parsed.state, createdAt: parsed.createdAt };
    }
    return null;
  } catch {
    return null;
  }
}

function clearPendingState(): void {
  if (pendingApkOAuth?.timeoutId) {
    window.clearTimeout(pendingApkOAuth.timeoutId);
  }
  pendingApkOAuth = null;
  try {
    window.sessionStorage.removeItem(APK_OAUTH_PENDING_STATE_KEY);
  } catch {
    // Ignore
  }
}

export function cancelPendingApkOAuth(): void {
  const reject = pendingApkOAuth?.reject;
  clearPendingState();
  reject?.(new Error('Google Drive সংযোগ বাতিল করা হয়েছে।'));
}

function startApkBrowserOAuth(
  loginHint?: string,
  options?: { forceConsent?: boolean; selectAccount?: boolean },
): Promise<string> {
  // Cancel any stale pending request
  if (pendingApkOAuth) {
    clearPendingState();
  }

  const state = generateCsrfState();
  const createdAt = Date.now();
  const bridgeOrigin = getApkOAuthBridgeOrigin();
  const params = new URLSearchParams({
    apk_oauth: '1',
    state,
    prompt: options?.forceConsent ? 'consent' : 'select_account',
  });
  if (loginHint?.trim()) {
    params.set('login_hint', loginHint.trim().toLowerCase());
  }

  const authUrl = `${bridgeOrigin}/?${params.toString()}`;
  persistPendingState(state, createdAt);

  return new Promise<string>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      const active = pendingApkOAuth;
      if (active?.state === state) {
        clearPendingState();
        reject(
          new Error(
            'Chrome ব্রাউজার থেকে অনুমতি ফিরে আসতে বেশি সময় লেগেছে। আবার চেষ্টা করুন।',
          ),
        );
      }
    }, 5 * 60 * 1000);

    pendingApkOAuth = { state, createdAt, resolve, reject, timeoutId };

    const opened = openExternalHttpsUrl(authUrl);
    if (!opened) {
      clearPendingState();
      reject(
        new Error('ফোনের Chrome ব্রাউজার খোলা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'),
      );
    }
  });
}

/**
 * Handles the com.grihakosh.app://oauth-return#... deep link sent back from Chrome.
 */
export async function handleApkOAuthReturnUrl(rawUrl: string): Promise<boolean> {
  if (!rawUrl || !rawUrl.startsWith(APK_OAUTH_RETURN_SCHEME)) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  const hashRaw = parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash;
  const fragmentParams = new URLSearchParams(hashRaw);
  const queryParams = parsed.searchParams;
  const getParam = (name: string) => fragmentParams.get(name) || queryParams.get(name) || '';

  const returnedState = getParam('state');
  const accessToken = getParam('access_token');
  const errorCode = getParam('error');
  const expiresIn = Number(getParam('expires_in')) || 3500;
  const rawScope = getParam('scope');
  const scopes = rawScope ? rawScope.split(/\s+/).filter(Boolean) : [];

  const active = pendingApkOAuth;
  const persisted = readPersistedPendingState();
  const expectedState = active?.state || persisted?.state || '';

  if (!expectedState || !returnedState || returnedState !== expectedState) {
    const reject = active?.reject;
    clearPendingState();
    reject?.(new Error('নিরাপত্তা যাচাই (state) মেলেনি। অনুগ্রহ করে আবার সংযুক্ত করুন।'));
    return true;
  }

  if (errorCode) {
    const reject = active?.reject;
    clearPendingState();
    const mapped =
      errorCode === 'access_denied'
        ? new Error('OAUTH_ACCESS_DENIED')
        : new Error(decodeURIComponent(errorCode));
    reject?.(mapped);
    return true;
  }

  if (!accessToken) {
    const reject = active?.reject;
    clearPendingState();
    reject?.(new Error('Google Drive অ্যাক্সেস টোকেন পাওয়া যায়নি। আবার চেষ্টা করুন।'));
    return true;
  }

  const resolve = active?.resolve;
  const reject = active?.reject;
  clearPendingState();

  try {
    const verified = await verifyTokenScopesAndExpiry(accessToken);
    const effectiveScopes = verified.scopes.length > 0 ? verified.scopes : scopes;
    const effectiveExpiry = verified.expiresIn || expiresIn;

    if (
      effectiveScopes.length > 0 &&
      !DRIVE_SCOPES.every((scope) => effectiveScopes.includes(scope))
    ) {
      throw new Error('DRIVE_SCOPE_MISSING');
    }

    setDriveAccessToken(accessToken, effectiveExpiry, effectiveScopes);
    resolve?.(accessToken);
  } catch (err) {
    reject?.(err instanceof Error ? err : new Error('Google Drive টোকেন যাচাই করা যায়নি।'));
  }

  return true;
}

/**
 * Direct Firebase popup OAuth (used on Web browsers and inside the Chrome ?apk_oauth=1 bridge page).
 */
export async function connectGoogleDrivePopupDirect(
  loginHint?: string,
  options?: { forceConsent?: boolean; selectAccount?: boolean },
): Promise<{ accessToken: string; expiresIn: number; scopes: string[] }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('ইন্টারনেট সংযোগ পাওয়া যায়নি। অনলাইন হয়ে আবার চেষ্টা করুন।');
  }

  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }

  const normalizedHint = loginHint?.trim().toLowerCase() || undefined;
  const customParams: Record<string, string> = {
    prompt: options?.forceConsent ? 'consent' : 'select_account',
  };
  if (normalizedHint) {
    customParams.login_hint = normalizedHint;
  }
  provider.setCustomParameters(customParams);

  const primaryUser = primaryAuth.currentUser;
  const primaryEmail = primaryUser?.email?.trim().toLowerCase();
  const shouldUsePrimaryUser = Boolean(
    primaryUser &&
      normalizedHint &&
      primaryEmail === normalizedHint &&
      !options?.selectAccount,
  );

  try {
    const result = shouldUsePrimaryUser && primaryUser
      ? await reauthenticateWithPopup(primaryUser, provider, browserPopupRedirectResolver)
      : await signInWithPopup(getDriveAuth(), provider, browserPopupRedirectResolver);

    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;

    if (!accessToken) {
      throw new Error('Google Drive অ্যাক্সেস টোকেন পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
    }

    const { expiresIn, scopes } = await verifyTokenScopesAndExpiry(accessToken);
    if (scopes.length > 0 && !DRIVE_SCOPES.every((scope) => scopes.includes(scope))) {
      throw new Error('DRIVE_SCOPE_MISSING');
    }

    return { accessToken, expiresIn, scopes };
  } catch (err) {
    if (err instanceof Error && err.message === 'DRIVE_SCOPE_MISSING') {
      throw err;
    }

    const code = (err as { code?: string })?.code || '';
    const message = (err instanceof Error ? err.message : String(err)).toLowerCase();

    if (code === 'auth/popup-blocked') {
      throw new Error(
        'ব্রাউজার পপ-আপ ব্লক করেছে। অনুগ্রহ করে পপ-আপ অনুমতি দিয়ে আবার চেষ্টা করুন।',
      );
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('Google Drive সংযোগের পপ-আপটি বন্ধ করা হয়েছে।');
    }
    if (code === 'auth/network-request-failed') {
      throw new Error('ইন্টারনেট সংযোগ পাওয়া যায়নি। অনলাইন হয়ে আবার চেষ্টা করুন।');
    }
    if (
      code === 'auth/unauthorized-domain' ||
      code === 'auth/bad-request' ||
      message.includes('origin_mismatch') ||
      message.includes('requested action is invalid')
    ) {
      throw new Error('OAUTH_ORIGIN_MISMATCH');
    }
    if (
      code === 'auth/access-denied' ||
      code === 'auth/user-disabled' ||
      message.includes('access_denied')
    ) {
      throw new Error('OAUTH_ACCESS_DENIED');
    }
    if (code === 'auth/user-mismatch') {
      throw new Error(
        'ভিন্ন Google অ্যাকাউন্ট নির্বাচন করা হয়েছে। নির্ধারিত Gmail আইডিটি বেছে আবার চেষ্টা করুন।',
      );
    }
    if (isMissingInitialStateError(err)) {
      throw new Error('AUTH_MISSING_INITIAL_STATE');
    }
    if (code === 'auth/operation-not-supported-in-this-environment') {
      throw new Error('WEBVIEW_STORAGE_PARTITIONED');
    }

    throw new Error(
      err instanceof Error ? err.message : 'Google Drive সংযোগ সম্পন্ন করা যায়নি।',
    );
  }
}

export async function connectGoogleDrive(
  loginHint?: string,
  options?: { forceConsent?: boolean; selectAccount?: boolean },
): Promise<string> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('ইন্টারনেট সংযোগ পাওয়া যায়নি। অনলাইন হয়ে আবার চেষ্টা করুন।');
  }

  // On Capacitor Android APK, run OAuth inside the real system browser (Chrome)
  // and return the token to memory via com.grihakosh.app://oauth-return deep link.
  if (isCapacitorNativeApp()) {
    return startApkBrowserOAuth(loginHint, options);
  }

  const { accessToken, expiresIn, scopes } = await connectGoogleDrivePopupDirect(
    loginHint,
    options,
  );
  setDriveAccessToken(accessToken, expiresIn, scopes);
  return accessToken;
}
