import {
  buildDateTimeBackupFilename,
  parseBackupFromJson,
  serializeBackupToJson,
  type DriveBackupFileMeta,
  type DriveSyncMode,
  type FamilyBudgetBackupPayload,
} from './driveSyncService';

export interface AppsScriptBridgeConfig {
  customEmail: string;
  webAppUrl: string;
  secretKey: string;
  connectedEmail?: string;
  folderName?: string;
  lastVerifiedAt?: string;
  updatedAt: string;
}

const DEFAULT_FOLDER_NAME = 'Grihakosh Backups';
const ALLOWED_HOSTS = new Set(['script.google.com', 'script.googleusercontent.com']);

function getBridgeStorageKey(uid: string): string {
  return `grihakosh_apps_script_bridge_${uid}`;
}

export function validateAppsScriptWebAppUrl(rawUrl: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Google Apps Script Web App URL লিখুন।' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'সঠিক Web App URL দিন (যেমন: https://script.google.com/macros/s/.../exec)।',
    };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'শুধু নিরাপদ HTTPS Web App URL অনুমোদিত।' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_HOSTS.has(hostname)) {
    return {
      valid: false,
      error: 'শুধু script.google.com-এর বৈধ Apps Script Web App URL ব্যবহার করা যাবে।',
    };
  }

  if (!/^\/macros\/(?:u\/\d+\/)?s\/[A-Za-z0-9_-]+\/exec$/.test(parsed.pathname)) {
    return {
      valid: false,
      error: 'URL-টি অবশ্যই /macros/s/.../exec দিয়ে শেষ হতে হবে (Web App Deploy URL ব্যবহার করুন)।',
    };
  }

  // Strip query/hash so secret/parameters are never passed via URL
  parsed.search = '';
  parsed.hash = '';
  return { valid: true, normalized: parsed.toString() };
}

export function generateBridgeSecretKey(length = 24): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    throw new Error('নিরাপদ Secret Key তৈরির সুবিধা এই ব্রাউজারে উপলব্ধ নয়। অনুগ্রহ করে নিজে লিখুন।');
  }
  let result = '';
  for (let i = 0; i < bytes.length; i += 1) {
    result += alphabet[bytes[i] % alphabet.length];
  }
  return `gk_${result}`;
}

