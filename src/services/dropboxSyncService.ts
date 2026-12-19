import { Capacitor } from '@capacitor/core';
import {
  buildDateTimeBackupFilename,
  parseBackupFromJson,
  serializeBackupToJson,
  type DriveBackupFileMeta,
  type DriveSyncMode,
  type FamilyBudgetBackupPayload,
} from './driveSyncService';

export interface DropboxConfig {
  appKey: string;
  folderPath: string;
  connectedEmail?: string;
  connectedName?: string;
  rememberSession: boolean;
  lastVerifiedAt?: string;
  updatedAt: string;
}

export interface DropboxUserProfile {
  email: string;
  displayName: string;
}

export interface DropboxBackupFileMeta extends DriveBackupFileMeta {
  pathLower?: string;
  pathDisplay?: string;
}

interface CachedAccessToken {
  token: string;
  expiresAt: number;
}

interface PendingNativePkce {
  uid: string;
  state: string;
  codeVerifier: string;
  appKey: string;
  redirectUri: string;
  rememberSession: boolean;
  expiresAt: number;
}

const DROPBOX_AUTHORIZE_URL = 'https://www.dropbox.com/oauth2/authorize';
const DROPBOX_TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';
const DROPBOX_REVOKE_URL = 'https://api.dropboxapi.com/2/auth/token/revoke';
const DROPBOX_ACCOUNT_URL = 'https://api.dropboxapi.com/2/users/get_current_account';
const DROPBOX_LIST_FOLDER_URL = 'https://api.dropboxapi.com/2/files/list_folder';
const DROPBOX_UPLOAD_URL = 'https://content.dropboxapi.com/2/files/upload';
const DROPBOX_DOWNLOAD_URL = 'https://content.dropboxapi.com/2/files/download';

const DROPBOX_SCOPES = 'account_info.read files.metadata.read files.content.read files.content.write';
const DEFAULT_FOLDER_PATH = '/Grihakosh Backups';
export const DROPBOX_NATIVE_REDIRECT_URI = 'com.grihakosh.app://dropbox-auth';

const PKCE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const ACCESS_TOKEN_BUFFER_MS = 60 * 1000; // Refresh 60s before expiry

// Access tokens strictly stay in JS memory (never written to localStorage/sessionStorage).
const accessTokenCache = new Map<string, CachedAccessToken>();
// In-memory refresh token fallback when user does not opt into device persistence.
const memoryRefreshTokens = new Map<string, string>();

function getConfigStorageKey(uid: string): string {
  return `grihakosh_dropbox_config_${uid}`;
}

function getRefreshTokenStorageKey(uid: string): string {
  return `grihakosh_dropbox_refresh_${uid}`;
}

function getNativePendingPkceKey(): string {
  return 'grihakosh_dropbox_native_pkce';
}

