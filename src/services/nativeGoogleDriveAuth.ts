import { Capacitor, registerPlugin } from '@capacitor/core';

const DEFAULT_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
] as const;

export interface NativeAppInfo {
  packageName: string;
  sha1: string;
}

export interface NativeAuthorizeOptions {
  email?: string;
  interactive?: boolean;
  scopes?: readonly string[];
}

export interface NativeAuthorizeResult {
  accessToken?: string;
  email?: string;
  grantedScopes?: string[];
  needsResolution?: boolean;
}

interface NativeGoogleDriveAuthPlugin {
  getAppInfo(): Promise<NativeAppInfo>;
  authorize(options: NativeAuthorizeOptions): Promise<NativeAuthorizeResult>;
}

const NativeGoogleDriveAuth = registerPlugin<NativeGoogleDriveAuthPlugin>('NativeGoogleDriveAuth');

export function isNativeAndroidPlatform(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function isNativeAndroidDriveAuthAvailable(): boolean {
  if (!isNativeAndroidPlatform()) return false;
  try {
    return Capacitor.isPluginAvailable('NativeGoogleDriveAuth');
  } catch {
    return false;
  }
}

export async function getNativeAndroidAppInfo(): Promise<NativeAppInfo | null> {
  if (!isNativeAndroidDriveAuthAvailable()) return null;
  try {
    const info = await NativeGoogleDriveAuth.getAppInfo();
    return {
      packageName: info.packageName || 'com.grihakosh.app',
      sha1: info.sha1 || '',
    };
  } catch {
    return null;
  }
}

export function saveNativeDriveEmail(uid: string, email: string): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    const key = `grihakosh_native_drive_email_${uid}`;
    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, normalized);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadNativeDriveEmail(uid?: string): string {
  if (!uid || typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(`grihakosh_native_drive_email_${uid}`)?.trim().toLowerCase() || '';
  } catch {
    return '';
  }
}

export async function authorizeNativeGoogleDrive(
  options?: NativeAuthorizeOptions,
): Promise<NativeAuthorizeResult> {
  if (!isNativeAndroidDriveAuthAvailable()) {
    throw new Error('NATIVE_AUTH_UNAVAILABLE');
  }

  try {
    return await NativeGoogleDriveAuth.authorize({
      email: options?.email?.trim().toLowerCase() || undefined,
      interactive: options?.interactive ?? true,
      scopes: options?.scopes ? [...options.scopes] : [...DEFAULT_DRIVE_SCOPES],
    });
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const message = (err instanceof Error ? err.message : String(err)).trim();
    const lower = message.toLowerCase();

    if (code === 'USER_CANCELLED' || lower.includes('cancelled')) {
      throw new Error('Google Drive অনুমতি বাতিল করা হয়েছে।');
    }
    if (code === 'DEVELOPER_ERROR' || lower.includes('sha-1')) {
      throw new Error('NATIVE_DEVELOPER_ERROR');
    }
    if (code === 'NETWORK_ERROR' || lower.includes('network')) {
      throw new Error('ইন্টারনেট সংযোগ পাওয়া যায়নি। অনলাইন হয়ে আবার চেষ্টা করুন।');
    }
    if (code === 'NO_ACTIVITY' || code === 'EMPTY_TOKEN') {
      throw new Error('Google Drive অ্যাক্সেস টোকেন পাওয়া যায়নি। আবার চেষ্টা করুন।');
    }
    throw new Error(message || 'Android Native Google Sign-In সম্পন্ন করা যায়নি।');
  }
}
