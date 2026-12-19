declare global {
  interface Window {
    AndroidClipboard?: {
      readText?: () => string;
    };
    AndroidBridge?: {
      readClipboard?: () => string;
      openExternalUrl?: (url: string) => boolean;
    };
  }
}

export type ClipboardReadResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'empty' | 'blocked' };

/**
 * Reads clipboard text reliably across Capacitor Android APK WebView
 * (via native AndroidBridge / AndroidClipboard) and standard web browsers.
 */
export async function readClipboardText(): Promise<ClipboardReadResult> {
  if (typeof window === 'undefined') {
    return { ok: false, reason: 'blocked' };
  }

  // 1. Native Android WebView bridge (works directly inside APK with no WebView permission error)
  const nativeReader = window.AndroidBridge?.readClipboard ?? window.AndroidClipboard?.readText;
  if (typeof nativeReader === 'function') {
    try {
      const nativeText = nativeReader();
      if (typeof nativeText === 'string' && nativeText.trim()) {
        return { ok: true, text: nativeText.trim() };
      }
      return { ok: false, reason: 'empty' };
    } catch {
      // Fall through to standard Clipboard API
    }
  }

  // 2. Standard Async Clipboard API (works in top-level HTTPS browsers / Chrome / Edge)
  if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        return { ok: true, text: text.trim() };
      }
      return { ok: false, reason: 'empty' };
    } catch {
      return { ok: false, reason: 'blocked' };
    }
  }

  return { ok: false, reason: 'blocked' };
}

/**
 * Opens an https:// URL in the device's real system browser (Chrome) when inside the APK.
 */
export function openExternalHttpsUrl(url: string): boolean {
  if (typeof window === 'undefined' || !url.startsWith('https://')) {
    return false;
  }
  if (typeof window.AndroidBridge?.openExternalUrl === 'function') {
    try {
      return window.AndroidBridge.openExternalUrl(url);
    } catch {
      // Fall through to anchor navigation
    }
  }
  try {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } catch {
    return false;
  }
}
