import firebaseConfig from '../../firebase-applet-config.json';
import type {} from '../types/google';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
] as const;

// In-memory cache only (never store OAuth access tokens in localStorage/sessionStorage)
let cachedDriveAccessToken: string | null = null;
let cachedDriveTokenExpiresAt = 0;
let cachedGrantedScopes: string[] = [];
let gisLoadPromise: Promise<void> | null = null;

function loadGoogleIdentityServices(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('ব্রাউজার পরিবেশ পাওয়া যায়নি।'));
  }

  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }

  if (gisLoadPromise) {
    return gisLoadPromise;
  }

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const onReady = () => {
      if (window.google?.accounts?.oauth2) {
        resolve();
      } else {
        gisLoadPromise = null;
        reject(new Error('Google Identity Services লোড করা যায়নি।'));
      }
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );

    if (existingScript) {
      if (window.google?.accounts?.oauth2) {
        resolve();
        return;
      }
      existingScript.addEventListener('load', onReady, { once: true });
      existingScript.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new Error('Google লগইন স্ক্রিপ্ট লোড করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = onReady;
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Google লগইন স্ক্রিপ্ট লোড করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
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
  if (token && typeof window !== 'undefined' && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token);
    } catch {
      // Ignore revoke failures
    }
  }
}

export interface DriveOAuthConfigInfo {
  isConfigured: boolean;
  projectId: string;
  clientId: string;
  scopes: readonly string[];
  consentConsoleUrl: string;
  credentialsConsoleUrl: string;
}

export function getDriveOAuthConfig(): DriveOAuthConfigInfo {
  const projectId = firebaseConfig.projectId || '';
  const clientId = firebaseConfig.oAuthClientId || '';
  const projectQuery = projectId ? `?project=${encodeURIComponent(projectId)}` : '';
  return {
    isConfigured: Boolean(clientId),
    projectId,
    clientId,
    scopes: DRIVE_SCOPES,
    consentConsoleUrl: `https://console.cloud.google.com/auth/audience${projectQuery}`,
    credentialsConsoleUrl: `https://console.cloud.google.com/apis/credentials${projectQuery}`,
  };
}

export async function connectGoogleDrive(
  loginHint?: string,
  options?: { forceConsent?: boolean; selectAccount?: boolean },
): Promise<string> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('ইন্টারনেট সংযোগ পাওয়া যায়নি। অনলাইন হয়ে আবার চেষ্টা করুন।');
  }

  const clientId = firebaseConfig.oAuthClientId;
  if (!clientId) {
    throw new Error('Google OAuth Client ID কনফিগার করা নেই।');
  }

  await loadGoogleIdentityServices();

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth ক্লায়েন্ট প্রস্তুত নয়।');
  }

  const normalizedHint = loginHint?.trim().toLowerCase() || undefined;

  return new Promise<string>((resolve, reject) => {
    let settled = false;

    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPES.join(' '),
      include_granted_scopes: false,
      ...(normalizedHint ? { hint: normalizedHint } : {}),
      callback: (response) => {
        if (settled) return;
        settled = true;

        if (response.error) {
          const desc = (response.error_description || '').toLowerCase();
          if (response.error === 'access_denied') {
            reject(new Error('OAUTH_ACCESS_DENIED'));
            return;
          }
          if (
            response.error === 'invalid_origin' ||
            response.error === 'origin_mismatch' ||
            response.error === 'redirect_uri_mismatch' ||
            desc.includes('origin') ||
            desc.includes('redirect_uri')
          ) {
            reject(new Error('OAUTH_ORIGIN_MISMATCH'));
            return;
          }
          reject(
            new Error(
              response.error_description ||
                `Google Drive সংযোগ ব্যর্থ হয়েছে (${response.error})।`,
            ),
          );
          return;
        }

        if (!response.access_token) {
          reject(new Error('Google Drive অ্যাক্সেস টোকেন পাওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'));
          return;
        }

        const grantedScopes = (response.scope || '').split(/\s+/).filter(Boolean);
        const hasAllRequiredScopes =
          grantedScopes.length > 0
            ? DRIVE_SCOPES.every((scope) => grantedScopes.includes(scope))
            : typeof oauth2.hasGrantedAllScopes === 'function'
            ? oauth2.hasGrantedAllScopes(response, DRIVE_SCOPES[0], DRIVE_SCOPES[1])
            : true;

        if (!hasAllRequiredScopes) {
          reject(new Error('DRIVE_SCOPE_MISSING'));
          return;
        }

        setDriveAccessToken(response.access_token, response.expires_in, grantedScopes);
        resolve(response.access_token);
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;

        if (err.type === 'popup_failed_to_open') {
          reject(
            new Error(
              'ব্রাউজার পপ-আপ ব্লক করেছে। অনুগ্রহ করে পপ-আপ অনুমতি দিয়ে আবার চেষ্টা করুন।',
            ),
          );
          return;
        }
        if (err.type === 'popup_closed') {
          reject(new Error('Google Drive সংযোগের পপ-আপটি বন্ধ করা হয়েছে।'));
          return;
        }
        const msg = (err.message || '').toLowerCase();
        if (msg.includes('origin') || msg.includes('redirect_uri')) {
          reject(new Error('OAUTH_ORIGIN_MISMATCH'));
          return;
        }
        reject(new Error(err.message || 'Google Drive সংযোগ সম্পন্ন করা যায়নি।'));
      },
    });

    const overrideConfig: { prompt?: string; hint?: string } = {};
    if (options?.forceConsent && options?.selectAccount) {
      overrideConfig.prompt = 'consent select_account';
    } else if (options?.forceConsent) {
      overrideConfig.prompt = 'consent';
    } else if (options?.selectAccount || !normalizedHint) {
      overrideConfig.prompt = 'select_account';
    }
    if (normalizedHint) {
      overrideConfig.hint = normalizedHint;
    }

    client.requestAccessToken(overrideConfig);
  });
}
