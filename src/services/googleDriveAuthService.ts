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
import {
  authorizeNativeGoogleDrive,
  isNativeAndroidDriveAuthAvailable,
  loadNativeDriveEmail,
  saveNativeDriveEmail,
} from './nativeGoogleDriveAuth';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
] as const;

const DRIVE_AUTH_APP_NAME = 'grihakosh-drive-oauth';

// In-memory cache only (never store OAuth access tokens in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let cachedDriveTokenExpiresAt = 0;
let cachedGrantedScopes: string[] = [];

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

export async function trySilentNativeDriveConnect(uid?: string): Promise<string | null> {
  if (!isNativeAndroidDriveAuthAvailable()) return null;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;

  const preferredEmail = loadNativeDriveEmail(uid) || undefined;
  try {
    const nativeResult = await authorizeNativeGoogleDrive({
      email: preferredEmail,
      interactive: false,
      scopes: DRIVE_SCOPES,
    });
    if (nativeResult.needsResolution || !nativeResult.accessToken) {
      return null;
    }
    const { expiresIn, scopes } = await verifyTokenScopesAndExpiry(nativeResult.accessToken);
    if (scopes.length > 0 && !DRIVE_SCOPES.every((scope) => scopes.includes(scope))) {
      return null;
    }
    setDriveAccessToken(nativeResult.accessToken, expiresIn, scopes);
    if (uid && nativeResult.email) {
      saveNativeDriveEmail(uid, nativeResult.email);
    }
    return nativeResult.accessToken;
  } catch {
    return null;
  }
}

export async function connectGoogleDriveNative(
  loginHint?: string,
  uid?: string,
): Promise<{ accessToken: string; email?: string }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('ইন্টারনেট সংযোগ পাওয়া যায়নি। অনলাইন হয়ে আবার চেষ্টা করুন।');
  }

  const normalizedHint = loginHint?.trim().toLowerCase() || undefined;
  const nativeResult = await authorizeNativeGoogleDrive({
    email: normalizedHint,
    interactive: true,
    scopes: DRIVE_SCOPES,
  });

  if (!nativeResult.accessToken) {
    throw new Error('Google Drive অ্যাক্সেস টোকেন পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।');
  }

  const { expiresIn, scopes } = await verifyTokenScopesAndExpiry(nativeResult.accessToken);
  if (scopes.length > 0 && !DRIVE_SCOPES.every((scope) => scopes.includes(scope))) {
    throw new Error('DRIVE_SCOPE_MISSING');
  }

  setDriveAccessToken(nativeResult.accessToken, expiresIn, scopes);
  if (uid && (nativeResult.email || normalizedHint)) {
    saveNativeDriveEmail(uid, nativeResult.email || normalizedHint || '');
  }
  return { accessToken: nativeResult.accessToken, email: nativeResult.email };
}

export async function connectGoogleDrive(
  loginHint?: string,
  options?: { forceConsent?: boolean; selectAccount?: boolean },
): Promise<string> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('ইন্টারনেট সংযোগ পাওয়া যায়নি। অনলাইন হয়ে আবার চেষ্টা করুন।');
  }

  // On Capacitor Android APK, use Google Play Services native AuthorizationClient directly
  // (bypasses WebView popups and Firebase Authorized Domains / localhost completely).
  if (isNativeAndroidDriveAuthAvailable()) {
    const uid = primaryAuth.currentUser?.uid;
    const nativeAuth = await connectGoogleDriveNative(
      options?.selectAccount ? undefined : loginHint,
      uid,
    );
    return nativeAuth.accessToken;
  }

  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }

  const normalizedHint = loginHint?.trim().toLowerCase() || undefined;
  const customParams: Record<string, string> = {
    // Use a single standard OAuth prompt value to prevent Firebase /__/auth/handler bad-request errors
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

    setDriveAccessToken(accessToken, expiresIn, scopes);
    return accessToken;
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
    if (code === 'auth/operation-not-supported-in-this-environment') {
      throw new Error(
        'এই ব্রাউজার বা অ্যাপ পরিবেশে Google পপ-আপ সংযোগ সমর্থিত নয়। অনুগ্রহ করে Chrome ব্রাউজারে খুলুন।',
      );
    }

    throw new Error(
      err instanceof Error ? err.message : 'Google Drive সংযোগ সম্পন্ন করা যায়নি।',
    );
  }
}