export function getDropboxWebRedirectUri(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/auth-callback.html`;
}

export function getDropboxRedirectUri(): string {
  if (Capacitor.isNativePlatform()) {
    return DROPBOX_NATIVE_REDIRECT_URI;
  }
  return getDropboxWebRedirectUri();
}

export function validateDropboxAppKey(rawKey: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { valid: false, error: 'Dropbox App Key লিখুন।' };
  }
  if (!/^[A-Za-z0-9]{10,40}$/.test(trimmed)) {
    return {
      valid: false,
      error: 'সঠিক Dropbox App Key দিন (সাধারণত ১৫ অক্ষরের ইংরেজি ও সংখ্যা)।',
    };
  }
  return { valid: true, normalized: trimmed };
}

export function normalizeDropboxFolderPath(rawPath?: string): string {
  const trimmed = (rawPath || '').trim();
  if (!trimmed || trimmed === '/') {
    return '';
  }
  const segments = trimmed
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map((seg) => seg.replace(/[<>:"|?*]/g, '-').slice(0, 64))
    .filter(Boolean);

  if (segments.length === 0) return '';
  return `/${segments.join('/')}`;
}

export function getDropboxDisplayFolderPath(folderPath?: string): string {
  const normalized = normalizeDropboxFolderPath(folderPath);
  return normalized || '/';
}

export function buildDropboxSafeBackupFilename(syncDate = new Date()): string {
  // Replace ":" with "-" for cross-platform Windows/Android/Dropbox sync safety
  return buildDateTimeBackupFilename(syncDate).replace(/:/g, '-');
}

function escapeDropboxApiArg(obj: unknown): string {
  return JSON.stringify(obj).replace(/[\u007f-\uffff]/g, (ch) => {
    const code = ch.charCodeAt(0).toString(16).padStart(4, '0');
    return `\\u${code}`;
  });
}

function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateRandomBase64Url(byteLength = 32): string {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    throw new Error('নিরাপদ OAuth টোকেন তৈরির সুবিধা এই ব্রাউজারে উপলব্ধ নয়।');
  }
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

async function computeS256Challenge(verifier: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('PKCE নিরাপত্তা (Web Crypto API) এই ব্রাউজারে উপলব্ধ নয়। HTTPS ব্যবহার করুন।');
  }
  const encoded = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return toBase64Url(new Uint8Array(digest));
}

export function loadDropboxConfig(uid?: string): DropboxConfig | null {
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getConfigStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DropboxConfig>;
    if (!parsed || typeof parsed.appKey !== 'string') return null;
    const keyCheck = validateDropboxAppKey(parsed.appKey);
    if (!keyCheck.valid || !keyCheck.normalized) return null;
    return {
      appKey: keyCheck.normalized,
      folderPath:
        typeof parsed.folderPath === 'string'
          ? normalizeDropboxFolderPath(parsed.folderPath)
          : normalizeDropboxFolderPath(DEFAULT_FOLDER_PATH),
      connectedEmail: typeof parsed.connectedEmail === 'string' ? parsed.connectedEmail : undefined,
      connectedName: typeof parsed.connectedName === 'string' ? parsed.connectedName : undefined,
      rememberSession: parsed.rememberSession !== false,
      lastVerifiedAt: typeof parsed.lastVerifiedAt === 'string' ? parsed.lastVerifiedAt : undefined,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveDropboxConfig(uid: string, config: DropboxConfig | null): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    const key = getConfigStorageKey(uid);
    if (!config) {
      window.localStorage.removeItem(key);
      return;
    }
    const keyCheck = validateDropboxAppKey(config.appKey);
    if (!keyCheck.valid || !keyCheck.normalized) return;
    window.localStorage.setItem(
      key,
      JSON.stringify({
        ...config,
        appKey: keyCheck.normalized,
        folderPath: normalizeDropboxFolderPath(config.folderPath),
        updatedAt: new Date().toISOString(),
      }),
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function saveRefreshToken(uid: string, refreshToken: string | null, persistOnDevice: boolean): void {
  if (!uid) return;
  if (!refreshToken) {
    memoryRefreshTokens.delete(uid);
    try {
      window.localStorage.removeItem(getRefreshTokenStorageKey(uid));
    } catch {
      // Ignore storage errors
    }
    return;
  }
  memoryRefreshTokens.set(uid, refreshToken);
  if (typeof window === 'undefined') return;
  try {
    if (persistOnDevice) {
      window.localStorage.setItem(getRefreshTokenStorageKey(uid), refreshToken);
    } else {
      window.localStorage.removeItem(getRefreshTokenStorageKey(uid));
    }
  } catch {
    // Ignore storage errors
  }
}

function loadRefreshToken(uid?: string): string | null {
  if (!uid) return null;
  const mem = memoryRefreshTokens.get(uid);
  if (mem) return mem;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getRefreshTokenStorageKey(uid));
    if (raw && raw.trim().length >= 10) {
      const token = raw.trim();
      memoryRefreshTokens.set(uid, token);
      return token;
    }
    return null;
  } catch {
    return null;
  }
}

export function getDropboxCachedAccessToken(uid?: string): string | null {
  if (!uid) return null;
  const entry = accessTokenCache.get(uid);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now() + ACCESS_TOKEN_BUFFER_MS) {
    accessTokenCache.delete(uid);
    return null;
  }
  return entry.token;
}

export function isDropboxConfiguredAndLinked(uid?: string): boolean {
  if (!uid) return false;
  const cfg = loadDropboxConfig(uid);
  if (!cfg) return false;
  return Boolean(getDropboxCachedAccessToken(uid) || loadRefreshToken(uid));
}

export function clearDropboxInMemorySession(): void {
  accessTokenCache.clear();
  memoryRefreshTokens.clear();
}

export function getDefaultDropboxFolderPath(): string {
  return DEFAULT_FOLDER_PATH;
}

interface DropboxTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

async function exchangeAuthCode(params: {
  uid: string;
  appKey: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  rememberSession: boolean;
}): Promise<string> {
  const res = await fetch(DROPBOX_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      code: params.code,
      grant_type: 'authorization_code',
      client_id: params.appKey,
      code_verifier: params.codeVerifier,
      redirect_uri: params.redirectUri,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as DropboxTokenResponse;
  if (!res.ok || !data.access_token) {
    throw new Error(
      data.error_description || data.error || 'Dropbox টোকেন সংগ্রহ করা যায়নি। App Key ও Redirect URI যাচাই করুন।',
    );
  }

  const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 14400;
  accessTokenCache.set(params.uid, {
    token: data.access_token,
    expiresAt: Date.now() + expiresInSec * 1000,
  });

  if (data.refresh_token) {
    saveRefreshToken(params.uid, data.refresh_token, params.rememberSession);
  }

  return data.access_token;
}

export async function refreshDropboxAccessToken(uid: string): Promise<string> {
  const cfg = loadDropboxConfig(uid);
  const refreshToken = loadRefreshToken(uid);
  if (!cfg || !refreshToken) {
    throw new Error('DROPBOX_AUTH_EXPIRED');
  }

  const res = await fetch(DROPBOX_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: cfg.appKey,
    }),
  });

  if (res.status === 400 || res.status === 401) {
    const errBody = (await res.json().catch(() => ({}))) as DropboxTokenResponse;
    if (errBody.error === 'invalid_grant') {
      accessTokenCache.delete(uid);
      saveRefreshToken(uid, null, false);
      throw new Error('DROPBOX_AUTH_EXPIRED');
    }
    throw new Error(errBody.error_description || errBody.error || 'Dropbox সেশন নবায়ন করা যায়নি।');
  }

  const data = (await res.json().catch(() => ({}))) as DropboxTokenResponse;
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Dropbox সেশন নবায়ন করা যায়নি।');
  }

  const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 14400;
  accessTokenCache.set(uid, {
    token: data.access_token,
    expiresAt: Date.now() + expiresInSec * 1000,
  });

  return data.access_token;
}

export async function ensureValidDropboxAccessToken(uid: string): Promise<string> {
  const cached = getDropboxCachedAccessToken(uid);
  if (cached) return cached;
  return refreshDropboxAccessToken(uid);
}

export async function disconnectDropbox(uid: string, removeAppKey = false): Promise<void> {
  const token = getDropboxCachedAccessToken(uid);
  if (token) {
    try {
      await fetch(DROPBOX_REVOKE_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
    } catch {
      // Best-effort revoke
    }
  }
  accessTokenCache.delete(uid);
  saveRefreshToken(uid, null, false);

  const existing = loadDropboxConfig(uid);
  if (removeAppKey) {
    saveDropboxConfig(uid, null);
  } else if (existing) {
    saveDropboxConfig(uid, {
      ...existing,
      connectedEmail: undefined,
      connectedName: undefined,
      lastVerifiedAt: undefined,
    });
  }
}

function savePendingNativePkce(pending: PendingNativePkce | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!pending) {
      window.localStorage.removeItem(getNativePendingPkceKey());
      return;
    }
    window.localStorage.setItem(getNativePendingPkceKey(), JSON.stringify(pending));
  } catch {
    // Ignore storage errors
  }
}

function consumePendingNativePkce(): PendingNativePkce | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getNativePendingPkceKey());
    window.localStorage.removeItem(getNativePendingPkceKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingNativePkce>;
    if (
      !parsed ||
      typeof parsed.uid !== 'string' ||
      typeof parsed.state !== 'string' ||
      typeof parsed.codeVerifier !== 'string' ||
      typeof parsed.appKey !== 'string' ||
      typeof parsed.redirectUri !== 'string' ||
      typeof parsed.expiresAt !== 'number'
    ) {
      return null;
    }
    if (parsed.expiresAt <= Date.now()) return null;
    return {
      uid: parsed.uid,
      state: parsed.state,
      codeVerifier: parsed.codeVerifier,
      appKey: parsed.appKey,
      redirectUri: parsed.redirectUri,
      rememberSession: parsed.rememberSession !== false,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

export async function completeNativeDropboxRedirect(
  callbackUrl: string,
): Promise<{ uid: string; accessToken: string; profile: DropboxUserProfile | null } | null> {
  if (!callbackUrl.startsWith(DROPBOX_NATIVE_REDIRECT_URI)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(callbackUrl);
  } catch {
    throw new Error('Dropbox রিডাইরেক্ট URL পড়া যায়নি।');
  }

  const pending = consumePendingNativePkce();
  if (!pending) {
    throw new Error('Dropbox সংযোগ সেশন মেয়াদোত্তীর্ণ। অনুগ্রহ করে আবার চেষ্টা করুন।');
  }

  const error = parsed.searchParams.get('error');
  const errorDesc = parsed.searchParams.get('error_description');
  if (error) {
    throw new Error(errorDesc || 'Dropbox অনুমোদন বাতিল করা হয়েছে।');
  }

  const code = parsed.searchParams.get('code');
  const incomingState = parsed.searchParams.get('state');
  if (!code || !incomingState || !constantTimeEquals(incomingState, pending.state)) {
    throw new Error('নিরাপত্তা যাচাই (CSRF state) ব্যর্থ হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
  }

  const accessToken = await exchangeAuthCode({
    uid: pending.uid,
    appKey: pending.appKey,
    code,
    codeVerifier: pending.codeVerifier,
    redirectUri: pending.redirectUri,
    rememberSession: pending.rememberSession,
  });

  const profile = await getDropboxAccountProfile(accessToken).catch(() => null);
  const existing = loadDropboxConfig(pending.uid);
  saveDropboxConfig(pending.uid, {
    appKey: pending.appKey,
    folderPath: existing?.folderPath ?? normalizeDropboxFolderPath(DEFAULT_FOLDER_PATH),
    connectedEmail: profile?.email,
    connectedName: profile?.displayName,
    rememberSession: pending.rememberSession,
    lastVerifiedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  return { uid: pending.uid, accessToken, profile };
}

export async function startDropboxPkceConnect(params: {
  uid: string;
  appKey: string;
  folderPath?: string;
  rememberSession: boolean;
}): Promise<{ accessToken: string; profile: DropboxUserProfile | null; launchedExternal?: boolean }> {
  const keyCheck = validateDropboxAppKey(params.appKey);
  if (!keyCheck.valid || !keyCheck.normalized) {
    throw new Error(keyCheck.error || 'অবৈধ Dropbox App Key।');
  }

  const normalizedFolder = normalizeDropboxFolderPath(params.folderPath ?? DEFAULT_FOLDER_PATH);
  const redirectUri = getDropboxRedirectUri();
  const state = generateRandomBase64Url(32);
  const codeVerifier = generateRandomBase64Url(48);
  const codeChallenge = await computeS256Challenge(codeVerifier);

  const authParams = new URLSearchParams({
    client_id: keyCheck.normalized,
    redirect_uri: redirectUri,
    response_type: 'code',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    token_access_type: 'offline',
    state,
    scope: DROPBOX_SCOPES,
  });
  const authorizeUrl = `${DROPBOX_AUTHORIZE_URL}?${authParams.toString()}`;

  saveDropboxConfig(params.uid, {
    appKey: keyCheck.normalized,
    folderPath: normalizedFolder,
    rememberSession: params.rememberSession,
    updatedAt: new Date().toISOString(),
  });

  // On Capacitor Android APK, open system browser and receive redirect via appUrlOpen intent filter
  if (Capacitor.isNativePlatform()) {
    savePendingNativePkce({
      uid: params.uid,
      state,
      codeVerifier,
      appKey: keyCheck.normalized,
      redirectUri,
      rememberSession: params.rememberSession,
      expiresAt: Date.now() + PKCE_TTL_MS,
    });
    window.open(authorizeUrl, '_system');
    return { accessToken: '', profile: null, launchedExternal: true };
  }

  // On web / AI Studio preview iframe, open Dropbox directly in a popup and validate strict same-origin postMessage
  const popup = window.open(authorizeUrl, 'dropbox_oauth_popup', 'width=600,height=720');
  if (!popup) {
    throw new Error('পপ-আপ ব্লক করা হয়েছে। এই সাইটের জন্য পপ-আপ অনুমতি দিয়ে আবার চেষ্টা করুন।');
  }

  const authCode = await new Promise<string>((resolve, reject) => {
    let settled = false;
    let stateConsumed = false;

    const cleanup = () => {
      window.removeEventListener('message', handleMessage);
      window.clearInterval(pollTimer);
      window.clearTimeout(timeoutTimer);
    };

    const handleMessage = (event: MessageEvent) => {
      if (settled) return;
      if (event.origin !== window.location.origin) return;
      if (event.source !== popup) return;

      const data = event.data as {
        type?: string;
        code?: string;
        state?: string;
        error?: string;
      } | null;

      if (!data || typeof data !== 'object') return;

      if (data.type === 'OAUTH_AUTH_ERROR') {
        settled = true;
        cleanup();
        reject(new Error(data.error || 'Dropbox অনুমোদন বাতিল করা হয়েছে।'));
        return;
      }

      if (data.type === 'OAUTH_PKCE_CODE') {
        if (stateConsumed) return;
        stateConsumed = true;
        settled = true;
        cleanup();
        if (
          typeof data.code !== 'string' ||
          typeof data.state !== 'string' ||
          !constantTimeEquals(data.state, state)
        ) {
          reject(new Error('নিরাপত্তা যাচাই (CSRF state) ব্যর্থ হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'));
          return;
        }
        resolve(data.code);
      }
    };

    const pollTimer = window.setInterval(() => {
      if (popup.closed && !settled) {
        settled = true;
        cleanup();
        reject(new Error('Dropbox অনুমোদন উইন্ডোটি বন্ধ করা হয়েছে।'));
      }
    }, 500);

    const timeoutTimer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error('Dropbox অনুমোদনের সময় শেষ হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'));
      }
    }, PKCE_TTL_MS);

    window.addEventListener('message', handleMessage);
  });

  const accessToken = await exchangeAuthCode({
    uid: params.uid,
    appKey: keyCheck.normalized,
    code: authCode,
    codeVerifier,
    redirectUri,
    rememberSession: params.rememberSession,
  });

  const profile = await getDropboxAccountProfile(accessToken).catch(() => null);
  saveDropboxConfig(params.uid, {
    appKey: keyCheck.normalized,
    folderPath: normalizedFolder,
    connectedEmail: profile?.email,
    connectedName: profile?.displayName,
    rememberSession: params.rememberSession,
    lastVerifiedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  return { accessToken, profile };
}

export async function getDropboxAccountProfile(
  accessToken: string,
): Promise<DropboxUserProfile | null> {
  const res = await fetch(DROPBOX_ACCOUNT_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401) {
    throw new Error('DROPBOX_AUTH_EXPIRED');
  }
  if (!res.ok) {
    return null;
  }

  const data = (await res.json().catch(() => null)) as {
    email?: string;
    name?: { display_name?: string };
  } | null;

  if (!data) return null;
  return {
    email: typeof data.email === 'string' ? data.email : '',
    displayName: typeof data.name?.display_name === 'string' ? data.name.display_name : '',
  };
}

export async function listDropboxBackupFiles(
  accessToken: string,
  folderPath?: string,
): Promise<DropboxBackupFileMeta[]> {
  const normalizedFolder = normalizeDropboxFolderPath(folderPath);
  const res = await fetch(DROPBOX_LIST_FOLDER_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      path: normalizedFolder,
      recursive: false,
      include_deleted: false,
      include_mounted_folders: false,
    }),
  });

  if (res.status === 401) {
    throw new Error('DROPBOX_AUTH_EXPIRED');
  }

  if (res.status === 409) {
    const errText = await res.text().catch(() => '');
    if (errText.includes('not_found')) {
      return [];
    }
    throw new Error('Dropbox ফোল্ডারের তালিকা পাওয়া যায়নি।');
  }

  if (!res.ok) {
    throw new Error(`Dropbox ফাইল তালিকা আনা যায়নি (${res.status})।`);
  }

  const data = (await res.json().catch(() => ({}))) as {
    entries?: Array<{
      '.tag'?: string;
      id?: string;
      name?: string;
      path_lower?: string;
      path_display?: string;
      server_modified?: string;
      client_modified?: string;
      size?: number;
    }>;
  };

  const entries = Array.isArray(data.entries) ? data.entries : [];
  return entries
    .filter(
      (entry) =>
        entry['.tag'] === 'file' &&
        typeof entry.name === 'string' &&
        entry.name.startsWith('grihakosh-') &&
        entry.name.endsWith('.json'),
    )
    .map((entry) => ({
      id: entry.path_lower || entry.path_display || entry.id || entry.name || '',
      name: entry.name || '',
      pathLower: entry.path_lower,
      pathDisplay: entry.path_display,
      modifiedTime: entry.server_modified || entry.client_modified,
      createdTime: entry.client_modified || entry.server_modified,
      size: typeof entry.size === 'number' ? String(entry.size) : undefined,
    }))
    .sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || ''))
    .slice(0, 30);
}

export async function uploadDropboxBackup(
  accessToken: string,
  payload: FamilyBudgetBackupPayload,
  folderPath?: string,
  mode: DriveSyncMode = 'manual',
  syncDate = new Date(),
): Promise<DropboxBackupFileMeta> {
  const normalizedFolder = normalizeDropboxFolderPath(folderPath);
  const fileName = buildDropboxSafeBackupFilename(syncDate);
  const fullPath = `${normalizedFolder}/${fileName}`;
  const jsonText = serializeBackupToJson(payload);

  const res = await fetch(DROPBOX_UPLOAD_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/octet-stream',
      'Dropbox-API-Arg': escapeDropboxApiArg({
        path: fullPath,
        mode: 'add',
        autorename: true,
        mute: false,
      }),
    },
    body: jsonText,
  });

  if (res.status === 401) {
    throw new Error('DROPBOX_AUTH_EXPIRED');
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      errText.includes('missing_scope')
        ? 'Dropbox App-এ files.content.write পারমিশন চালু নেই।'
        : `Dropbox-এ ব্যাকআপ আপলোড করা যায়নি (${res.status})।`,
    );
  }

  const meta = (await res.json()) as {
    id?: string;
    name?: string;
    path_lower?: string;
    path_display?: string;
    server_modified?: string;
    client_modified?: string;
    size?: number;
  };

  return {
    id: meta.path_lower || meta.path_display || meta.id || fullPath,
    name: meta.name || fileName,
    pathLower: meta.path_lower,
    pathDisplay: meta.path_display,
    modifiedTime: meta.server_modified || meta.client_modified || payload.syncedAt,
    createdTime: meta.client_modified || payload.syncedAt,
    size: typeof meta.size === 'number' ? String(meta.size) : undefined,
    appProperties: {
      grihakoshApp: 'family-budget',
      syncMode: mode,
      syncedAt: payload.syncedAt,
    },
  };
}

export async function downloadDropboxBackup(
  accessToken: string,
  filePath: string,
): Promise<FamilyBudgetBackupPayload> {
  const trimmed = filePath.trim();
  if (!trimmed.startsWith('/') || trimmed.includes('..')) {
    throw new Error('অবৈধ Dropbox ফাইল পাথ।');
  }

  const res = await fetch(DROPBOX_DOWNLOAD_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Dropbox-API-Arg': escapeDropboxApiArg({ path: trimmed }),
    },
  });

  if (res.status === 401) {
    throw new Error('DROPBOX_AUTH_EXPIRED');
  }
  if (!res.ok) {
    throw new Error(`Dropbox থেকে ব্যাকআপ ডাউনলোড করা যায়নি (${res.status})।`);
  }

  const text = await res.text();
  return parseBackupFromJson(text);
}
