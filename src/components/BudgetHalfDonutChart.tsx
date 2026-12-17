import { useMemo, useState } from 'react';
import type { CategoryKey, CurrencyCode } from '../types/budget';
import type { CategoryTreeNode } from '../utils/budgetHierarchy';
import { formatMoney, toBnDigits } from '../utils/formatters';

interface BudgetHalfDonutChartProps {
  selectedMonthKey: string;
  totalBudget: number;
  totalSpent: number;
  tree: CategoryTreeNode[];
  currency: CurrencyCode;
  onSelectCategory?: (category: CategoryKey) => void;
}

interface ArcSegment {
  key: string;
  label: string;
  color: string;
  amount: number;
  limit: number;
  startAngle: number;
  endAngle: number;
  isRemaining?: boolean;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 180) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const safeEnd = Math.min(180, Math.max(startAngle + 0.4, endAngle));
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, safeEnd);
  const largeArc = safeEnd - startAngle > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function BudgetHalfDonutChart({
  selectedMonthKey: _selectedMonthKey,
  totalBudget,
  totalSpent,
  tree,
  currency,
  onSelectCategory,
}: BudgetHalfDonutChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const denominator = Math.max(totalBudget, totalSpent, 1);
  const usedPct = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : totalSpent > 0 ? 100 : 0;
  const remaining = totalBudget - totalSpent;
  const isOver = totalBudget > 0 ? totalSpent > totalBudget : totalSpent > 0;
  const isWarning = !isOver && totalBudget > 0 && totalSpent >= totalBudget * 0.8;

  const segments = useMemo<ArcSegment[]>(() => {
    const activeCats = tree.filter((c) => c.spent > 0).sort((a, b) => b.spent - a.spent);
    const list: ArcSegment[] = [];
    let currentAngle = 0;

    for (const cat of activeCats) {
      const span = (cat.spent / denominator) * 180;
      if (span <= 0) continue;
      const nextAngle = Math.min(180, currentAngle + span);
      list.push({
        key: cat.key,
        label: cat.label,
        color: isOver && nextAngle > (totalBudget / denominator) * 180 ? '#DC2626' : cat.color,
        amount: cat.spent,
        limit: cat.limit,
        startAngle: currentAngle,
        endAngle: nextAngle,
      });
      currentAngle = nextAngle;
    }

    if (totalBudget > totalSpent && currentAngle < 180) {
      list.push({
        key: 'remaining',
        label: 'অবশিষ্ট বাজেট',
        color: '#E2E8F0',
        amount: totalBudget - totalSpent,
        limit: totalBudget,
        startAngle: currentAngle,
        endAngle: 180,
        isRemaining: true,
      });
    }

    return list;
  }, [tree, denominator, totalBudget, totalSpent, isOver]);

  const hoveredSeg = segments.find((s) => s.key === hoveredKey) || null;

  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-3 sm:gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base sm:text-lg font-bold text-slate-900">প্রোগ্রেস</h2>
        <span className="text-xs sm:text-sm font-semibold text-emerald-700">
          বাজেট এবং খরচের গ্রাফ
        </span>
      </div>

      <div className="flex flex-col items-center justify-center py-0.5 sm:py-1">
        {/* Semi-Circle Half Donut SVG */}
        <div className="w-full flex flex-col items-center">
          <div className="relative w-full max-w-[300px] sm:max-w-[350px]">
            <svg viewBox="0 0 320 185" className="w-full h-auto overflow-visible" role="img" aria-label="বাজেট খরচের হাফ ডোনাট চার্ট">
              {/* Track background */}
              <path
                d={describeArc(160, 162, 118, 0, 180)}
                fill="none"
                stroke="#F1F5F9"
                strokeWidth="30"
                strokeLinecap="butt"
              />

              {/* Segments */}
              {segments.map((seg) => {
                const isHovered = hoveredKey === seg.key;
                const d = describeArc(160, 162, 118, seg.startAngle, seg.endAngle);
                return (
                  <path
                    key={seg.key}
                    d={d}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isHovered ? 35 : 30}
                    strokeOpacity={hoveredKey && !isHovered ? 0.45 : 1}
                    className="transition-all duration-150 cursor-pointer"
                    onMouseEnter={() => setHoveredKey(seg.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                    onClick={() => {
                      if (!seg.isRemaining && onSelectCategory) {
                        onSelectCategory(seg.key as CategoryKey);
                      }
                    }}
                  />
                );
              })}

              {/* Center Metric Readout */}
              <text
                x="160"
                y="108"
                textAnchor="middle"
                fontSize="12"
                fontWeight="600"
                fill={
                  hoveredSeg
                    ? '#475569'
                    : isOver
                    ? '#DC2626'
                    : isWarning
                    ? '#B45309'
                    : '#0F766E'
                }
              >
                {hoveredSeg
                  ? hoveredSeg.label
                  : totalBudget === 0
                  ? 'বাজেট সেট করা নেই'
                  : isOver
                  ? `বাজেট অতিক্রম (${toBnDigits(usedPct)}%)`
                  : isWarning
                  ? `সতর্কতা (${toBnDigits(usedPct)}% ব্যবহৃত)`
                  : `স্বাভাবিক (${toBnDigits(usedPct)}% ব্যবহৃত)`}
              </text>

              <text
                x="160"
                y="138"
                textAnchor="middle"
                fontSize="24"
                fontWeight="700"
                fill="#0F172A"
                className="font-mono tabular-nums"
              >
                {formatMoney(hoveredSeg ? hoveredSeg.amount : totalSpent, currency)}
              </text>

              <text x="160" y="160" textAnchor="middle" fontSize="11.5" fill="#64748B">
                {hoveredSeg
                  ? hoveredSeg.isRemaining
                    ? `মোট বাজেট ${formatMoney(totalBudget, currency)}`
                    : hoveredSeg.limit > 0
                    ? `খাত বাজেট ${formatMoney(hoveredSeg.limit, currency)}`
                    : `মোট খরচের ${toBnDigits(totalSpent > 0 ? Math.round((hoveredSeg.amount / totalSpent) * 100) : 0)}%`
                  : totalBudget > 0
                  ? `মোট বাজেট ${formatMoney(totalBudget, currency)}`
                  : 'বাজেট তৈরি করতে ক্লিক করুন'}
              </text>
            </svg>
          </div>

          <div className="w-full max-w-[350px] flex items-center justify-between text-xs text-slate-600 border-t border-slate-100 pt-2.5 mt-1">
            <span>
              খরচ:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {formatMoney(totalSpent, currency)}
              </strong>
            </span>
            <span>
              {remaining >= 0 ? 'অবশিষ্ট:' : 'অতিরিক্ত:'}{' '}
              <strong
                className={`font-mono tabular-nums ${
                  remaining < 0 ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {formatMoney(Math.abs(remaining), currency)}
              </strong>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
