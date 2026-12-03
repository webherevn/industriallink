'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Calendar,
  Clock,
  Download,
  ExternalLink,
  Gauge,
  Globe,
  Layers,
  Megaphone,
  Monitor,
  Search,
  ShieldBan,
  Smartphone,
  Tablet,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { Button, Card, Input, Select } from '@/components/ui';
import { ApiError } from '@/lib/api';
import {
  fetchAnalyticsMyIp,
  fetchAnalyticsOverview,
  fetchAnalyticsPageDetail,
  fetchAnalyticsRealtime,
  fetchAnalyticsSession,
  fetchAnalyticsSessions,
  type AnalyticsFunnelStep,
  type AnalyticsHeatmapCell,
  type AnalyticsPeriod,
  type AnalyticsRange,
  type AnalyticsSegment,
  type AnalyticsSeriesPoint,
} from '@/lib/admin-analytics';
import { siteUrl } from '@/lib/public-paths';

const RANGES: Array<{ id: AnalyticsRange; label: string }> = [
  { id: 'today', label: 'Hôm nay' },
  { id: 'yesterday', label: 'Hôm qua' },
  { id: '7d', label: '7 ngày' },
  { id: '30d', label: '30 ngày' },
  { id: '90d', label: '90 ngày' },
  { id: 'custom', label: 'Tuỳ chỉnh' },
];

const SEGMENTS: Array<{ id: AnalyticsSegment; label: string; hint: string }> = [
  { id: 'all', label: 'Tất cả lưu lượng', hint: 'Toàn bộ trang trên nền tảng' },
  { id: 'public', label: 'Trang công khai (Khách / SEO)', hint: 'Loại trừ cổng làm việc nội bộ & NTD' },
  { id: 'portal', label: 'Cổng NTD & Ứng viên', hint: 'Chỉ các trang dashboard, quản lý tin, CRM' },
];

type ChartMetric = 'pageviews' | 'visitors' | 'sessions' | 'avgDurationMs';

const CHART_METRICS: Array<{ id: ChartMetric; label: string; color: string }> = [
  { id: 'pageviews', label: 'Lượt xem', color: '#072348' },
  { id: 'visitors', label: 'Người dùng', color: '#E8872A' },
  { id: 'sessions', label: 'Phiên', color: '#0B6BCB' },
  { id: 'avgDurationMs', label: 'Thời gian TB', color: '#059669' },
];

const DEVICE_LABEL: Record<string, string> = {
  desktop: 'Máy tính',
  mobile: 'Điện thoại',
  tablet: 'Máy tính bảng',
};

const CHANNEL_COLOR: Record<string, string> = {
  'Organic Search': 'bg-emerald-500',
  Direct: 'bg-[#072348]',
  'Social & Zalo': 'bg-[#E8872A]',
  'Referral / UTM': 'bg-violet-500',
};

function todayIso(): string {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

function daysAgoIso(days: number): string {
  const d = new Date(Date.now() + 7 * 60 * 60 * 1000 - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  });
}

function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  if (min < 60) return rem ? `${min}p ${rem}s` : `${min} phút`;
  const hours = Math.floor(min / 60);
  return `${hours}g ${min % 60}p`;
}

function formatMetricVal(metric: ChartMetric, val: number): string {
  if (metric === 'avgDurationMs') return val > 0 ? formatDuration(val) : '0s';
  return val.toLocaleString('vi-VN');
}

function Delta({
  current,
  previous,
  invert = false,
  suffix = '%',
}: {
  current: number;
  previous: number;
  invert?: boolean;
  suffix?: string;
}) {
  if (previous === 0) {
    return (
      <span className="text-[11px] font-medium text-slate-400">
        {current === 0 ? 'Không đổi so với kỳ trước' : 'Chưa có kỳ trước để so'}
      </span>
    );
  }
  const raw = ((current - previous) / Math.abs(previous)) * 100;
  const value = Math.round(raw * 10) / 10;
  if (Math.abs(value) < 0.1) {
    return <span className="text-[11px] font-medium text-slate-400">Không đổi so với kỳ trước</span>;
  }
  const up = value > 0;
  const good = invert ? !up : up;
  return (
    <span className={clsx('text-[11px] font-semibold', good ? 'text-emerald-600' : 'text-rose-600')}>
      {up ? '↑' : '↓'} {Math.abs(value)}
      {suffix} so với kỳ trước
    </span>
  );
}

function MetricCard({
  label,
  value,
  hint,
  active = false,
  onClick,
  children,
}: {
  label: string;
  value: string;
  hint?: string;
  active?: boolean;
  onClick?: () => void;
  children?: ReactNode;
}) {
  const content = (
    <Card
      className={clsx(
        'admin-dash-card h-full !p-4 transition',
        onClick && 'cursor-pointer hover:ring-2 hover:ring-[#E8872A]/40',
        active && 'ring-2 ring-[#072348]',
      )}
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</p>
      <p className="mt-2 text-[1.65rem] font-bold leading-none tracking-tight text-[#072348]">
        {value}
      </p>
      <div className="mt-2">{children}</div>
      {hint ? <p className="mt-1 text-[11px] text-slate-400">{hint}</p> : null}
    </Card>
  );
  if (!onClick) return content;
  return (
    <button type="button" onClick={onClick} className="w-full text-left">
      {content}
    </button>
  );
}

