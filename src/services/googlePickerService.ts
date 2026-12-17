import type { GooglePickerDocument } from '../types/google';

let pickerLoadPromise: Promise<void> | null = null;

function loadGoogleApiScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('ব্রাউজার পরিবেশ পাওয়া যায়নি।'));
  }

  if (window.gapi) {
    return Promise.resolve();
  }

  const existingScript = document.querySelector<HTMLScriptElement>(
    'script[src="https://apis.google.com/js/api.js"]',
  );

  if (existingScript) {
    if (window.gapi) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      existingScript.addEventListener(
        'load',
        () => {
          if (window.gapi) {
            resolve();
          } else {
            reject(new Error('Google API স্ক্রিপ্ট প্রস্তুত করা যায়নি।'));
          }
        },
        { once: true },
      );
      existingScript.addEventListener(
        'error',
        () => {
          reject(new Error('Google Picker স্ক্রিপ্ট লোড করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।'));
        },
        { once: true },
      );
    });
  }

  return new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://apis.google.com/js/api.js';
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.gapi) {
        resolve();
      } else {
        reject(new Error('Google API স্ক্রিপ্ট প্রস্তুত করা যায়নি।'));
      }
    };
    script.onerror = () => {
      reject(new Error('Google Picker স্ক্রিপ্ট লোড করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।'));
    };
    document.head.appendChild(script);
  });
}

async function ensureGooglePickerLoaded(): Promise<void> {
  if (typeof window === 'undefined') {
    throw new Error('ব্রাউজার পরিবেশ পাওয়া যায়নি।');
  }

  if (window.google?.picker?.PickerBuilder) {
    return;
  }

  if (pickerLoadPromise) {
    return pickerLoadPromise;
  }

  pickerLoadPromise = (async () => {
    await loadGoogleApiScript();
    await new Promise<void>((resolve, reject) => {
      const gapi = window.gapi;
      if (!gapi) {
        reject(new Error('Google API লোড হয়নি।'));
        return;
      }

      gapi.load('picker', {
        callback: () => {
          if (window.google?.picker?.PickerBuilder) {
            resolve();
          } else {
            reject(new Error('Google Picker মডিউল লোড করা যায়নি।'));
          }
        },
        onerror: () => {
          reject(new Error('Google Picker মডিউল চালু করা যায়নি।'));
        },
        timeout: 15000,
        ontimeout: () => {
          reject(new Error('Google Picker লোড হতে বেশি সময় লাগছে। আবার চেষ্টা করুন।'));
        },
      });
    });
  })().catch((err) => {
    pickerLoadPromise = null;
    throw err;
  });

  return pickerLoadPromise;
}

function getPickerOrigin(): string {
  if (
    window.location.ancestorOrigins &&
    window.location.ancestorOrigins.length > 0
  ) {
    return window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1];
  }
  return window.location.origin;
}

export async function openGoogleDriveBackupPicker(
  accessToken: string,
): Promise<GooglePickerDocument | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('ইন্টারনেট সংযোগ পাওয়া যায়নি। অনলাইন হয়ে আবার চেষ্টা করুন।');
  }

  await ensureGooglePickerLoaded();

  const pickerApi = window.google?.picker;
  if (!pickerApi) {
    throw new Error('Google Picker প্রস্তুত নয়।');
  }

  const pickerOrigin = getPickerOrigin();

  return new Promise<GooglePickerDocument | null>((resolve, reject) => {
    let settled = false;

    const jsonBackupView = new pickerApi.DocsView(pickerApi.ViewId.DOCS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false)
      .setMimeTypes('application/json,text/plain');

    const allFilesView = new pickerApi.DocsView(pickerApi.ViewId.DOCS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false);

    const picker = new pickerApi.PickerBuilder()
      .addView(jsonBackupView)
      .addView(allFilesView)
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin)
      .setTitle('গৃহকোষ ব্যাকআপ (.json) ফাইল নির্বাচন করুন')
      .setCallback((data) => {
        if (settled) return;

        if (data.action === pickerApi.Action.PICKED) {
          settled = true;
          const file = data.docs?.[0] ?? null;
          resolve(file);
          return;
        }

        if (data.action === pickerApi.Action.CANCEL) {
          settled = true;
          resolve(null);
          return;
        }

        if (pickerApi.Action.ERROR && data.action === pickerApi.Action.ERROR) {
          settled = true;
          reject(new Error('Google Picker থেকে ফাইল নির্বাচন করা যায়নি।'));
        }
      })
      .build();

    picker.setVisible(true);
  });
}
