import { useEffect, useRef, useState } from 'react';
import { Check, ClipboardPaste, Eye, EyeOff, X } from 'lucide-react';
import { readClipboardText } from '../utils/clipboard';

type EditableEl = HTMLInputElement | HTMLTextAreaElement;

const SUPPORTED_INPUT_TYPES = new Set([
  'text',
  'email',
  'password',
  'url',
  'search',
  'tel',
]);

type AllowedInputMode =
  | 'decimal'
  | 'email'
  | 'none'
  | 'numeric'
  | 'search'
  | 'tel'
  | 'text'
  | 'url';

const ALLOWED_INPUT_MODES = new Set<AllowedInputMode>([
  'decimal',
  'email',
  'none',
  'numeric',
  'search',
  'tel',
  'text',
  'url',
]);

function normalizeInputMode(value: string): AllowedInputMode | undefined {
  return ALLOWED_INPUT_MODES.has(value as AllowedInputMode)
    ? (value as AllowedInputMode)
    : undefined;
}

interface ActiveFieldState {
  target: EditableEl;
  label: string;
  placeholder: string;
  inputType: string;
  inputMode?: AllowedInputMode;
  maxLength?: number;
  isTextarea: boolean;
  initialValue: string;
}

function isEligibleTextBox(el: EventTarget | null): el is EditableEl {
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
    return false;
  }
  if (el.dataset.noFullscreenKb === 'true') return false;
  if (el.disabled || el.readOnly) return false;
  if (el.inputMode === 'none') return false;

  if (el instanceof HTMLTextAreaElement) {
    return true;
  }

  const normalizedType = (el.type || 'text').toLowerCase();
  return SUPPORTED_INPUT_TYPES.has(normalizedType);
}

function isMobileOrTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.innerWidth <= 1024) return true;
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