function ShareList({
  rows,
  empty,
  barClass = 'bg-[#E8872A]',
  showPercent = false,
}: {
  rows: Array<{ label: string; value: number; detail?: string; colorClass?: string }>;
  empty: string;
  barClass?: string;
  showPercent?: boolean;
}) {
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  const max = Math.max(1, ...rows.map((row) => row.value));
  if (rows.length === 0) return <p className="text-sm text-slate-400">{empty}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((row) => {
        const pct = total > 0 ? Math.round((row.value / total) * 1000) / 10 : 0;
        return (
          <li key={row.label}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate font-medium text-[#072348]">{row.label}</span>
              <span className="shrink-0 text-xs text-slate-500">
                <span className="font-semibold text-[#072348]">
                  {row.value.toLocaleString('vi-VN')}
                </span>
                {showPercent ? <span className="ml-1 text-slate-400">({pct}%)</span> : null}
                {row.detail ? <span className="text-slate-400"> · {row.detail}</span> : null}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className={clsx('admin-dash-bar h-full rounded-full', row.colorClass || barClass)}
                style={{ width: `${Math.max(4, Math.round((row.value / max) * 100))}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Panel({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="admin-dash-card !p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[#072348]">{title}</p>
          {subtitle ? <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      <div className="mt-4">{children}</div>
    </Card>
  );
}

function Ga4TrendChart({
  series,
  metric,
  showCompare,
}: {
  series: AnalyticsSeriesPoint[];
  metric: ChartMetric;
  showCompare: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const meta = CHART_METRICS.find((m) => m.id === metric)!;

  const getCurrent = (p: AnalyticsSeriesPoint) => p[metric];
  const getPrev = (p: AnalyticsSeriesPoint) => {
    if (metric === 'pageviews') return p.prevPageviews;
    if (metric === 'visitors') return p.prevVisitors;
    if (metric === 'sessions') return p.prevSessions;
    return p.prevAvgDurationMs;
  };

  const values = series.map(getCurrent);
  const prevValues = series.map(getPrev);
  const rawMax = Math.max(
    1,
    ...values,
    ...(showCompare ? prevValues : [0]),
  );
  // Làm tròn mốc trục tung cho đẹp
  const yMax = rawMax <= 5 ? 5 : Math.ceil(rawMax * 1.15);

  const W = 920;
  const H = 250;
  const padL = 52;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xOf = (i: number) =>
    series.length <= 1 ? padL + plotW / 2 : padL + (i / (series.length - 1)) * plotW;
  const yOf = (v: number) => padT + plotH - (v / yMax) * plotH;

  const mainPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(getCurrent(p)).toFixed(1)}`)
    .join(' ');
  const areaPath =
    series.length > 0
      ? `${mainPath} L ${xOf(series.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xOf(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';
  const prevPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(getPrev(p)).toFixed(1)}`)
    .join(' ');

  const gridTicks = [0, 0.25, 0.5, 0.75, 1];
  const labelStep = series.length > 35 ? Math.ceil(series.length / 10) : series.length > 14 ? 2 : 1;
  const hovered = hoverIdx !== null ? series[hoverIdx] : null;

  if (series.length === 0) {
    return (
      <p className="py-12 text-center text-sm text-slate-400">
        Chưa có dữ liệu xu hướng trong kỳ này.
      </p>
    );
  }

  return (
    <div className="relative select-none">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-64 w-full overflow-visible"
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={`grad-${metric}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={meta.color} stopOpacity="0.22" />
            <stop offset="100%" stopColor={meta.color} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines + Y-axis labels */}
        {gridTicks.map((t) => {
          const val = Math.round(yMax * t);
          const y = yOf(val);
          return (
            <g key={t}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray={t === 0 ? undefined : '3 3'}
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-medium"
              >
                {metric === 'avgDurationMs' ? formatDuration(val) : val.toLocaleString('vi-VN')}
              </text>
            </g>
          );
        })}

        {/* Area fill */}
        <path d={areaPath} fill={`url(#grad-${metric})`} />

        {/* Previous period dashed line */}
        {showCompare ? (
          <path
            d={prevPath}
            fill="none"
            stroke="#94a3b8"
            strokeWidth="1.75"
            strokeDasharray="5 4"
          />
        ) : null}

        {/* Current period main line */}
        <path d={mainPath} fill="none" stroke={meta.color} strokeWidth="2.5" strokeLinejoin="round" />

        {/* Hover vertical crosshair */}
        {hoverIdx !== null && hovered ? (
          <>
            <line
              x1={xOf(hoverIdx)}
              x2={xOf(hoverIdx)}
              y1={padT}
              y2={padT + plotH}
              stroke="#cbd5e1"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            {showCompare ? (
              <circle
                cx={xOf(hoverIdx)}
                cy={yOf(getPrev(hovered))}
                r="4"
                fill="#94a3b8"
                stroke="#fff"
                strokeWidth="2"
              />
            ) : null}
            <circle
              cx={xOf(hoverIdx)}
              cy={yOf(getCurrent(hovered))}
              r="5.5"
              fill={meta.color}
              stroke="#fff"
              strokeWidth="2.5"
            />
          </>
        ) : null}

        {/* Dots when points are sparse */}
        {series.length <= 16
          ? series.map((p, i) => (
              <circle
                key={p.label}
                cx={xOf(i)}
                cy={yOf(getCurrent(p))}
                r={hoverIdx === i ? 5 : 3}
                fill={meta.color}
                stroke="#fff"
                strokeWidth="1.5"
              />
            ))
          : null}

        {/* X-axis labels */}
        {series.map((p, i) =>
          i % labelStep === 0 || i === series.length - 1 ? (
            <text
              key={`lbl-${p.label}-${i}`}
              x={xOf(i)}
              y={H - 8}
              textAnchor="middle"
              className="fill-slate-400 text-[10px] font-medium"
            >
              {p.label}
            </text>
          ) : null,
        )}

        {/* Invisible hit targets for smooth hover */}
        {series.map((p, i) => {
          const stepW = series.length > 1 ? plotW / (series.length - 1) : plotW;
          return (
            <rect
              key={`hit-${p.label}-${i}`}
              x={Math.max(padL, xOf(i) - stepW / 2)}
              y={padT}
              width={stepW}
              height={plotH}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(i)}
            />
          );
        })}
      </svg>

      {/* Floating tooltip */}
      {hoverIdx !== null && hovered ? (
        <div
          className="pointer-events-none absolute top-2 z-20 min-w-[170px] rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur"
          style={{
            left: `${Math.min(76, Math.max(4, (xOf(hoverIdx) / W) * 100))}%`,
          }}
        >
          <p className="font-bold text-[#072348]">{hovered.label}</p>
          <div className="mt-1.5 space-y-1">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-slate-600">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.color }} />
                {meta.label}
              </span>
              <span className="font-bold text-[#072348]">
                {formatMetricVal(metric, getCurrent(hovered))}
              </span>
            </div>
            {showCompare ? (
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1.5 text-slate-400">
                  <span className="h-2 w-2 rounded-full bg-slate-400" />
                  Kỳ trước
                </span>
                <span className="font-semibold text-slate-500">
                  {formatMetricVal(metric, getPrev(hovered))}
                </span>
              </div>
            ) : null}
            <div className="mt-1 flex items-center justify-between gap-3 border-t border-slate-100 pt-1 text-[11px] text-slate-400">
              <span>{hovered.visitors} người dùng</span>
              <span>{hovered.sessions} phiên</span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const DOW_ORDER: Array<{ dow: number; label: string }> = [
  { dow: 1, label: 'T2' },
  { dow: 2, label: 'T3' },
  { dow: 3, label: 'T4' },
  { dow: 4, label: 'T5' },
  { dow: 5, label: 'T6' },
  { dow: 6, label: 'T7' },
  { dow: 0, label: 'CN' },
];

function FunnelCard({
  title,
  subtitle,
  icon,
  steps,
  accentClass,
}: {
  title: string;
  subtitle: string;
  icon: ReactNode;
  steps: AnalyticsFunnelStep[];
  accentClass: string;
}) {
  const top = Math.max(1, steps[0]?.count ?? 0);
  const scaleMax = Math.max(1, ...steps.map((s) => s.count));
  return (
    <Card className="admin-dash-card !p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-[#072348]">
            {icon}
            {title}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>
        </div>
        {steps.length >= 2 && (steps[0]?.count ?? 0) > 0 ? (
          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-100">
            Chuyển đổi cuối:{' '}
            {Math.min(100, Math.round((steps[steps.length - 1]!.count / top) * 1000) / 10)}%
          </span>
        ) : null}
      </div>

      <div className="mt-4 space-y-3">
        {steps.map((s, idx) => {
          const prevCount = idx === 0 ? s.count : steps[idx - 1]!.count;
          const stepRate =
            idx === 0
              ? 100
              : prevCount > 0
                ? Math.round((s.count / prevCount) * 1000) / 10
                : null;
          const widthPct =
            s.count > 0 ? Math.min(100, Math.max(6, Math.round((s.count / scaleMax) * 100))) : 0;
          return (
            <div key={s.step}>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-semibold text-[#072348]">
                  <span className="mr-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-600">
                    {idx + 1}
                  </span>
                  {s.step}
                </span>
                <span className="shrink-0">
                  <span className="font-bold text-[#072348]">
                    {s.count.toLocaleString('vi-VN')}
                  </span>
                  {idx > 0 ? (
                    <span className="ml-1.5 text-[11px] font-medium text-slate-400">
                      {stepRate !== null
                        ? `(${stepRate}% từ bước ${idx})`
                        : s.count > 0
                          ? '(từ tài khoản sẵn có)'
                          : '(0%)'}
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={clsx('h-full rounded-full transition-all', accentClass)}
                  style={{ width: `${widthPct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function HeatmapCard({ cells }: { cells: AnalyticsHeatmapCell[] }) {
  const map = new Map<string, AnalyticsHeatmapCell>();
  let maxHits = 0;
  let peakCell: AnalyticsHeatmapCell | null = null;
  for (const c of cells) {
    map.set(`${c.dow}-${c.hour}`, c);
    if (c.hits > maxHits) {
      maxHits = c.hits;
      peakCell = c;
    }
  }
  const peakDowLabel = peakCell
    ? DOW_ORDER.find((d) => d.dow === peakCell!.dow)?.label ?? ''
    : '';

  function cellBg(hits: number): string {
    if (hits <= 0 || maxHits <= 0) return 'bg-slate-100';
    const ratio = hits / maxHits;
    if (ratio >= 0.75) return 'bg-[#072348]';
    if (ratio >= 0.5) return 'bg-[#E8872A]';
    if (ratio >= 0.25) return 'bg-[#F5B97A]';
    return 'bg-[#FFEAD4]';
  }

  return (
    <Card className="admin-dash-card !p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-semibold text-[#072348]">
            <Clock className="h-4 w-4 text-[#E8872A]" />
            Heatmap giờ vàng truy cập (7 ngày × 24 giờ · Giờ VN)
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            Xác định khung giờ ứng viên &amp; NTD hoạt động mạnh nhất để đăng tin, đẩy bài Blog và chạy Ads
          </p>
        </div>
        {peakCell ? (
          <span className="rounded-full bg-[#FFF8F1] px-3 py-1 text-xs font-semibold text-[#B85D0B] ring-1 ring-[#FFD0A3]">
            Giờ vàng: {peakDowLabel} · {String(peakCell.hour).padStart(2, '0')}:00 (
            {peakCell.hits} lượt xem)
          </span>
        ) : null}
      </div>

      <div className="mt-4 overflow-x-auto">
        <div className="min-w-[680px]">
          <div className="mb-1.5 grid grid-cols-[32px_repeat(24,minmax(0,1fr))] gap-1 text-center text-[10px] text-slate-400">
            <span />
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h}>{h % 2 === 0 ? `${h}h` : ''}</span>
            ))}
          </div>
          <div className="space-y-1">
            {DOW_ORDER.map((d) => (
              <div
                key={d.dow}
                className="grid grid-cols-[32px_repeat(24,minmax(0,1fr))] items-center gap-1"
              >
                <span className="text-[11px] font-semibold text-slate-500">{d.label}</span>
                {Array.from({ length: 24 }, (_, h) => {
                  const found = map.get(`${d.dow}-${h}`);
                  const hits = found?.hits ?? 0;
                  const visitors = found?.visitors ?? 0;
                  return (
                    <div
                      key={h}
                      title={`${d.label} · ${String(h).padStart(2, '0')}:00 — ${hits} lượt xem (${visitors} người)`}
                      className={clsx(
                        'h-5 rounded-[4px] transition hover:ring-2 hover:ring-[#072348]/40',
                        cellBg(hits),
                      )}
                    />
                  );
                })}
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-end gap-2 text-[11px] text-slate-400">
            <span>Ít</span>
            <span className="h-3 w-3 rounded-sm bg-slate-100" />
            <span className="h-3 w-3 rounded-sm bg-[#FFEAD4]" />
            <span className="h-3 w-3 rounded-sm bg-[#F5B97A]" />
            <span className="h-3 w-3 rounded-sm bg-[#E8872A]" />
            <span className="h-3 w-3 rounded-sm bg-[#072348]" />
            <span>Đông nhất</span>
          </div>
        </div>
      </div>
    </Card>
  );
}

function formatLcp(ms: number | null | undefined): { label: string; tone: string } | null {
  if (ms === null || ms === undefined || ms <= 0) return null;
  const sec = Math.round(ms / 100) / 10;
  if (ms <= 2500) return { label: `${sec}s`, tone: 'bg-emerald-50 text-emerald-700' };
  if (ms <= 4000) return { label: `${sec}s`, tone: 'bg-amber-50 text-amber-800' };
  return { label: `${sec}s`, tone: 'bg-rose-50 text-rose-700' };
}

function vitalBadge(
  name: 'LCP' | 'INP' | 'CLS',
  value: number | null | undefined,
): { display: string; status: string; tone: string } {
  if (value === null || value === undefined) {
    return { display: '—', status: 'Chưa đủ mẫu', tone: 'bg-slate-100 text-slate-500' };
  }
  if (name === 'LCP') {
    const sec = Math.round(value / 100) / 10;
    if (value <= 2500) return { display: `${sec}s`, status: 'Tốt', tone: 'bg-emerald-50 text-emerald-700' };
    if (value <= 4000) return { display: `${sec}s`, status: 'Cần cải thiện', tone: 'bg-amber-50 text-amber-800' };
    return { display: `${sec}s`, status: 'Chậm', tone: 'bg-rose-50 text-rose-700' };
  }
  if (name === 'INP') {
    if (value <= 200) return { display: `${value}ms`, status: 'Tốt', tone: 'bg-emerald-50 text-emerald-700' };
    if (value <= 500) return { display: `${value}ms`, status: 'Cần cải thiện', tone: 'bg-amber-50 text-amber-800' };
    return { display: `${value}ms`, status: 'Chậm', tone: 'bg-rose-50 text-rose-700' };
  }
  if (value <= 0.1) return { display: String(value), status: 'Tốt', tone: 'bg-emerald-50 text-emerald-700' };
  if (value <= 0.25) return { display: String(value), status: 'Cần cải thiện', tone: 'bg-amber-50 text-amber-800' };
  return { display: String(value), status: 'Kém', tone: 'bg-rose-50 text-rose-700' };
}

const EXCLUDE_IPS_KEY = 'inlink_analytics_exclude_ips';
const EXCLUDE_ON_KEY = 'inlink_analytics_exclude_on';

export function AdminAnalyticsPage() {
  const [range, setRange] = useState<AnalyticsRange>('7d');
  const [segment, setSegment] = useState<AnalyticsSegment>('all');
  const [customFrom, setCustomFrom] = useState(() => daysAgoIso(13));
  const [customTo, setCustomTo] = useState(() => todayIso());
  const [chartMetric, setChartMetric] = useState<ChartMetric>('pageviews');
  const [showCompare, setShowCompare] = useState(true);
  const [techTab, setTechTab] = useState<'device' | 'browser' | 'os'>('device');
  const [pageTab, setPageTab] = useState<'all' | 'jobs' | 'blog' | 'company'>('all');

  // Internal IP exclusion (saved in localStorage)
  const [excludeIps, setExcludeIps] = useState<string[]>([]);
  const [excludeEnabled, setExcludeEnabled] = useState(false);
  const [ipModalOpen, setIpModalOpen] = useState(false);
  const [ipInput, setIpInput] = useState('');

  // Page Drill-down Drawer
  const [drillPath, setDrillPath] = useState<string | null>(null);

  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [sessionDevice, setSessionDevice] = useState('');
  const [engagedOnly, setEngagedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedIps = window.localStorage.getItem(EXCLUDE_IPS_KEY);
      const savedOn = window.localStorage.getItem(EXCLUDE_ON_KEY);
      if (savedIps) {
        const parsed = JSON.parse(savedIps);
        if (Array.isArray(parsed)) setExcludeIps(parsed.filter((x) => typeof x === 'string'));
      }
      if (savedOn === '1') setExcludeEnabled(true);
    } catch {
      // ignore storage error
    }
  }, []);

  function saveExcludeIps(nextIps: string[], nextOn = excludeEnabled) {
    const clean = [...new Set(nextIps.map((s) => s.trim()).filter(Boolean))].slice(0, 20);
    setExcludeIps(clean);
    setExcludeEnabled(nextOn);
    try {
      window.localStorage.setItem(EXCLUDE_IPS_KEY, JSON.stringify(clean));
      window.localStorage.setItem(EXCLUDE_ON_KEY, nextOn ? '1' : '0');
    } catch {
      // ignore
    }
  }

  const activeExcludeIps = excludeEnabled ? excludeIps : [];
  const excludeKey = activeExcludeIps.join(',');

  const myIpQuery = useQuery({
    queryKey: ['admin-analytics-my-ip'],
    queryFn: fetchAnalyticsMyIp,
    staleTime: 5 * 60_000,
  });

  const overview = useQuery({
    queryKey: [
      'admin-analytics',
      range,
      segment,
      range === 'custom' ? customFrom : '',
      range === 'custom' ? customTo : '',
      excludeKey,
    ],
    queryFn: () =>
      fetchAnalyticsOverview({
        range,
        segment,
        from: range === 'custom' ? customFrom : undefined,
        to: range === 'custom' ? customTo : undefined,
        excludeIps: activeExcludeIps,
      }),
    refetchInterval: 30_000,
  });
  const realtime = useQuery({
    queryKey: ['admin-analytics-live'],
    queryFn: fetchAnalyticsRealtime,
    refetchInterval: 5_000,
  });
  const sessions = useQuery({
    queryKey: [
      'admin-analytics-sessions',
      page,
      q,
      segment,
      sessionDevice,
      engagedOnly,
      range,
      range === 'custom' ? customFrom : '',
      range === 'custom' ? customTo : '',
      excludeKey,
    ],
    queryFn: () =>
      fetchAnalyticsSessions({
        page,
        q,
        segment,
        device: sessionDevice,
        engagedOnly,
        range,
        from: range === 'custom' ? customFrom : undefined,
        to: range === 'custom' ? customTo : undefined,
        excludeIps: activeExcludeIps,
      }),
    refetchInterval: 15_000,
  });
  const detail = useQuery({
    queryKey: ['admin-analytics-session', openId],
    queryFn: () => fetchAnalyticsSession(openId as string),
    enabled: Boolean(openId),
  });
  const pageDetailQuery = useQuery({
    queryKey: [
      'admin-analytics-page-detail',
      drillPath,
      range,
      segment,
      range === 'custom' ? customFrom : '',
      range === 'custom' ? customTo : '',
      excludeKey,
    ],
    queryFn: () =>
      fetchAnalyticsPageDetail({
        path: drillPath!,
        range,
        segment,
        from: range === 'custom' ? customFrom : undefined,
        to: range === 'custom' ? customTo : undefined,
        excludeIps: activeExcludeIps,
      }),
    enabled: Boolean(drillPath),
  });

  useEffect(() => {
    setPage(1);
    setOpenId(null);
  }, [range, customFrom, customTo, excludeKey]);

  const error = overview.error || realtime.error || sessions.error;
  const denied = error instanceof ApiError && error.status === 403;
  const stats = overview.data;
  const previous: AnalyticsPeriod | undefined = stats?.previous;
  const series = stats?.series ?? [];
  const totalPages = sessions.data
    ? Math.max(1, Math.ceil(sessions.data.total / sessions.data.limit))
    : 1;
  const audience = (stats?.newVisitors ?? 0) + (stats?.returningVisitors ?? 0);

  const liveMinutes = realtime.data?.perMinute ?? [];
  const maxLiveHits = useMemo(
    () => Math.max(1, ...liveMinutes.map((m) => m.hits)),
    [liveMinutes],
  );
  const liveDeviceTotal = (realtime.data?.devices ?? []).reduce((s, d) => s + d.visitors, 0);

  const filteredTopPages = useMemo(() => {
    const all = stats?.topPages ?? [];
    if (pageTab === 'jobs') {
      return all.filter(
        (p) =>
          p.path.startsWith('/viec-lam') ||
          p.path === '/search' ||
          (p.path.startsWith('/jobs/') &&
            !p.path.startsWith('/jobs/manage') &&
            !p.path.startsWith('/jobs/new')),
      );
    }
    if (pageTab === 'blog') {
      return all.filter(
        (p) =>
          p.path.startsWith('/blog') ||
          p.path.startsWith('/danh-muc') ||
          p.path.startsWith('/tac-gia') ||
          p.path.startsWith('/trang/'),
      );
    }
    if (pageTab === 'company') {
      return all.filter((p) => p.path.startsWith('/cong-ty'));
    }
    return all;
  }, [stats?.topPages, pageTab]);

  function exportCsv() {
    if (!stats) return;
    const esc = (v: string | number | null | undefined) =>
      `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines: string[] = [];
    lines.push(['BÁO CÁO INLINK ANALYTICS', `Kỳ: ${range}`, `Phân khúc: ${segment}`].map(esc).join(','));
    lines.push('');
    lines.push(['Chỉ số', 'Kỳ này', 'Kỳ trước'].map(esc).join(','));
    lines.push(['Người dùng', stats.visitors, stats.previous.visitors].map(esc).join(','));
    lines.push(['Phiên', stats.sessions, stats.previous.sessions].map(esc).join(','));
    lines.push(['Lượt xem', stats.pageviews, stats.previous.pageviews].map(esc).join(','));
    lines.push(['Tỷ lệ tương tác (%)', stats.engagementRate, stats.previous.engagementRate].map(esc).join(','));
    lines.push(['Tỷ lệ thoát (%)', stats.bounceRate, stats.previous.bounceRate].map(esc).join(','));
    lines.push(['Thời gian TB (giây)', Math.round(stats.avgSessionMs / 1000), Math.round(stats.previous.avgSessionMs / 1000)].map(esc).join(','));
    lines.push('');
    lines.push(['Đường dẫn', 'Tiêu đề', 'Lượt xem', 'Người dùng', 'Thời gian TB (giây)', 'Tỷ lệ thoát (%)'].map(esc).join(','));
    for (const p of stats.topPages) {
      lines.push(
        [
          p.path,
          p.title ?? '',
          p.pageviews,
          p.visitors,
          Math.round(p.avgDurationMs / 1000),
          p.bounceRate ?? '',
        ]
          .map(esc)
          .join(','),
      );
    }
    const csv = `\uFEFF${lines.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inlink-analytics-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AdminShell fullWidth>
      <div className="admin-dash space-y-6">
        {/* Header + Range Picker */}
        <div className="admin-dash-rise flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#E8872A]">
              Tổng quan · First-Party Analytics
            </p>
            <h1 className="cms-page-title mt-1.5">Analytics</h1>
            <div className="brand-accent-bar mt-2" />
            <p className="cms-page-subtitle mt-2 max-w-2xl">
              Theo dõi lưu lượng truy cập thời gian thực, phân khúc SEO / NTD, kênh thu hút và hành trình từng phiên.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
              {RANGES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={clsx(
                    'rounded-lg px-3 py-1.5 text-xs font-semibold transition sm:text-sm',
                    range === item.id
                      ? 'bg-[#072348] text-white'
                      : 'text-slate-500 hover:text-[#072348]',
                  )}
                  onClick={() => setRange(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            {range === 'custom' ? (
              <div className="flex items-center gap-1.5 rounded-xl bg-white px-2.5 py-1 shadow-sm ring-1 ring-slate-200">
                <Calendar className="h-4 w-4 text-slate-400" />
                <input
                  type="date"
                  value={customFrom}
                  max={customTo}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="bg-transparent text-xs font-medium text-[#072348] outline-none"
                />
                <span className="text-xs text-slate-400">→</span>
                <input
                  type="date"
                  value={customTo}
                  min={customFrom}
                  max={todayIso()}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="bg-transparent text-xs font-medium text-[#072348] outline-none"
                />
              </div>
            ) : null}
          </div>
        </div>

        {/* Traffic Segment Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 py-2.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
              <Layers className="h-3.5 w-3.5 text-[#E8872A]" /> Phân khúc:
            </span>
            {SEGMENTS.map((s) => (
              <button
                key={s.id}
                type="button"
                title={s.hint}
                onClick={() => {
                  setSegment(s.id);
                  setPage(1);
                }}
                className={clsx(
                  'rounded-full px-3 py-1 text-xs font-semibold transition',
                  segment === s.id
                    ? 'bg-[#072348] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-[#FFF8F1] hover:text-[#072348]',
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {stats ? (
              <span className="text-[11px] text-slate-400">
                Kỳ đang xem: {new Date(stats.from).toLocaleDateString('vi-VN')} –{' '}
                {new Date(new Date(stats.to).getTime() - 1000).toLocaleDateString('vi-VN')}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => setIpModalOpen(true)}
              className={clsx(
                'inline-flex h-8 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition',
                excludeEnabled && excludeIps.length > 0
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50',
              )}
              title="Loại trừ IP văn phòng / Admin để số liệu khách hàng sạch 100%"
            >
              <ShieldBan className="h-3.5 w-3.5" />
              {excludeEnabled && excludeIps.length > 0
                ? `Đang lọc ${excludeIps.length} IP nội bộ`
                : 'Lọc IP nội bộ'}
            </button>
            <Button
              type="button"
              variant="outline"
              disabled={!stats}
              onClick={exportCsv}
              className="!h-8 shrink-0 !rounded-xl !px-3 !text-xs hover:!border-[#FFD0A3] hover:!bg-[#FFF8F1]"
            >
              <Download className="h-3.5 w-3.5" /> Xuất CSV
            </Button>
          </div>
        </div>

        {denied ? (
          <p className="rounded-[1.15rem] border border-dashed border-[#FFD0A3] bg-[#FFF8F1] px-3 py-10 text-center text-sm text-slate-500">
            Chỉ SuperAdmin xem được Analytics.
          </p>
        ) : overview.isError ? (
          <p className="rounded-[1.15rem] border border-rose-200 bg-rose-50 px-3 py-10 text-center text-sm text-rose-700">
            Không tải được số liệu. Thử tải lại trang.
          </p>
        ) : overview.isLoading && !stats ? (
          <div className="space-y-4">
            <div className="admin-dash-skel h-40" />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="admin-dash-skel h-28" />
              ))}
            </div>
          </div>
        ) : (
          <>
            {/* Realtime Hero + 4 Primary KPIs */}
            <div className="grid gap-4 xl:grid-cols-12">
              <section className="admin-dash-hero admin-dash-rise p-6 xl:col-span-5">
                <span className="admin-dash-glow -right-8 -top-10 h-32 w-32 bg-[#E8872A]/40" />
                <div className="relative flex items-start justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/65">
                      <Activity className="h-3.5 w-3.5 text-emerald-400" />
                      Thời gian thực (Realtime)
                    </p>
                    <p className="mt-2.5 flex items-center gap-3 text-5xl font-bold tracking-tight">
                      <span className="inline-block h-3 w-3 rounded-full bg-emerald-400 shadow-[0_0_0_6px_rgba(52,211,153,0.22)]" />
                      {realtime.data?.activeVisitors ?? 0}
                    </p>
                    <p className="mt-1.5 text-xs text-white/70">
                      Đang online 5 phút qua ·{' '}
                      <span className="font-semibold text-white">
                        {realtime.data?.active30m ?? 0} người
                      </span>{' '}
                      trong 30 phút
                    </p>
                  </div>

                  {/* Thiết bị online 30 phút qua */}
                  <div className="flex flex-col items-end gap-1">
                    {(realtime.data?.devices ?? []).map((d) => (
                      <span
                        key={d.device}
                        className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-white/90"
                      >
                        {d.device === 'mobile' ? (
                          <Smartphone className="h-3 w-3 text-[#E8872A]" />
                        ) : d.device === 'tablet' ? (
                          <Tablet className="h-3 w-3 text-[#E8872A]" />
                        ) : (
                          <Monitor className="h-3 w-3 text-[#E8872A]" />
                        )}
                        {DEVICE_LABEL[d.device] ?? d.device}{' '}
                        {liveDeviceTotal ? Math.round((d.visitors / liveDeviceTotal) * 100) : 0}%
                      </span>
                    ))}
                  </div>
                </div>

                {/* Biểu đồ 30 cột theo từng phút (chuẩn GA4 Realtime) */}
                <div className="relative mt-4">
                  <div className="flex items-center justify-between text-[10px] text-white/55">
                    <span>Lượt xem theo từng phút (30 phút gần nhất)</span>
                    <span>Hiện tại</span>
                  </div>
                  <div className="mt-1.5 flex h-11 items-end gap-[3px]">
                    {liveMinutes.map((m) => (
                      <div
                        key={m.minutesAgo}
                        title={
                          m.minutesAgo === 0
                            ? `Phút hiện tại: ${m.hits} lượt xem (${m.visitors} người)`
                            : `${m.minutesAgo} phút trước: ${m.hits} lượt xem (${m.visitors} người)`
                        }
                        className={clsx(
                          'flex-1 rounded-t-sm transition-all',
                          m.hits > 0 ? 'bg-[#E8872A]' : 'bg-white/15',
                        )}
                        style={{
                          height: `${m.hits > 0 ? Math.max(16, Math.round((m.hits / maxLiveHits) * 100)) : 8}%`,
                        }}
                      />
                    ))}
                  </div>
                </div>

                {/* Top trang đang xem */}
                <div className="relative mt-4 border-t border-white/10 pt-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/55">
                    Top trang đang xem ({realtime.data?.pagesWindowMin ?? 5} phút qua)
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {(realtime.data?.pages ?? []).length === 0 ? (
                      <li className="text-xs text-white/50">Chưa có ai đang xem.</li>
                    ) : (
                      realtime.data?.pages.slice(0, 4).map((row) => (
                        <li
                          key={row.path}
                          className="flex items-center justify-between gap-3 text-xs"
                        >
                          <span className="truncate text-white/90">{row.path}</span>
                          <span className="shrink-0 font-semibold text-[#E8872A]">
                            {row.visitors}
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </section>

              <div className="grid gap-3 sm:grid-cols-2 xl:col-span-7">
                <MetricCard
                  label="Người dùng"
                  value={(stats?.visitors ?? 0).toLocaleString('vi-VN')}
                  hint="Khách duy nhất trong kỳ · Bấm để xem biểu đồ"
                  active={chartMetric === 'visitors'}
                  onClick={() => setChartMetric('visitors')}
                >
                  <Delta current={stats?.visitors ?? 0} previous={previous?.visitors ?? 0} />
                </MetricCard>
                <MetricCard
                  label="Phiên truy cập"
                  value={(stats?.sessions ?? 0).toLocaleString('vi-VN')}
                  hint="Nghỉ 30 phút tính là phiên mới · Bấm xem biểu đồ"
                  active={chartMetric === 'sessions'}
                  onClick={() => setChartMetric('sessions')}
                >
                  <Delta current={stats?.sessions ?? 0} previous={previous?.sessions ?? 0} />
                </MetricCard>
                <MetricCard
                  label="Lượt xem trang"
                  value={(stats?.pageviews ?? 0).toLocaleString('vi-VN')}
                  hint="Tổng lượt xem hợp lệ · Bấm xem biểu đồ"
                  active={chartMetric === 'pageviews'}
                  onClick={() => setChartMetric('pageviews')}
                >
                  <Delta current={stats?.pageviews ?? 0} previous={previous?.pageviews ?? 0} />
                </MetricCard>
                <MetricCard
                  label="Tỷ lệ tương tác"
                  value={`${stats?.engagementRate ?? 0}%`}
                  hint="Phiên xem ≥ 2 trang hoặc ở lại ≥ 10 giây"
                >
                  <Delta
                    current={stats?.engagementRate ?? 0}
                    previous={previous?.engagementRate ?? 0}
                  />
                </MetricCard>
              </div>
            </div>

            {/* 4 Secondary KPIs */}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Thời gian trung bình"
                value={formatDuration(stats?.avgSessionMs ?? 0)}
                hint="Mỗi phiên · Bấm xem biểu đồ"
                active={chartMetric === 'avgDurationMs'}
                onClick={() => setChartMetric('avgDurationMs')}
              >
                <Delta
                  current={stats?.avgSessionMs ?? 0}
                  previous={previous?.avgSessionMs ?? 0}
                />
              </MetricCard>
              <MetricCard
                label="Trang mỗi phiên"
                value={String(stats?.pagesPerSession ?? 0)}
                hint="Độ sâu khám phá website"
              >
                <Delta
                  current={stats?.pagesPerSession ?? 0}
                  previous={previous?.pagesPerSession ?? 0}
                />
              </MetricCard>
              <MetricCard
                label="Tỷ lệ thoát (Bounce)"
                value={`${stats?.bounceRate ?? 0}%`}
                hint="Phiên chỉ xem 1 trang rồi rời"
              >
                <Delta
                  current={stats?.bounceRate ?? 0}
                  previous={previous?.bounceRate ?? 0}
                  invert
                />
              </MetricCard>
              <Card className="admin-dash-card !p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                  Người mới / Quay lại
                </p>
                <p className="mt-2 text-[1.65rem] font-bold leading-none tracking-tight text-[#072348]">
                  {(stats?.newVisitors ?? 0).toLocaleString('vi-VN')}
                  <span className="text-lg font-semibold text-slate-300">
                    {' '}
                    / {(stats?.returningVisitors ?? 0).toLocaleString('vi-VN')}
                  </span>
                </p>
                <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full bg-[#072348]"
                    style={{
                      width: audience
                        ? `${Math.round(((stats?.newVisitors ?? 0) / audience) * 100)}%`
                        : '0%',
                    }}
                  />
                  <div
                    className="h-full bg-[#E8872A]"
                    style={{
                      width: audience
                        ? `${Math.round(((stats?.returningVisitors ?? 0) / audience) * 100)}%`
                        : '0%',
                    }}
                  />
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  <span className="font-semibold text-[#072348]">
                    Mới ({audience ? Math.round(((stats?.newVisitors ?? 0) / audience) * 100) : 0}%)
                  </span>
                  {' · '}
                  <span className="font-semibold text-[#E8872A]">
                    Quay lại (
                    {audience ? Math.round(((stats?.returningVisitors ?? 0) / audience) * 100) : 0}
                    %)
                  </span>
                </p>
              </Card>
            </div>

            {/* Interactive GA4 Trend Chart */}
            <Card className="admin-dash-card !p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-[#072348]">
                    <TrendingUp className="h-4 w-4 text-[#E8872A]" />
                    Xu hướng lưu lượng
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Di chuột lên biểu đồ để xem chi tiết từng mốc thời gian và so sánh kỳ trước
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex flex-wrap rounded-xl bg-slate-100 p-0.5">
                    {CHART_METRICS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setChartMetric(m.id)}
                        className={clsx(
                          'rounded-lg px-3 py-1 text-xs font-semibold transition',
                          chartMetric === m.id
                            ? 'bg-white text-[#072348] shadow-sm'
                            : 'text-slate-500 hover:text-[#072348]',
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
                    <input
                      type="checkbox"
                      checked={showCompare}
                      onChange={(e) => setShowCompare(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-[#072348]"
                    />
                    So sánh kỳ trước
                  </label>
                </div>
              </div>

              <div className="mt-4">
                <Ga4TrendChart series={series} metric={chartMetric} showCompare={showCompare} />
              </div>
            </Card>

            {/* 3-Column Deep Breakdown: Channels, Content Groups, Tech (Device/Browser/OS) */}
            <div className="grid gap-4 lg:grid-cols-3">
              <Panel
                title="Kênh thu hút (Acquisition)"
                subtitle="Phân loại nguồn truy cập chuẩn GA4"
                action={<Globe className="h-4 w-4 text-slate-400" />}
              >
                <ShareList
                  empty="Chưa có dữ liệu kênh."
                  showPercent
                  rows={(stats?.channels ?? []).map((row) => ({
                    label: row.channel,
                    value: row.sessions,
                    detail: `${row.visitors} UV`,
                    colorClass: CHANNEL_COLOR[row.channel] || 'bg-[#E8872A]',
                  }))}
                />
                {(stats?.topReferrers ?? []).length > 0 ? (
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      Top nguồn chi tiết
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {stats?.topReferrers.slice(0, 6).map((r) => (
                        <span
                          key={r.source}
                          className="rounded-lg bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 ring-1 ring-slate-200/80"
                        >
                          {r.source}{' '}
                          <span className="font-bold text-[#072348]">{r.sessions}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
              </Panel>

              <Panel
                title="Nhóm nội dung (Content Groups)"
                subtitle="Lượt xem gom theo khu vực chức năng"
              >
                <ShareList
                  empty="Chưa có dữ liệu nhóm trang."
                  barClass="bg-[#072348]"
                  showPercent
                  rows={(stats?.contentGroups ?? []).map((row) => ({
                    label: row.group,
                    value: row.pageviews,
                    detail: `${row.visitors} người`,
                  }))}
                />
              </Panel>

              <Panel
                title="Thiết bị & Công nghệ"
                subtitle="Phân bổ theo phiên truy cập"
                action={
                  <div className="flex rounded-lg bg-slate-100 p-0.5 text-[11px]">
                    {(
                      [
                        { id: 'device', label: 'Thiết bị' },
                        { id: 'browser', label: 'Trình duyệt' },
                        { id: 'os', label: 'HĐH' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTechTab(t.id)}
                        className={clsx(
                          'rounded-md px-2 py-0.5 font-semibold transition',
                          techTab === t.id
                            ? 'bg-white text-[#072348] shadow-sm'
                            : 'text-slate-500 hover:text-[#072348]',
                        )}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                }
              >
                {techTab === 'device' ? (
                  <ShareList
                    empty="Chưa có dữ liệu thiết bị."
                    showPercent
                    rows={(stats?.devices ?? []).map((row) => ({
                      label: DEVICE_LABEL[row.device] ?? row.device,
                      value: row.sessions,
                    }))}
                  />
                ) : techTab === 'browser' ? (
                  <ShareList
                    empty="Chưa có dữ liệu trình duyệt."
                    showPercent
                    barClass="bg-[#0B6BCB]"
                    rows={(stats?.browsers ?? []).map((row) => ({
                      label: row.name,
                      value: row.sessions,
                    }))}
                  />
                ) : (
                  <ShareList
                    empty="Chưa có dữ liệu hệ điều hành."
                    showPercent
                    barClass="bg-emerald-600"
                    rows={(stats?.operatingSystems ?? []).map((row) => ({
                      label: row.name,
                      value: row.sessions,
                    }))}
                  />
                )}
              </Panel>
            </div>

            {/* Conversion Funnels (Connected to Real Recruitment & Billing DB) */}
            {stats?.funnels ? (
              <div className="grid gap-4 lg:grid-cols-2">
                <FunnelCard
                  title="Phễu chuyển đổi Ứng viên"
                  subtitle="Nối trực tiếp dữ liệu hành vi web với tài khoản & đơn ứng tuyển thực tế"
                  icon={<Users className="h-4 w-4 text-[#0B6BCB]" />}
                  steps={stats.funnels.candidate}
                  accentClass="bg-[#0B6BCB]"
                />
                <FunnelCard
                  title="Phễu chuyển đổi Nhà tuyển dụng"
                  subtitle="Từ xem trang Tuyển dụng / Bảng giá đến đăng tin & phát sinh đơn hàng"
                  icon={<Briefcase className="h-4 w-4 text-[#E8872A]" />}
                  steps={stats.funnels.recruiter}
                  accentClass="bg-[#E8872A]"
                />
              </div>
            ) : null}

            {/* 7x24 Peak Hours Heatmap */}
            <HeatmapCard cells={stats?.heatmap ?? []} />

            {/* UTM Campaigns & Internal Site Search */}
            <div className="grid gap-4 xl:grid-cols-12">
              <Card className="admin-dash-card overflow-x-auto !p-0 xl:col-span-7">
                <div className="px-5 pt-5">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-[#072348]">
                    <Megaphone className="h-4 w-4 text-[#E8872A]" />
                    Hiệu quả Chiến dịch UTM &amp; Nguồn thu hút
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Đo chất lượng từng nguồn / chiến dịch (UTM source · medium · campaign) theo tương tác &amp; thời gian ở lại
                  </p>
                </div>
                {(stats?.utmCampaigns ?? []).length === 0 ? (
                  <p className="m-5 rounded-[1.15rem] border border-dashed border-slate-200 bg-slate-50 px-3 py-8 text-center text-xs text-slate-400">
                    Chưa có dữ liệu chiến dịch trong kỳ này.
                  </p>
                ) : (
                  <table className="mt-3 w-full min-w-[540px] text-left text-xs">
                    <thead>
                      <tr className="border-y border-slate-100 bg-[#f8fafc] text-[10px] uppercase tracking-wide text-slate-400">
                        <th className="px-5 py-2.5 font-semibold">Nguồn / Chiến dịch</th>
                        <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Phiên</th>
                        <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Người dùng</th>
                        <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Tương tác</th>
                        <th className="whitespace-nowrap px-3 py-2.5 font-semibold">Thoát</th>
                        <th className="whitespace-nowrap px-5 py-2.5 text-right font-semibold">
                          Thời gian TB
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(stats?.utmCampaigns ?? []).slice(0, 8).map((c) => (
                        <tr key={c.source} className="admin-dash-row">
                          <td className="max-w-[220px] truncate px-5 py-2.5 font-semibold text-[#072348]">
                            {c.source}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-slate-700">
                            {c.sessions.toLocaleString('vi-VN')}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                            {c.visitors.toLocaleString('vi-VN')}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <span
                              className={clsx(
                                'rounded px-1.5 py-0.5 font-semibold',
                                c.engagementRate >= 60
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-slate-100 text-slate-600',
                              )}
                            >
                              {c.engagementRate}%
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-slate-500">
                            {c.bounceRate}%
                          </td>
                          <td className="whitespace-nowrap px-5 py-2.5 text-right text-slate-600">
                            {c.avgDurationMs > 0 ? formatDuration(c.avgDurationMs) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>

              <div className="xl:col-span-5">
                <Panel
                  title="Từ khoá tìm kiếm nội bộ (Site Search)"
                  subtitle="Từ khoá ứng viên gõ trên thanh tìm việc (/search, /viec-lam)"
                  action={<Search className="h-4 w-4 text-[#E8872A]" />}
                >
                  {(stats?.internalSearches ?? []).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-7 text-center text-xs text-slate-500">
                      <p className="font-semibold text-[#072348]">
                        Chưa ghi nhận lượt tìm kiếm từ khoá trong kỳ này
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Khi người dùng gõ từ khoá tìm việc tại /search hoặc /viec-lam?q=..., hệ thống sẽ tự động thống kê tại đây.
                      </p>
                    </div>
                  ) : (
                    <ShareList
                      empty="Chưa có từ khoá."
                      barClass="bg-[#0B6BCB]"
                      rows={(stats?.internalSearches ?? []).map((s) => ({
                        label: s.keyword,
                        value: s.searches,
                        detail: `${s.visitors} người`,
                      }))}
                    />
                  )}
                </Panel>
              </div>
            </div>

            {/* Page Health & Core Web Vitals */}
            {(() => {
              const lcp = vitalBadge('LCP', stats?.webVitals?.lcpMs);
              const inp = vitalBadge('INP', stats?.webVitals?.inpMs);
              const cls = vitalBadge('CLS', stats?.webVitals?.cls);
              const riskyPages = (stats?.topPages ?? [])
                .filter(
                  (p) =>
                    p.pageviews >= 2 &&
                    ((p.bounceRate !== null && p.bounceRate >= 70) ||
                      (p.avgDurationMs > 0 && p.avgDurationMs < 10_000)),
                )
                .slice(0, 6);
              return (
                <div className="grid gap-4 lg:grid-cols-2">
                  <Card className="admin-dash-card !p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="flex items-center gap-1.5 text-sm font-semibold text-[#072348]">
                          <Gauge className="h-4 w-4 text-emerald-600" />
                          Tốc độ tải trang thực tế (Core Web Vitals · p75)
                        </p>
                        <p className="mt-0.5 text-xs text-slate-400">
                          Đo trực tiếp trên trình duyệt người dùng thật ({stats?.webVitals?.samples ?? 0} mẫu trong kỳ)
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-3 gap-3">
                      {[
                        { name: 'LCP', hint: 'Hiển thị nội dung chính', data: lcp },
                        { name: 'INP', hint: 'Độ trễ tương tác', data: inp },
                        { name: 'CLS', hint: 'Ổn định bố cục', data: cls },
                      ].map((v) => (
                        <div
                          key={v.name}
                          className="rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                        >
                          <p className="text-[11px] font-bold text-slate-500">{v.name}</p>
                          <p className="mt-1 text-xl font-bold text-[#072348]">{v.data.display}</p>
                          <span
                            className={clsx(
                              'mt-1.5 inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold',
                              v.data.tone,
                            )}
                          >
                            {v.data.status}
                          </span>
                          <p className="mt-1 text-[10px] text-slate-400">{v.hint}</p>
                        </div>
                      ))}
                    </div>
                  </Card>

                  <Card className="admin-dash-card !p-5">
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-[#072348]">
                      <AlertTriangle className="h-4 w-4 text-amber-500" />
                      Cảnh báo trang rớt khách cao (Thoát ≥ 70% hoặc đọc &lt; 10s)
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Bấm vào trang để soi sâu nguyên nhân rớt khách &amp; tối ưu CTA / SEO
                    </p>
                    {riskyPages.length === 0 ? (
                      <p className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/60 px-3.5 py-5 text-center text-xs font-medium text-emerald-700">
                        Tuyệt vời! Chưa phát hiện trang nào có tỷ lệ rớt khách bất thường trong kỳ này.
                      </p>
                    ) : (
                      <ul className="mt-3 divide-y divide-slate-100">
                        {riskyPages.map((p) => (
                          <li
                            key={p.path}
                            onClick={() => setDrillPath(p.path)}
                            className="flex cursor-pointer items-center justify-between gap-3 py-2 text-xs transition hover:bg-[#FFF8F1]/60"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[#072348]">{p.path}</p>
                              <p className="text-[11px] text-slate-400">
                                {p.pageviews} lượt xem · TB{' '}
                                {p.avgDurationMs > 0 ? formatDuration(p.avgDurationMs) : '—'}
                              </p>
                            </div>
                            <span className="shrink-0 rounded-md bg-rose-50 px-2 py-0.5 font-semibold text-rose-700">
                              {p.bounceRate !== null ? `Thoát ${p.bounceRate}%` : 'Đọc ngắn'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                </div>
              );
            })()}

            {/* Landing & Exit Pages */}
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Trang vào (Landing Pages)" subtitle="Trang đầu tiên người dùng truy cập">
                <ShareList
                  empty="Chưa có phiên."
                  rows={(stats?.landings ?? []).map((row) => ({
                    label: row.path,
                    value: row.sessions,
                  }))}
                />
              </Panel>
              <Panel title="Trang thoát (Exit Pages)" subtitle="Trang cuối cùng trước khi rời khỏi web">
                <ShareList
                  empty="Chưa có phiên."
                  barClass="bg-slate-600"
                  rows={(stats?.exits ?? []).map((row) => ({
                    label: row.path,
                    value: row.sessions,
                  }))}
                />
              </Panel>
            </div>

            {/* Top Viewed Pages */}
            <Card className="admin-dash-card overflow-x-auto !p-0">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
                <div>
                  <p className="text-sm font-semibold text-[#072348]">
                    Top trang &amp; nội dung hiệu quả nhất
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Tiêu đề, lượt xem, người dùng duy nhất, thời gian đọc TB và tỷ lệ thoát theo trang vào
                  </p>
                </div>
                <div className="flex flex-wrap rounded-xl bg-slate-100 p-0.5 text-xs">
                  {(
                    [
                      { id: 'all', label: 'Tất cả' },
                      { id: 'jobs', label: 'Tin việc làm' },
                      { id: 'blog', label: 'Blog & SEO' },
                      { id: 'company', label: 'Công ty' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPageTab(tab.id)}
                      className={clsx(
                        'rounded-lg px-3 py-1 font-semibold transition',
                        pageTab === tab.id
                          ? 'bg-white text-[#072348] shadow-sm'
                          : 'text-slate-500 hover:text-[#072348]',
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
              {filteredTopPages.length === 0 ? (
                <p className="m-5 rounded-[1.15rem] border border-dashed border-[#FFD0A3] bg-[#FFF8F1] px-3 py-8 text-center text-sm text-slate-500">
                  Chưa có lượt xem thuộc nhóm này trong kỳ đang chọn.
                </p>
              ) : (
                <table className="mt-3 w-full min-w-[760px] text-left text-sm">
                  <thead>
                    <tr className="border-y border-slate-100 bg-[#f8fafc] text-[11px] uppercase tracking-wide text-slate-400">
                      <th className="px-5 py-3 font-semibold">Trang / Tiêu đề</th>
                      <th className="whitespace-nowrap px-4 py-3 font-semibold">Lượt xem</th>
                      <th className="whitespace-nowrap px-4 py-3 font-semibold">Người dùng</th>
                      <th className="whitespace-nowrap px-4 py-3 font-semibold">Thời gian TB</th>
                      <th className="whitespace-nowrap px-4 py-3 font-semibold">Tốc độ (LCP)</th>
                      <th className="whitespace-nowrap px-5 py-3 text-right font-semibold">
                        Tỷ lệ thoát
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTopPages.slice(0, 15).map((row) => {
                      const lcp = formatLcp(row.lcpMs);
                      return (
                      <tr
                        key={row.path}
                        onClick={() => setDrillPath(row.path)}
                        className="admin-dash-row cursor-pointer transition hover:bg-[#FFF8F1]/60"
                        title="Bấm để xem phân tích chi tiết riêng cho trang này"
                      >
                        <td className="px-5 py-3">
                          {row.title ? (
                            <>
                              <p className="max-w-xl truncate font-semibold text-[#072348] hover:text-[#E8872A]">
                                {row.title}
                              </p>
                              <p className="max-w-xl truncate font-mono text-[11px] text-slate-400">
                                {row.path}
                              </p>
                            </>
                          ) : (
                            <p className="max-w-xl truncate font-medium text-[#072348] hover:text-[#E8872A]">
                              {row.path}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-700">
                          {row.pageviews.toLocaleString('vi-VN')}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                          {row.visitors.toLocaleString('vi-VN')}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                          {row.avgDurationMs > 0 ? formatDuration(row.avgDurationMs) : '—'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          {lcp ? (
                            <span className={clsx('rounded-md px-2 py-0.5 text-xs font-semibold', lcp.tone)}>
                              {lcp.label}
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          {row.bounceRate !== null ? (
                            <span
                              className={clsx(
                                'rounded-md px-2 py-0.5 text-xs font-semibold',
                                row.bounceRate <= 40
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : row.bounceRate >= 70
                                    ? 'bg-rose-50 text-rose-700'
                                    : 'bg-slate-100 text-slate-600',
                              )}
                            >
                              {row.bounceRate}%
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </Card>

            {/* Sessions List */}
            <div>
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="text-sm font-semibold text-[#072348]">
                    Phiên truy cập trong kỳ ({sessions.data?.total ?? 0} phiên)
                  </p>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Đồng bộ theo khoảng thời gian &amp; phân khúc đang chọn · Mở một phiên để xem IP và hành trình
                  </p>
                </div>
                <form
                  className="flex flex-wrap items-center gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    setPage(1);
                    setOpenId(null);
                    setQ(qInput.trim());
                  }}
                >
                  <div className="w-52">
                    <Input
                      placeholder="Đường dẫn, nguồn, IP…"
                      value={qInput}
                      onChange={(event) => setQInput(event.target.value)}
                    />
                  </div>
                  <div className="w-36">
                    <Select
                      value={sessionDevice}
                      onChange={(e) => {
                        setSessionDevice(e.target.value);
                        setPage(1);
                        setOpenId(null);
                      }}
                    >
                      <option value="">Mọi thiết bị</option>
                      <option value="desktop">Máy tính</option>
                      <option value="mobile">Điện thoại</option>
                      <option value="tablet">Máy tính bảng</option>
                    </Select>
                  </div>
                  <label className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600">
                    <input
                      type="checkbox"
                      checked={engagedOnly}
                      onChange={(e) => {
                        setEngagedOnly(e.target.checked);
                        setPage(1);
                        setOpenId(null);
                      }}
                      className="h-3.5 w-3.5 rounded border-slate-300 accent-[#072348]"
                    />
                    Chỉ phiên tương tác
                  </label>
                  <Button type="submit" className="h-10 shrink-0 !rounded-xl !bg-[#072348] px-4 hover:!bg-[#0c3a72]">
                    Lọc
                  </Button>
                </form>
              </div>

              <Card className="admin-dash-card mt-3 overflow-x-auto !p-0">
                {sessions.isLoading ? (
                  <div className="space-y-2 p-4">
                    <div className="admin-dash-skel h-10 rounded-xl" />
                    <div className="admin-dash-skel h-10 rounded-xl" />
                  </div>
                ) : (sessions.data?.items.length ?? 0) === 0 ? (
                  <p className="m-4 rounded-[1.15rem] border border-dashed border-[#FFD0A3] bg-[#FFF8F1] px-3 py-10 text-center text-sm text-slate-500">
                    Chưa có phiên truy cập.
                  </p>
                ) : (
                  <table className="w-full min-w-[820px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 bg-[#f8fafc] text-[11px] uppercase tracking-wide text-slate-400">
                        <th className="px-4 py-3 font-semibold">Thời điểm</th>
                        <th className="px-4 py-3 font-semibold">Đường đi</th>
                        <th className="px-4 py-3 font-semibold">Nguồn</th>
                        <th className="px-4 py-3 font-semibold">Thiết bị</th>
                        <th className="px-4 py-3 font-semibold">Trang</th>
                        <th className="px-4 py-3 font-semibold">Thời gian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sessions.data?.items.map((row) => {
                        const open = openId === row.sessionId;
                        return (
                          <tr key={row.sessionId} className="admin-dash-row align-top">
                            <td className="px-4 py-3" colSpan={open ? 6 : undefined}>
                              {open ? (
                                <div>
                                  <button
                                    type="button"
                                    className="text-xs font-semibold text-[#E8872A]"
                                    onClick={() => setOpenId(null)}
                                  >
                                    Thu gọn
                                  </button>
                                  {detail.isLoading ? (
                                    <p className="mt-2 text-xs text-slate-400">
                                      Đang tải chi tiết…
                                    </p>
                                  ) : detail.data ? (
                                    <div className="mt-3 grid gap-3 lg:grid-cols-[260px_1fr]">
                                      <div className="rounded-xl bg-[#f8fafc] p-3 text-xs leading-relaxed text-slate-600">
                                        <p>
                                          <span className="text-slate-400">IP</span>{' '}
                                          <span className="font-semibold text-[#072348]">
                                            {detail.data.ip || 'Không rõ'}
                                          </span>
                                        </p>
                                        {detail.data.ips.length > 1 ? (
                                          <p className="mt-1 text-slate-500">
                                            {detail.data.ips.join(', ')}
                                          </p>
                                        ) : null}
                                        <p className="mt-2">
                                          <span className="text-slate-400">Nguồn</span>{' '}
                                          {detail.data.source}
                                        </p>
                                        <p className="mt-1 break-all">
                                          <span className="text-slate-400">Trình duyệt</span>{' '}
                                          {detail.data.userAgent || '—'}
                                        </p>
                                      </div>
                                      <ol className="space-y-1.5 text-xs">
                                        {detail.data.hits.map((hit, index) => (
                                          <li
                                            key={`${hit.createdAt}-${index}`}
                                            className="flex gap-3"
                                          >
                                            <span className="w-12 shrink-0 text-slate-400">
                                              {new Date(hit.createdAt).toLocaleTimeString('vi-VN', {
                                                hour: '2-digit',
                                                minute: '2-digit',
                                              })}
                                            </span>
                                            <span className="text-slate-700">{hit.path}</span>
                                            <span className="ml-auto shrink-0 text-slate-400">
                                              {hit.durationMs > 0
                                                ? formatDuration(hit.durationMs)
                                                : ''}
                                            </span>
                                          </li>
                                        ))}
                                      </ol>
                                    </div>
                                  ) : (
                                    <p className="mt-2 text-xs text-rose-600">
                                      Không tải được chi tiết phiên.
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="text-left text-xs text-slate-500"
                                  onClick={() => setOpenId(row.sessionId)}
                                >
                                  {formatWhen(row.lastSeenAt)}
                                </button>
                              )}
                            </td>
                            {open ? null : (
                              <>
                                <td className="px-4 py-3">
                                  <button
                                    type="button"
                                    className="text-left font-medium text-[#072348] hover:text-[#E8872A]"
                                    onClick={() => setOpenId(row.sessionId)}
                                  >
                                    {row.landing === row.path
                                      ? row.path
                                      : `${row.landing} → ${row.path}`}
                                  </button>
                                </td>
                                <td className="px-4 py-3 text-slate-600">{row.source}</td>
                                <td className="px-4 py-3 text-slate-600">
                                  {DEVICE_LABEL[row.device] ?? row.device}
                                </td>
                                <td className="px-4 py-3 text-slate-600">{row.pageviews}</td>
                                <td className="px-4 py-3 text-slate-600">
                                  {row.durationMs > 0 ? formatDuration(row.durationMs) : '—'}
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </Card>

              {totalPages > 1 ? (
                <div className="mt-3 flex items-center gap-2 text-sm">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => {
                      setOpenId(null);
                      setPage((current) => Math.max(1, current - 1));
                    }}
                  >
                    Trước
                  </Button>
                  <span className="text-slate-500">
                    {page}/{totalPages}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={page >= totalPages}
                    onClick={() => {
                      setOpenId(null);
                      setPage((current) => current + 1);
                    }}
                  >
                    Sau
                  </Button>
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>

      {/* Page Drill-down Drawer */}
      {drillPath ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
          onClick={() => setDrillPath(null)}
        >
          <div
            className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E8872A]">
                  Phân tích chi tiết trang (Drill-down)
                </p>
                <h2 className="mt-0.5 truncate text-base font-bold text-[#072348]">
                  {pageDetailQuery.data?.title || drillPath}
                </h2>
                <p className="truncate font-mono text-xs text-slate-400">{drillPath}</p>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setDrillPath(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 text-sm">
              {pageDetailQuery.isLoading ? (
                <div className="space-y-3">
                  <div className="admin-dash-skel h-20 rounded-xl" />
                  <div className="admin-dash-skel h-32 rounded-xl" />
                </div>
              ) : pageDetailQuery.data ? (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                      <p className="text-[10px] font-semibold uppercase text-slate-400">Lượt xem</p>
                      <p className="mt-1 text-lg font-bold text-[#072348]">
                        {pageDetailQuery.data.pageviews.toLocaleString('vi-VN')}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                      <p className="text-[10px] font-semibold uppercase text-slate-400">Người dùng</p>
                      <p className="mt-1 text-lg font-bold text-[#072348]">
                        {pageDetailQuery.data.visitors.toLocaleString('vi-VN')}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                      <p className="text-[10px] font-semibold uppercase text-slate-400">Thời gian TB</p>
                      <p className="mt-1 text-lg font-bold text-[#072348]">
                        {pageDetailQuery.data.avgDurationMs > 0
                          ? formatDuration(pageDetailQuery.data.avgDurationMs)
                          : '—'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                      <p className="text-[10px] font-semibold uppercase text-slate-400">Tỷ lệ thoát</p>
                      <p className="mt-1 text-lg font-bold text-[#072348]">
                        {pageDetailQuery.data.bounceRate !== null
                          ? `${pageDetailQuery.data.bounceRate}%`
                          : '—'}
                      </p>
                    </div>
                  </div>

                  {/* Mini trend bar chart for this page */}
                  <div className="rounded-2xl border border-slate-100 bg-white p-4">
                    <p className="text-xs font-semibold text-[#072348]">
                      Xu hướng lượt xem riêng trang này
                    </p>
                    {(() => {
                      const pts = pageDetailQuery.data.series;
                      const maxPv = Math.max(1, ...pts.map((p) => p.pageviews));
                      return (
                        <div className="mt-3 flex h-24 items-end gap-1">
                          {pts.map((p) => (
                            <div
                              key={p.label}
                              className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1"
                              title={`${p.label}: ${p.pageviews} lượt xem (${p.visitors} người)`}
                            >
                              <div
                                className="w-full rounded-t bg-[#E8872A]"
                                style={{
                                  height: `${p.pageviews > 0 ? Math.max(8, Math.round((p.pageviews / maxPv) * 72)) : 2}px`,
                                  opacity: p.pageviews > 0 ? 1 : 0.2,
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Sources bringing traffic to this page */}
                  <div className="rounded-2xl border border-slate-100 bg-white p-4">
                    <p className="text-xs font-semibold text-[#072348]">
                      Nguồn đưa khách vào trang này
                    </p>
                    <div className="mt-3">
                      <ShareList
                        empty="Chưa có dữ liệu nguồn."
                        showPercent
                        rows={pageDetailQuery.data.sources.map((s) => ({
                          label: s.source,
                          value: s.sessions,
                        }))}
                      />
                    </div>
                  </div>

                  {/* Next pages users navigated to */}
                  <div className="rounded-2xl border border-slate-100 bg-white p-4">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[#072348]">
                      <ArrowRight className="h-3.5 w-3.5 text-[#E8872A]" />
                      Khách đi tiếp sang trang nào? (Next Pages)
                    </p>
                    <div className="mt-3">
                      <ShareList
                        empty="Chưa có trang tiếp theo (khách dừng ở trang này hoặc thoát)."
                        barClass="bg-[#072348]"
                        rows={pageDetailQuery.data.nextPages.map((np) => ({
                          label: np.path,
                          value: np.sessions,
                        }))}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-sm text-rose-600">Không tải được chi tiết trang.</p>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-5 py-3">
              <a
                href={`${siteUrl()}${drillPath}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B468C] hover:underline"
              >
                Mở trang này trên website <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <Button type="button" variant="outline" onClick={() => setDrillPath(null)}>
                Đóng
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Internal IP Exclusion Modal */}
      {ipModalOpen ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
          onClick={() => setIpModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[#072348]">
                  Loại trừ IP nội bộ (Internal Traffic)
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Loại bỏ lượt truy cập từ IP văn phòng / Admin để số liệu khách hàng sạch 100%.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIpModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label className="mt-4 flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-[#072348]">
              <span>Bật bộ lọc loại trừ IP nội bộ</span>
              <input
                type="checkbox"
                checked={excludeEnabled}
                onChange={(e) => saveExcludeIps(excludeIps, e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-[#072348]"
              />
            </label>

            {myIpQuery.data?.ip ? (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#FFD0A3] bg-[#FFF8F1] px-3.5 py-2.5 text-xs">
                <div>
                  <p className="text-slate-500">IP hiện tại của bạn</p>
                  <p className="font-mono font-bold text-[#072348]">{myIpQuery.data.ip}</p>
                </div>
                {excludeIps.includes(myIpQuery.data.ip) ? (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                    Đã có trong danh sách
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => saveExcludeIps([...excludeIps, myIpQuery.data!.ip!], true)}
                    className="rounded-lg bg-[#072348] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0B468C]"
                  >
                    + Loại trừ IP này
                  </button>
                )}
              </div>
            ) : null}

            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = ipInput.trim();
                if (!cleaned) return;
                saveExcludeIps([...excludeIps, cleaned], true);
                setIpInput('');
              }}
            >
              <Input
                value={ipInput}
                onChange={(e) => setIpInput(e.target.value)}
                placeholder="Nhập thêm IP văn phòng (VD: 113.190.x.x)"
              />
              <Button type="submit" variant="outline" className="shrink-0 !rounded-xl">
                Thêm
              </Button>
            </form>

            <div className="mt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Danh sách IP đang loại trừ ({excludeIps.length})
              </p>
              {excludeIps.length === 0 ? (
                <p className="mt-1.5 text-xs text-slate-400">Chưa có IP nào.</p>
              ) : (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {excludeIps.map((ip) => (
                    <span
                      key={ip}
                      className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs font-medium text-slate-700"
                    >
                      {ip}
                      <button
                        type="button"
                        onClick={() =>
                          saveExcludeIps(
                            excludeIps.filter((x) => x !== ip),
                            excludeEnabled,
                          )
                        }
                        className="text-slate-400 hover:text-rose-600"
                        aria-label={`Xoá ${ip}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end">
              <Button type="button" onClick={() => setIpModalOpen(false)} className="!rounded-xl !bg-[#072348]">
                Xong
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}
