import { useEffect, useMemo, useState } from 'react';
import { Check, Delete, X } from 'lucide-react';
import type { CurrencyCode } from '../types/budget';
import { formatMoney } from '../utils/formatters';

interface AmountCalculatorModalProps {
  isOpen: boolean;
  initialValue: string;
  currency: CurrencyCode;
  allowZero?: boolean;
  onApply: (value: string) => void;
  onClose: () => void;
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' };

const OPERATORS = ['+', '-', '*', '/'] as const;
type Operator = (typeof OPERATORS)[number];

function isOperator(ch: string): ch is Operator {
  return ch === '+' || ch === '-' || ch === '*' || ch === '/';
}

/**
 * Safe arithmetic parser (no eval) supporting +, -, *, / and % with standard precedence.
 * Percentage rules:
 * - "a + b%" => a + (a * b / 100)
 * - "a - b%" => a - (a * b / 100)
 * - "a * b%" => a * (b / 100)
 * - "a / b%" => a / (b / 100)
 * - "b%"     => b / 100
 */
function evaluateExpression(rawExpr: string): { ok: true; value: number } | { ok: false; error?: string } {
  const cleaned = rawExpr.replace(/\s+/g, '');
  if (!cleaned) return { ok: false };

  // Strip trailing operator if user is mid-expression
  let expr = cleaned;
  while (expr.length > 0 && isOperator(expr[expr.length - 1])) {
    expr = expr.slice(0, -1);
  }
  if (!expr) return { ok: false };

  // Tokenize into numbers (handling unary +/- and %) and binary operators
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];

    // Unary + or - at start or right after another operator
    const expectNumber = tokens.length === 0 || tokens[tokens.length - 1].type === 'op';
    if (expectNumber) {
      let sign = 1;
      if (ch === '-') {
        sign = -1;
        i += 1;
      } else if (ch === '+') {
        i += 1;
      }

      const numStart = i;
      let dotCount = 0;
      while (i < expr.length && ((expr[i] >= '0' && expr[i] <= '9') || expr[i] === '.')) {
        if (expr[i] === '.') {
          dotCount += 1;
          if (dotCount > 1) return { ok: false, error: 'ভুল দশমিক সংখ্যা' };
        }
        i += 1;
      }

      const numSlice = expr.slice(numStart, i);
      if (!numSlice || numSlice === '.') return { ok: false };
      let numVal = Number(numSlice) * sign;
      if (!Number.isFinite(numVal)) return { ok: false, error: 'হিসাব সীমার বাইরে' };

      let isPercent = false;
      if (i < expr.length && expr[i] === '%') {
        isPercent = true;
        i += 1;
      }

      if (isPercent) {
        // Check preceding operator if any for contextual percentage
        const prevToken = tokens[tokens.length - 1];
        const prevNumToken = tokens.length >= 2 ? tokens[tokens.length - 2] : undefined;
        if (
          prevToken?.type === 'op' &&
          (prevToken.value === '+' || prevToken.value === '-') &&
          prevNumToken?.type === 'num'
        ) {
          numVal = (prevNumToken.value * numVal) / 100;
        } else {
          numVal = numVal / 100;
        }
      }

      tokens.push({ type: 'num', value: numVal });
    } else if (isOperator(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
    } else {
      return { ok: false, error: 'অবৈধ চিহ্ন' };
    }
  }

  if (tokens.length === 0 || tokens[tokens.length - 1].type !== 'num') {
    return { ok: false };
  }

  // First pass: * and /
  const collapsed: Token[] = [tokens[0]];
  for (let idx = 1; idx < tokens.length; idx += 2) {
    const opToken = tokens[idx];
    const rightToken = tokens[idx + 1];
    if (opToken?.type !== 'op' || rightToken?.type !== 'num') {
      return { ok: false };
    }
    if (opToken.value === '*' || opToken.value === '/') {
      const leftToken = collapsed.pop();
      if (leftToken?.type !== 'num') return { ok: false };
      if (opToken.value === '/' && rightToken.value === 0) {
        return { ok: false, error: '০ দিয়ে ভাগ করা যাবে না' };
      }
      const res =
        opToken.value === '*'
          ? leftToken.value * rightToken.value
          : leftToken.value / rightToken.value;
      if (!Number.isFinite(res)) return { ok: false, error: 'হিসাব সীমার বাইরে' };
      collapsed.push({ type: 'num', value: res });
    } else {
      collapsed.push(opToken, rightToken);
    }
  }