export function loadAppsScriptBridgeConfig(uid?: string): AppsScriptBridgeConfig | null {
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getBridgeStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AppsScriptBridgeConfig>;
    if (!parsed || typeof parsed.webAppUrl !== 'string' || typeof parsed.secretKey !== 'string') {
      return null;
    }
    const urlCheck = validateAppsScriptWebAppUrl(parsed.webAppUrl);
    if (!urlCheck.valid || !urlCheck.normalized || parsed.secretKey.trim().length < 6) {
      return null;
    }
    return {
      customEmail: typeof parsed.customEmail === 'string' ? parsed.customEmail.trim().toLowerCase() : '',
      webAppUrl: urlCheck.normalized,
      secretKey: parsed.secretKey.trim(),
      connectedEmail:
        typeof parsed.connectedEmail === 'string' ? parsed.connectedEmail.trim().toLowerCase() : undefined,
      folderName: typeof parsed.folderName === 'string' ? parsed.folderName : DEFAULT_FOLDER_NAME,
      lastVerifiedAt: typeof parsed.lastVerifiedAt === 'string' ? parsed.lastVerifiedAt : undefined,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveAppsScriptBridgeConfig(uid: string, config: AppsScriptBridgeConfig | null): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    const key = getBridgeStorageKey(uid);
    if (!config) {
      window.localStorage.removeItem(key);
      return;
    }
    window.localStorage.setItem(key, JSON.stringify(config));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function isAppsScriptBridgeConfigured(
  config: AppsScriptBridgeConfig | null,
): config is AppsScriptBridgeConfig {
  if (!config) return false;
  return (
    validateAppsScriptWebAppUrl(config.webAppUrl).valid && config.secretKey.trim().length >= 6
  );
}

interface BridgeApiResponse<T = unknown> {
  ok?: boolean;
  error?: string;
  code?: string;
  accountEmail?: string;
  folderName?: string;
  file?: DriveBackupFileMeta;
  files?: DriveBackupFileMeta[];
  content?: string;
  data?: T;
}

async function callAppsScriptBridge(
  config: AppsScriptBridgeConfig,
  payload: Record<string, unknown>,
): Promise<BridgeApiResponse> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('ইন্টারনেট সংযোগ পাওয়া যায়নি। অনলাইন হয়ে আবার চেষ্টা করুন।');
  }

  const urlCheck = validateAppsScriptWebAppUrl(config.webAppUrl);
  if (!urlCheck.valid || !urlCheck.normalized) {
    throw new Error(urlCheck.error || 'অবৈধ Google Apps Script Web App URL।');
  }

  const secretKey = config.secretKey.trim();
  if (secretKey.length < 6) {
    throw new Error('Secret Key কমপক্ষে ৬ অক্ষরের হতে হবে।');
  }

  // Use text/plain to stay a CORS simple request (Apps Script does not answer OPTIONS preflight)
  let res: Response;
  try {
    res = await fetch(urlCheck.normalized, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        ...payload,
        secretKey,
      }),
    });
  } catch {
    throw new Error(
      'Apps Script ব্রিজের সাথে সংযোগ করা যায়নি। Web App URL সঠিক আছে কি না এবং Deploy-এ "Who has access: Anyone" নির্বাচন করা আছে কি না পরীক্ষা করুন।',
    );
  }

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Apps Script ব্রিজ থেকে ত্রুটি এসেছে (${res.status})।`);
  }

  let json: BridgeApiResponse;
  try {
    json = JSON.parse(text) as BridgeApiResponse;
  } catch {
    throw new Error(
      'Apps Script থেকে সঠিক JSON উত্তর পাওয়া যায়নি। অনুগ্রহ করে Web App-এ "Who has access: Anyone" দিয়ে নতুন করে Deploy করুন।',
    );
  }

  if (!json || json.ok !== true) {
    if (json?.code === 'UNAUTHORIZED') {
      throw new Error('Secret Key মেলেনি। অ্যাপ এবং Google Apps Script-এ একই Secret Key ব্যবহার করুন।');
    }
    throw new Error(json?.error || 'Apps Script ব্রিজ অনুরোধটি সম্পন্ন করতে পারেনি।');
  }

  return json;
}

export async function pingAppsScriptBridge(
  config: AppsScriptBridgeConfig,
): Promise<{ accountEmail?: string; folderName: string; fileCount: number }> {
  const res = await callAppsScriptBridge(config, { action: 'ping' });
  return {
    accountEmail: typeof res.accountEmail === 'string' && res.accountEmail ? res.accountEmail : undefined,
    folderName: typeof res.folderName === 'string' && res.folderName ? res.folderName : DEFAULT_FOLDER_NAME,
    fileCount: Array.isArray(res.files) ? res.files.length : 0,
  };
}

export async function uploadBackupViaAppsScript(
  config: AppsScriptBridgeConfig,
  payload: FamilyBudgetBackupPayload,
  mode: DriveSyncMode = 'manual',
  syncDate = new Date(),
): Promise<DriveBackupFileMeta> {
  const fileName = buildDateTimeBackupFilename(syncDate);
  const content = serializeBackupToJson(payload);

  const res = await callAppsScriptBridge(config, {
    action: 'upload',
    fileName,
    content,
    syncMode: mode,
    syncedAt: payload.syncedAt,
    syncedLocalDateTime: payload.syncedLocalDateTime || payload.syncedAt,
  });

  if (!res.file || typeof res.file.id !== 'string' || typeof res.file.name !== 'string') {
    throw new Error('ব্যাকআপ আপলোড হয়েছে কি না নিশ্চিত করা যায়নি।');
  }

  return res.file;
}

export async function listBackupsViaAppsScript(
  config: AppsScriptBridgeConfig,
): Promise<{ files: DriveBackupFileMeta[]; accountEmail?: string; folderName?: string }> {
  const res = await callAppsScriptBridge(config, { action: 'list' });
  const files = Array.isArray(res.files)
    ? res.files.filter(
        (f): f is DriveBackupFileMeta =>
          Boolean(f && typeof f.id === 'string' && typeof f.name === 'string'),
      )
    : [];
  return {
    files,
    accountEmail: typeof res.accountEmail === 'string' && res.accountEmail ? res.accountEmail : undefined,
    folderName: typeof res.folderName === 'string' && res.folderName ? res.folderName : undefined,
  };
}

export async function downloadBackupViaAppsScript(
  config: AppsScriptBridgeConfig,
  fileId: string,
): Promise<FamilyBudgetBackupPayload> {
  const trimmedId = fileId.trim();
  if (!trimmedId || !/^[A-Za-z0-9_-]{6,200}$/.test(trimmedId)) {
    throw new Error('অবৈধ ব্যাকআপ ফাইল আইডি।');
  }

  const res = await callAppsScriptBridge(config, {
    action: 'download',
    fileId: trimmedId,
  });

  if (typeof res.content !== 'string' || !res.content.trim()) {
    throw new Error('Google Drive থেকে ব্যাকআপ ফাইলের ডাটা পাওয়া যায়নি।');
  }

  return parseBackupFromJson(res.content);
}

export function buildAppsScriptTemplateCode(secretKey: string, folderName = DEFAULT_FOLDER_NAME): string {
  const safeSecret = JSON.stringify((secretKey || 'CHANGE_ME_SECRET_KEY').trim());
  const safeFolder = JSON.stringify((folderName || DEFAULT_FOLDER_NAME).trim());

  return `// গৃহকোষ (Grihakosh) — Google Drive Apps Script Bridge
// যে Gmail আইডির Google Drive-এ ডাটা রাখতে চান, সেই অ্যাকাউন্ট দিয়ে
// https://script.google.com এ একটি নতুন প্রজেক্ট খুলে এই কোডটি পেস্ট করুন।
// Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone

