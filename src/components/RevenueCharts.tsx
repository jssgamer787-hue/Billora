import React, { useMemo, useState } from 'react';
import type { Invoice } from '../types/borebill';
import {
  buildDailyRevenueSeries,
  buildMonthlyRevenueSeries,
  formatINR,
} from '../utils/billing';

interface RevenueChartsProps {
  invoices: Invoice[];
}

export function RevenueCharts({ invoices }: RevenueChartsProps) {
  const [mode, setMode] = useState<'daily' | 'monthly'>('daily');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const anchorDate = useMemo(() => {
    const dates = invoices.map((i) => i.date).filter(Boolean).sort();
    const today = new Date().toISOString().slice(0, 10);
    const latest = dates[dates.length - 1] || today;
    return latest > today ? latest : today;
  }, [invoices]);

  const dailySeries = useMemo(
    () => buildDailyRevenueSeries(invoices, 14, anchorDate),
    [invoices, anchorDate]
  );

  const monthlySeries = useMemo(
    () => buildMonthlyRevenueSeries(invoices, 6, anchorDate),
    [invoices, anchorDate]
  );

  const series = mode === 'daily' ? dailySeries : monthlySeries;
  const maxRevenue = Math.max(1000, ...series.map((p) => p.revenue));
  const totalInRange = series.reduce((s, p) => s + p.revenue, 0);
  const totalBillsInRange = series.reduce((s, p) => s + p.count, 0);
  const activePoint = hoveredIdx !== null ? series[hoveredIdx] : null;

  // Plot geometry for crisp myBillBook-style smooth violet line + area chart
  const plotLeft = 64;
  const plotRight = 702;
  const plotTop = 26;
  const plotBottom = 180;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const points = series.map((pt, idx) => {
    const x =
      series.length <= 1
        ? plotLeft + plotW / 2
        : plotLeft + (idx / (series.length - 1)) * plotW;
    const y = plotBottom - (pt.revenue / maxRevenue) * plotH;
    return { ...pt, x, y };
  });

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${plotBottom} L ${points[0].x.toFixed(1)} ${plotBottom} Z`
      : '';

  return (
    <section
      className="bg-white border border-[#E6E8F0] rounded-2xl p-5 space-y-4 shadow-xs"
      aria-label="Daily and monthly revenue analytics"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#17182B]">
            Sales Overview
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {mode === 'daily' ? 'Last 14 Days' : 'Last 6 Months'} · Period Total:{' '}
            <span className="font-mono font-bold text-[#17182B] tabular-nums">
              {formatINR(totalInRange)}
            </span>{' '}
            ({totalBillsInRange} bills)
            {activePoint && (
              <>
                {' '}
                · <span className="font-semibold text-[#5643E8]">{activePoint.label}:</span>{' '}
                <span className="font-mono font-bold text-[#5643E8] tabular-nums">
                  {formatINR(activePoint.revenue)}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F4F5FA] border border-[#E6E8F0] rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode('daily');
              setHoveredIdx(null);
            }}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              mode === 'daily'
                ? 'bg-[#5643E8] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#17182B]'
            }`}
          >
            Daily
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('monthly');
              setHoveredIdx(null);
            }}
            className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              mode === 'monthly'
                ? 'bg-[#5643E8] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#17182B]'
            }`}
          >
            Monthly
          </button>
        </div>
      </div>

      {/* Crisp Interactive myBillBook-Style Violet Line + Area Graph */}
      <div className="w-full overflow-x-auto">
        <svg
          viewBox="0 0 720 218"
          className="w-full min-w-[500px] h-[205px]"
          role="img"
          aria-label={mode === 'daily' ? 'Daily sales overview chart' : 'Monthly sales overview chart'}
        >
          <defs>
            <linearGradient id="billoraSalesArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5643E8" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#5643E8" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal gridlines & Y labels */}
          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            const y = plotBottom - ratio * plotH;
            const val = Math.round(maxRevenue * ratio);
            return (
              <g key={ratio}>
                <line
                  x1={plotLeft}
                  y1={y}
                  x2={plotRight}
                  y2={y}
                  stroke="#E8EAF2"
                  strokeDasharray={ratio === 0 ? undefined : '3 4'}
                />
                <text
                  x={plotLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 font-mono"
                  fontSize={10}
                >
                  {val >= 1000 ? `₹${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k` : `₹${val}`}
                </text>
              </g>
            );
          })}

          {/* Shaded violet gradient area */}
          {areaPath && <path d={areaPath} fill="url(#billoraSalesArea)" />}

          {/* Primary violet trend line */}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#5643E8"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Interactive nodes & hover hit zones */}
          {points.map((pt, idx) => {
            const isHovered = hoveredIdx === idx;
            const hasSales = pt.revenue > 0;
            const hitW = plotW / Math.max(1, points.length);
            return (
              <g
                key={pt.key}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={pt.x - hitW / 2}
                  y={plotTop - 10}
                  width={hitW}
                  height={plotH + 34}
                  fill="transparent"
                />

                {isHovered && (
                  <line
                    x1={pt.x}
                    y1={plotTop}
                    x2={pt.x}
                    y2={plotBottom}
                    stroke="#5643E8"
                    strokeOpacity={0.3}
                    strokeDasharray="3 3"
                  />
                )}

                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 5.5 : hasSales ? 3.8 : 2.5}
                  fill={isHovered ? '#EF6820' : hasSales ? '#5643E8' : '#CBD5E1'}
                  stroke="#FFFFFF"
                  strokeWidth={2}
                />

                {(isHovered || (hasSales && mode === 'monthly')) && (
                  <text
                    x={pt.x}
                    y={Math.max(15, pt.y - 10)}
                    textAnchor="middle"
                    className="fill-[#17182B] font-mono font-bold"
                    fontSize={10}
                  >
                    {formatINR(pt.revenue, false)}
                  </text>
                )}

                <text
                  x={pt.x}
                  y={200}
                  textAnchor="middle"
                  className={isHovered ? 'fill-[#5643E8] font-bold' : 'fill-slate-500'}
                  fontSize={10}
                >
                  {pt.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