function resolveFieldLabel(el: EditableEl): string {
  const aria = el.getAttribute('aria-label')?.trim();
  if (aria) return aria;

  if (el.id) {
    const escapedId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(el.id)
      : el.id.replace(/["\\]/g, '\\$&');
    const explicitLabel = document.querySelector(`label[for="${escapedId}"]`);
    const labelText = explicitLabel?.textContent?.trim();
    if (labelText) return labelText;
  }

  const wrappingLabel = el.closest('label');
  if (wrappingLabel) {
    const clone = wrappingLabel.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('input, textarea, select, button').forEach((n) => n.remove());
    const text = clone.textContent?.trim();
    if (text) return text;
  }

  const placeholder = el.placeholder?.trim();
  if (placeholder) return placeholder;

  return 'টেক্সট লিখুন';
}

function syncValueToReactElement(target: EditableEl, nextValue: string): void {
  const proto =
    target instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (nativeSetter) {
    nativeSetter.call(target, nextValue);
  } else {
    target.value = nextValue;
  }
  target.dispatchEvent(new Event('input', { bubbles: true }));
}

export function FullScreenKeyboardManager() {
  const [activeField, setActiveField] = useState<ActiveFieldState | null>(null);
  const [draftValue, setDraftValue] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pasteFeedback, setPasteFeedback] = useState<null | 'ok' | 'empty' | 'blocked'>(null);
  const editorRef = useRef<EditableEl | null>(null);
  const suppressFocusUntilRef = useRef(0);

  // Keep --vvh and --vvo synchronized with the real area above the soft keyboard
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const root = document.documentElement;

    const updateViewportVars = () => {
      const vv = window.visualViewport;
      if (vv) {
        root.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
        root.style.setProperty('--vvo', `${Math.round(vv.offsetTop)}px`);
      } else {
        root.style.setProperty('--vvh', '100dvh');
        root.style.setProperty('--vvo', '0px');
      }
    };

    updateViewportVars();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewportVars);
    vv?.addEventListener('scroll', updateViewportVars);
    window.addEventListener('resize', updateViewportVars);
    window.addEventListener('orientationchange', updateViewportVars);

    return () => {
      vv?.removeEventListener('resize', updateViewportVars);
      vv?.removeEventListener('scroll', updateViewportVars);
      window.removeEventListener('resize', updateViewportVars);
      window.removeEventListener('orientationchange', updateViewportVars);
    };
  }, []);

  // Intercept focus on any text input/textarea on mobile/touch viewports to open full-screen responsive editor
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleFocusIn = (e: FocusEvent) => {
      if (Date.now() < suppressFocusUntilRef.current) return;
      if (!isMobileOrTouchViewport()) return;
      if (!isEligibleTextBox(e.target)) return;

      const target = e.target;
      const isTextarea = target instanceof HTMLTextAreaElement;
      const maxLenAttr = target.getAttribute('maxlength');
      const parsedMaxLen = maxLenAttr ? Number(maxLenAttr) : undefined;

      setActiveField({
        target,
        label: resolveFieldLabel(target),
        placeholder: target.placeholder || '',
        inputType: isTextarea ? 'textarea' : (target.type || 'text').toLowerCase(),
        inputMode: normalizeInputMode(target.inputMode),
        maxLength:
          parsedMaxLen && Number.isFinite(parsedMaxLen) && parsedMaxLen > 0
            ? parsedMaxLen
            : undefined,
        isTextarea,
        initialValue: target.value,
      });
      setDraftValue(target.value);
      setShowPassword(false);
    };

    document.addEventListener('focusin', handleFocusIn, true);
    return () => document.removeEventListener('focusin', handleFocusIn, true);
  }, []);

  // Focus the full-screen editor immediately when opened
  useEffect(() => {
    if (!activeField) return;
    const id = window.requestAnimationFrame(() => {
      const el = editorRef.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      if (el.type !== 'email' && el.type !== 'number') {
        const len = el.value.length;
        try {
          el.setSelectionRange(len, len);
        } catch {
          // Some input types do not support setSelectionRange
        }
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [activeField]);

  const closeOverlay = (restoreValue?: string, submitSearch = false) => {
    const current = activeField;
    suppressFocusUntilRef.current = Date.now() + 220;
    editorRef.current?.blur();
    if (current) {
      if (restoreValue !== undefined && current.target.isConnected) {
        syncValueToReactElement(current.target, restoreValue);
      }
      if (submitSearch && current.inputType === 'search' && current.target.form) {
        try {
          current.target.form.requestSubmit();
        } catch {
          // Ignore form submit errors
        }
      }
      current.target.blur();
    }
    setActiveField(null);
  };

  const handleDraftChange = (value: string) => {
    setDraftValue(value);
    if (activeField && activeField.target.isConnected) {
      syncValueToReactElement(activeField.target, value);
    }
  };

  const handlePasteIntoEditor = async () => {
    const result = await readClipboardText();
    if (result.ok) {
      const next = activeField?.maxLength
        ? result.text.slice(0, activeField.maxLength)
        : result.text;
      handleDraftChange(next);
      setPasteFeedback('ok');
      setTimeout(() => setPasteFeedback(null), 1800);
      editorRef.current?.focus({ preventScroll: true });
      return;
    }
    setPasteFeedback(result.reason);
    setTimeout(() => setPasteFeedback(null), 2200);
    editorRef.current?.focus({ preventScroll: true });
  };

  if (!activeField) return null;

  const isPassword = activeField.inputType === 'password';
  const resolvedInputType = isPassword
    ? showPassword
      ? 'text'
      : 'password'
    : activeField.inputType;

  return (
    <div
      className="fixed inset-x-0 z-[70] w-full bg-white flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
      style={{ height: 'var(--vvh, 100dvh)', top: 'var(--vvo, 0px)' }}
      role="dialog"
      aria-modal="true"
      aria-label={activeField.label}
    >
      {/* Top Bar */}
      <div className="shrink-0 border-b border-slate-200 bg-white px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
            {activeField.label}
          </div>
          {activeField.maxLength ? (
            <div className="text-[11px] font-mono text-slate-500">
              {draftValue.length} / {activeField.maxLength}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => closeOverlay(activeField.initialValue)}
          className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
          aria-label="বাতিল করুন"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Full-Screen Responsive Input Area */}
      <div
        className={`flex-1 min-h-0 bg-slate-50 p-3 sm:p-5 flex flex-col gap-3 overflow-y-auto ${
          activeField.isTextarea ? 'justify-start' : 'justify-center'
        }`}
      >
        {activeField.isTextarea ? (
          <textarea
            ref={(node) => {
              editorRef.current = node;
            }}
            data-no-fullscreen-kb="true"
            value={draftValue}
            onChange={(e) => handleDraftChange(e.target.value)}
            placeholder={activeField.placeholder}
            maxLength={activeField.maxLength}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                closeOverlay(activeField.initialValue);
              }
            }}
            className="flex-1 min-h-[120px] w-full p-4 text-base sm:text-lg leading-relaxed bg-white border-2 border-[#0F766E] rounded-2xl text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none"
          />
        ) : (
          <div className="relative w-full max-w-2xl mx-auto">
            <input
              ref={(node) => {
                editorRef.current = node;
              }}
              data-no-fullscreen-kb="true"
              type={resolvedInputType}
              inputMode={activeField.inputMode}
              value={draftValue}
              onChange={(e) => handleDraftChange(e.target.value)}
              placeholder={activeField.placeholder}
              maxLength={activeField.maxLength}
              autoComplete="off"
              enterKeyHint={activeField.inputType === 'search' ? 'search' : 'done'}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  closeOverlay(activeField.initialValue);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  closeOverlay(undefined, activeField.inputType === 'search');
                }
              }}
              className={`w-full py-4 pl-4 ${
                isPassword ? 'pr-20' : draftValue ? 'pr-12' : 'pr-4'
              } text-base sm:text-lg font-medium bg-white border-2 border-[#0F766E] rounded-2xl text-slate-900 placeholder:text-slate-400 focus:outline-none`}
            />

            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {isPassword && (
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="p-2 text-slate-500 hover:text-slate-800 rounded-lg cursor-pointer"
                  aria-label={showPassword ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন'}
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              )}
              {draftValue && (
                <button
                  type="button"
                  onClick={() => handleDraftChange('')}
                  className="p-2 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                  aria-label="লেখা মুছুন"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Bar (Always Pinned Right Above Soft Keyboard) */}
      <div className="shrink-0 border-t border-slate-200 bg-white px-3 sm:px-5 py-2.5 flex items-center gap-2">
        <button
          type="button"
          onClick={() => closeOverlay(activeField.initialValue)}
          className="px-3.5 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer shrink-0"
        >
          বাতিল
        </button>
        {!isPassword && (
          <button
            type="button"
            onClick={() => void handlePasteIntoEditor()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-sm font-semibold text-[#0F766E] bg-[#CCFBF1]/70 hover:bg-[#CCFBF1] border border-[#0F766E]/25 rounded-xl cursor-pointer shrink-0 whitespace-nowrap"
          >
            {pasteFeedback === 'ok' ? (
              <Check className="w-4 h-4 shrink-0" />
            ) : (
              <ClipboardPaste className="w-4 h-4 shrink-0" />
            )}
            <span>
              {pasteFeedback === 'ok'
                ? 'পেস্ট হয়েছে'
                : pasteFeedback === 'empty'
                  ? 'ক্লিপবোর্ড খালি'
                  : pasteFeedback === 'blocked'
                    ? 'চেপে ধরে পেস্ট'
                    : 'পেস্ট'}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={() => closeOverlay(undefined, activeField.inputType === 'search')}
          className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] rounded-xl cursor-pointer"
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>ঠিক আছে</span>
        </button>
      </div>
    </div>
  );
}
