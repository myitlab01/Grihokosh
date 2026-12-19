import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  ChevronRight,
  FileJson,
  Folder,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { GooglePickerDocument } from '../types/google';
import { listDriveItemsForPicker, type DrivePickerEntry } from '../services/driveSyncService';
import { toBnDigits } from '../utils/formatters';

interface DriveBrowserModalProps {
  mode: 'file' | 'folder';
  accessToken: string;
  onSelect: (doc: GooglePickerDocument) => void;
  onClose: () => void;
  onAuthExpired: () => void;
}

interface BreadcrumbItem {
  id: string;
  name: string;
}

function formatDateBn(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return toBnDigits(
    d.toLocaleString('bn-BD', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
  );
}

export function DriveBrowserModal({
  mode,
  accessToken,
  onSelect,
  onClose,
  onAuthExpired,
}: DriveBrowserModalProps) {
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([
    { id: 'root', name: 'My Drive' },
  ]);
  const [searchText, setSearchText] = useState('');
  const [items, setItems] = useState<DrivePickerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1];

  const fetchItems = useCallback(
    async (parentId: string, search: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const list = await listDriveItemsForPicker(accessToken, {
          mode,
          parentId,
          search,
        });
        setItems(list);
      } catch (err) {
        if (err instanceof Error && err.message === 'DRIVE_AUTH_EXPIRED') {
          onAuthExpired();
          return;
        }
        setErrorMsg(err instanceof Error ? err.message : 'Google Drive ফাইল লোড করা যায়নি।');
      } finally {
        setLoading(false);
      }
    },
    [accessToken, mode, onAuthExpired],
  );

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void fetchItems(currentFolder.id, searchText);
    }, searchText ? 300 : 0);
    return () => window.clearTimeout(handle);
  }, [currentFolder.id, fetchItems, searchText]);

  const handleOpenFolder = (folder: DrivePickerEntry) => {
    setSearchText('');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
  };

  const handlePickEntry = (entry: DrivePickerEntry) => {
    onSelect({
      id: entry.id,
      name: entry.name,
      mimeType: entry.mimeType,
    });
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg max-h-[85dvh] bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {mode === 'folder'
                ? 'Google Drive ফোল্ডার নির্বাচন করুন'
                : 'Google Drive ব্যাকআপ ফাইল নির্বাচন করুন'}
            </h3>
            <p className="text-[11px] text-slate-500">
              সরাসরি আপনার Google Drive থেকে লাইভ তালিকা
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
            aria-label="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search + Refresh */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={mode === 'folder' ? 'ফোল্ডার খুঁজুন...' : 'ফাইল খুঁজুন (যেমন: grihakosh)...'}
                className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
              />
            </div>
            <button
              type="button"
              onClick={() => void fetchItems(currentFolder.id, searchText)}
              disabled={loading}
              className="p-2 text-slate-600 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
              title="রিফ্রেশ"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {!searchText && (
            <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-600">
              {breadcrumbs.map((crumb, idx) => (
                <span key={crumb.id} className="inline-flex items-center gap-1">
                  {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-400" />}
                  <button
                    type="button"
                    onClick={() => setBreadcrumbs((prev) => prev.slice(0, idx + 1))}
                    className={`hover:text-[#0F766E] cursor-pointer ${
                      idx === breadcrumbs.length - 1 ? 'font-bold text-slate-900' : ''
                    }`}
                  >
                    {crumb.name}
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* List */}
        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-[#0F766E]" />
              <span>Google Drive লোড হচ্ছে...</span>
            </div>
          ) : errorMsg ? (
            <div className="p-5 text-center text-xs text-red-700 space-y-2">
              <p>{errorMsg}</p>
              <button
                type="button"
                onClick={() => void fetchItems(currentFolder.id, searchText)}
                className="px-3 py-1.5 font-semibold text-white bg-[#0F766E] rounded-lg cursor-pointer"
              >
                আবার চেষ্টা করুন
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-slate-500">
              {mode === 'folder'
                ? 'এই ফোল্ডারে কোনো সাব-ফোল্ডার নেই।'
                : 'এই ফোল্ডারে কোনো ফাইল পাওয়া যায়নি।'}
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (item.isFolder) {
                      handleOpenFolder(item);
                    } else {
                      handlePickEntry(item);
                    }
                  }}
                  className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  {item.isFolder ? (
                    <Folder className="w-5 h-5 text-amber-500 shrink-0" />
                  ) : (
                    <FileJson className="w-5 h-5 text-[#0F766E] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-medium text-slate-900 truncate">
                      {item.name}
                    </div>
                    {item.modifiedTime && (
                      <div className="text-[10px] text-slate-500">
                        {formatDateBn(item.modifiedTime)}
                      </div>
                    )}
                  </div>
                </button>

                {item.isFolder ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {mode === 'folder' && (
                      <button
                        type="button"
                        onClick={() => handlePickEntry(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        নির্বাচন
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenFolder(item)}
                      className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg cursor-pointer"
                      aria-label="ফোল্ডার খুলুন"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handlePickEntry(item)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg cursor-pointer shrink-0"
                  >
                    <Check className="w-3 h-3" />
                    নির্বাচন
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          {mode === 'folder' && currentFolder.id !== 'root' ? (
            <button
              type="button"
              onClick={() =>
                onSelect({
                  id: currentFolder.id,
                  name: currentFolder.name,
                  mimeType: 'application/vnd.google-apps.folder',
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-lg cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              এই ফোল্ডার নির্বাচন করুন ({currentFolder.name})
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">
              {mode === 'folder' ? 'যেকোনো ফোল্ডারের পাশে নির্বাচন চাপুন' : 'ব্যাকআপ ফাইল বেছে নিন'}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
          >
            বাতিল
          </button>
        </div>
      </div>
    </div>
  );
}