  // Second pass: + and -
  const first = collapsed[0];
  if (first?.type !== 'num') return { ok: false };
  let total = first.value;
  for (let idx = 1; idx < collapsed.length; idx += 2) {
    const opToken = collapsed[idx];
    const rightToken = collapsed[idx + 1];
    if (opToken?.type !== 'op' || rightToken?.type !== 'num') {
      return { ok: false };
    }
    total = opToken.value === '+' ? total + rightToken.value : total - rightToken.value;
    if (!Number.isFinite(total)) return { ok: false, error: 'হিসাব সীমার বাইরে' };
  }

  // Clean floating point noise (e.g. 0.1 + 0.2)
  const rounded = Math.round((total + Number.EPSILON) * 100) / 100;
  return { ok: true, value: rounded };
}

function formatDisplayExpression(expr: string): string {
  if (!expr) return '0';
  return expr.replace(/\*/g, '×').replace(/\//g, '÷');
}

function getLastNumberSegment(expr: string): string {
  const match = expr.match(/[^+\-*/]*$/);
  return match ? match[0] : '';
}

export function AmountCalculatorModal({
  isOpen,
  initialValue,
  currency,
  allowZero = false,
  onApply,
  onClose,
}: AmountCalculatorModalProps) {
  const [expression, setExpression] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const clean = initialValue.trim();
    const numeric = Number(clean);
    if (clean && Number.isFinite(numeric) && (allowZero ? numeric >= 0 : numeric > 0)) {
      setExpression(clean === '0' && allowZero ? '0' : clean);
    } else {
      setExpression('');
    }
    setErrorMsg(null);
  }, [isOpen, initialValue, allowZero]);

  const evalResult = useMemo(() => evaluateExpression(expression), [expression]);

  const hasOperatorInExpr = useMemo(() => {
    const body = expression.startsWith('-') ? expression.slice(1) : expression;
    return /[+\-*/%]/.test(body);
  }, [expression]);

  const appendDigit = (digit: string) => {
    setErrorMsg(null);
    setExpression((prev) => {
      if (prev.length >= 32) return prev;
      // After %, require an operator before appending digits
      if (prev.endsWith('%')) {
        return `${prev}*${digit}`;
      }
      const segment = getLastNumberSegment(prev);
      if (segment === '0' && digit !== '.') {
        if (digit === '0' || digit === '00') return prev;
        return prev.slice(0, -1) + digit;
      }
      if (segment === '' && digit === '00') {
        return `${prev}0`;
      }
      return prev + digit;
    });
  };

  const appendDecimal = () => {
    setErrorMsg(null);
    setExpression((prev) => {
      if (prev.length >= 32) return prev;
      if (prev.endsWith('%')) return `${prev}*0.`;
      const segment = getLastNumberSegment(prev);
      if (segment.includes('.')) return prev;
      if (segment === '') return `${prev}0.`;
      return `${prev}.`;
    });
  };

  const appendOperator = (op: Operator) => {
    setErrorMsg(null);
    setExpression((prev) => {
      if (!prev) {
        return op === '-' ? '-' : prev;
      }
      const lastChar = prev[prev.length - 1];
      if (isOperator(lastChar)) {
        if (prev.length === 1 && lastChar === '-' && op !== '-') {
          return '';
        }
        return prev.slice(0, -1) + op;
      }
      if (lastChar === '.') {
        return `${prev}0${op}`;
      }
      return prev + op;
    });
  };

  const appendPercent = () => {
    setErrorMsg(null);
    setExpression((prev) => {
      if (!prev) return prev;
      const lastChar = prev[prev.length - 1];
      if (isOperator(lastChar) || lastChar === '%' || lastChar === '.') return prev;
      return `${prev}%`;
    });
  };

  const handleBackspace = () => {
    setErrorMsg(null);
    setExpression((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    setErrorMsg(null);
    setExpression('');
  };

  const handleEquals = () => {
    if (!expression) return;
    const res = evaluateExpression(expression);
    if (!res.ok) {
      setErrorMsg(res.error || 'সঠিক হিসাব দিন');
      return;
    }
    setErrorMsg(null);
    setExpression(String(res.value));
  };

  const handleApply = () => {
    if (!expression) {
      if (allowZero) {
        onApply('0');
        return;
      }
      setErrorMsg('টাকার পরিমাণ লিখুন');
      return;
    }
    const res = evaluateExpression(expression);
    if (!res.ok) {
      setErrorMsg(res.error || 'সঠিক হিসাব দিন');
      return;
    }
    if (allowZero ? res.value < 0 : res.value <= 0) {
      setErrorMsg(
        allowZero
          ? 'টাকার পরিমাণ ০ বা তার বেশি হতে হবে'
          : 'টাকার পরিমাণ ০-এর বেশি হতে হবে',
      );
      return;
    }
    onApply(String(res.value));
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        appendDecimal();
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        appendOperator(e.key);
      } else if (e.key === '%') {
        e.preventDefault();
        appendPercent();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Delete' || e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        handleClear();
      } else if (e.key === '=') {
        e.preventDefault();
        handleEquals();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (hasOperatorInExpr) {
          handleEquals();
        } else {
          handleApply();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  if (!isOpen) return null;

  const canApply = allowZero
    ? !expression || (evalResult.ok && evalResult.value >= 0)
    : evalResult.ok && evalResult.value > 0;

  return (
    <div
      className="fixed inset-0 z-[60] w-full overflow-hidden bg-white flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
      style={{ height: 'var(--vvh, 100dvh)', top: 'var(--vvo, 0px)' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="amount-calculator-title"
    >
      {/* Header */}
      <div className="border-b border-slate-200 bg-white shrink-0">
        <div className="w-full flex items-center justify-between px-3 sm:px-6 lg:px-8 py-2 sm:py-3">
          <h3 id="amount-calculator-title" className="text-sm sm:text-lg font-bold text-slate-900">
            টাকার পরিমাণ
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 sm:p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            aria-label="ক্যালকুলেটর বন্ধ করুন"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>
      </div>

      {/* Display */}
      <div className="flex-[0.55] sm:flex-[0.8] min-h-[68px] sm:min-h-[104px] max-h-[32dvh] bg-slate-50 border-b border-slate-200 flex flex-col justify-end overflow-hidden shrink-0">
        <div className="w-full px-3 sm:px-6 lg:px-8 py-2 sm:py-5 space-y-1 sm:space-y-2">
          <div
            className="text-right font-mono tabular-nums text-[clamp(1.5rem,5.5vw,3.5rem)] font-bold text-slate-900 break-all leading-tight max-h-[18dvh] overflow-y-auto"
            aria-live="polite"
          >
            {formatDisplayExpression(expression)}
          </div>
          <div className="flex items-center justify-between gap-2 sm:gap-3 min-h-[1.25rem] sm:min-h-[1.75rem]">
            <span className="text-[11px] sm:text-sm text-red-600 font-medium truncate">
              {errorMsg || (!evalResult.ok && evalResult.error ? evalResult.error : '')}
            </span>
            <span className="text-sm sm:text-2xl font-mono tabular-nums font-semibold text-[#0F766E] shrink-0">
              {evalResult.ok && hasOperatorInExpr
                ? `= ${formatMoney(evalResult.value, currency)}`
                : evalResult.ok && (allowZero ? evalResult.value >= 0 : evalResult.value > 0)
                ? formatMoney(evalResult.value, currency)
                : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Keypad & Footer */}
      <div className="flex-[1.9] min-h-0 bg-white flex flex-col overflow-y-auto">
        <div className="w-full flex-1 min-h-0 flex flex-col p-2 sm:p-4 lg:p-5 gap-2 sm:gap-3">
          <div className="flex-1 min-h-0 grid grid-cols-4 grid-rows-5 gap-1.5 sm:gap-2.5 lg:gap-3">
            <button
              type="button"
              onClick={handleClear}
              className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-sm sm:text-lg font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 active:scale-[0.98] transition-all cursor-pointer"
            >
              C
            </button>
            <button
              type="button"
              onClick={handleBackspace}
              aria-label="এক ঘর মুছুন"
              className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-slate-700 bg-slate-100 hover:bg-slate-200 active:scale-[0.98] transition-all flex items-center justify-center cursor-pointer"
            >
              <Delete className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
            <button
              type="button"
              onClick={appendPercent}
              className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-base sm:text-xl font-mono font-semibold text-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] active:scale-[0.98] transition-all cursor-pointer"
            >
              %
            </button>
            <button
              type="button"
              onClick={() => appendOperator('/')}
              aria-label="ভাগ"
              className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-lg sm:text-2xl font-mono font-semibold text-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] active:scale-[0.98] transition-all cursor-pointer"
            >
              ÷
            </button>

            {['7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendDigit(d)}
                className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-lg sm:text-2xl font-mono font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 active:scale-[0.98] transition-all cursor-pointer"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => appendOperator('*')}
              aria-label="গুণ"
              className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-lg sm:text-2xl font-mono font-semibold text-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] active:scale-[0.98] transition-all cursor-pointer"
            >
              ×
            </button>

            {['4', '5', '6'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendDigit(d)}
                className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-lg sm:text-2xl font-mono font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 active:scale-[0.98] transition-all cursor-pointer"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => appendOperator('-')}
              aria-label="বিয়োগ"
              className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-lg sm:text-2xl font-mono font-semibold text-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] active:scale-[0.98] transition-all cursor-pointer"
            >
              −
            </button>

            {['1', '2', '3'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendDigit(d)}
                className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-lg sm:text-2xl font-mono font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 active:scale-[0.98] transition-all cursor-pointer"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => appendOperator('+')}
              aria-label="যোগ"
              className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-lg sm:text-2xl font-mono font-semibold text-[#0F766E] bg-[#CCFBF1]/60 hover:bg-[#CCFBF1] active:scale-[0.98] transition-all cursor-pointer"
            >
              +
            </button>

            <button
              type="button"
              onClick={() => appendDigit('00')}
              className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-base sm:text-xl font-mono font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 active:scale-[0.98] transition-all cursor-pointer"
            >
              00
            </button>
            <button
              type="button"
              onClick={() => appendDigit('0')}
              className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-lg sm:text-2xl font-mono font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 active:scale-[0.98] transition-all cursor-pointer"
            >
              0
            </button>
            <button
              type="button"
              onClick={appendDecimal}
              className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-lg sm:text-2xl font-mono font-semibold text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 active:scale-[0.98] transition-all cursor-pointer"
            >
              .
            </button>
            <button
              type="button"
              onClick={handleEquals}
              aria-label="ফলাফল দেখুন"
              className="h-full min-h-[36px] sm:min-h-[50px] rounded-xl sm:rounded-2xl text-lg sm:text-2xl font-mono font-bold text-[#0F766E] bg-[#CCFBF1] hover:bg-[#99F6E4] active:scale-[0.98] transition-all cursor-pointer"
            >
              =
            </button>
          </div>

          {/* Footer Action */}
          <div className="pt-0.5 sm:pt-1 flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 sm:px-5 py-2.5 sm:py-3.5 text-xs sm:text-base font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
            >
              বাতিল
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={!canApply}
              className="flex-1 inline-flex items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2.5 sm:py-3.5 text-xs sm:text-base font-semibold text-white bg-[#0F766E] hover:bg-[#0D9488] disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
            >
              <Check className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
              <span>ঠিক আছে — পরিমাণ বসান</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