const DEFAULT_SECRET_KEY = ${safeSecret};
const FOLDER_NAME = ${safeFolder};
const MAX_LIST_FILES = 30;

function getExpectedSecret_() {
  const propSecret = PropertiesService.getScriptProperties().getProperty('GRIHAKOSH_SECRET_KEY');
  return (propSecret && propSecret.trim()) ? propSecret.trim() : DEFAULT_SECRET_KEY;
}

function constantTimeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getOrCreateBackupFolder_() {
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(FOLDER_NAME);
}

function listBackupFiles_(folder) {
  const files = folder.getFiles();
  const result = [];
  while (files.hasNext()) {
    const f = files.next();
    if (f.isTrashed()) continue;
    const name = f.getName();
    if (name.indexOf('grihakosh-') !== 0 || !name.endsWith('.json')) continue;
    result.push({
      id: f.getId(),
      name: name,
      modifiedTime: f.getLastUpdated().toISOString(),
      createdTime: f.getDateCreated().toISOString(),
      size: String(f.getSize())
    });
  }
  result.sort(function(a, b) {
    return b.modifiedTime.localeCompare(a.modifiedTime);
  });
  return result.slice(0, MAX_LIST_FILES);
}

function sanitizeFileName_(name) {
  const clean = String(name || '').replace(/[^A-Za-z0-9._(): -]/g, '').trim();
  if (clean && clean.indexOf('grihakosh-') === 0 && clean.endsWith('.json')) {
    return clean.slice(0, 120);
  }
  return 'grihakosh-backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
}

function getOwnerEmailSafe_() {
  try {
    return Session.getEffectiveUser().getEmail() || '';
  } catch (err) {
    return '';
  }
}

function doGet() {
  return jsonOutput_({
    ok: true,
    service: 'grihakosh-drive-bridge',
    message: 'Bridge is active. Send authenticated POST requests from Grihakosh app.'
  });
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    const expected = getExpectedSecret_();
    const provided = typeof body.secretKey === 'string' ? body.secretKey.trim() : '';

    if (!expected || expected.length < 6 || !constantTimeEquals_(provided, expected)) {
      return jsonOutput_({ ok: false, code: 'UNAUTHORIZED', error: 'Invalid secret key' });
    }

    const folder = getOrCreateBackupFolder_();
    const action = String(body.action || '');
    const accountEmail = getOwnerEmailSafe_();

    if (action === 'ping') {
      return jsonOutput_({
        ok: true,
        accountEmail: accountEmail,
        folderName: folder.getName(),
        files: listBackupFiles_(folder)
      });
    }

    if (action === 'list') {
      return jsonOutput_({
        ok: true,
        accountEmail: accountEmail,
        folderName: folder.getName(),
        files: listBackupFiles_(folder)
      });
    }

    if (action === 'upload') {
      const content = typeof body.content === 'string' ? body.content : '';
      if (!content || content.length > 10 * 1024 * 1024) {
        return jsonOutput_({ ok: false, error: 'Invalid or oversized backup content' });
      }
      const fileName = sanitizeFileName_(body.fileName);
      const blob = Utilities.newBlob(content, 'application/json', fileName);
      const file = folder.createFile(blob);
      if (body.syncMode === 'auto' || body.syncMode === 'manual') {
        file.setDescription(
          (body.syncMode === 'auto' ? 'Grihakosh Auto Sync — ' : 'Grihakosh Manual Sync — ') +
          String(body.syncedLocalDateTime || body.syncedAt || '')
        );
      }
      return jsonOutput_({
        ok: true,
        accountEmail: accountEmail,
        file: {
          id: file.getId(),
          name: file.getName(),
          modifiedTime: file.getLastUpdated().toISOString(),
          createdTime: file.getDateCreated().toISOString(),
          size: String(file.getSize()),
          appProperties: {
            grihakoshApp: 'family-budget',
            syncMode: body.syncMode === 'auto' ? 'auto' : 'manual',
            syncedAt: String(body.syncedAt || '')
          }
        }
      });
    }

    if (action === 'download') {
      const fileId = typeof body.fileId === 'string' ? body.fileId.trim() : '';
      if (!fileId || !/^[A-Za-z0-9_-]{6,200}$/.test(fileId)) {
        return jsonOutput_({ ok: false, error: 'Invalid file ID' });
      }
      const file = DriveApp.getFileById(fileId);
      const parents = file.getParents();
      let insideFolder = false;
      while (parents.hasNext()) {
        if (parents.next().getId() === folder.getId()) {
          insideFolder = true;
          break;
        }
      }
      if (!insideFolder || file.isTrashed()) {
        return jsonOutput_({ ok: false, error: 'File not found in backup folder' });
      }
      return jsonOutput_({
        ok: true,
        content: file.getBlob().getDataAsString('UTF-8')
      });
    }

    return jsonOutput_({ ok: false, error: 'Unknown action' });
  } catch (err) {
    return jsonOutput_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}`;
}
