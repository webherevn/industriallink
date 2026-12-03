import { apiRequest } from './api';

export type AnalyticsRange = 'today' | 'yesterday' | '7d' | '30d' | '90d' | 'custom';
export type AnalyticsSegment = 'all' | 'public' | 'portal';

export interface AnalyticsPeriod {
  visitors: number;
  sessions: number;
  pageviews: number;
  bounceRate: number;
  engagementRate: number;
  avgSessionMs: number;
  pagesPerSession: number;
  newVisitors: number;
  returningVisitors: number;
}

export interface AnalyticsSeriesPoint {
  label: string;
  visitors: number;
  pageviews: number;
  sessions: number;
  avgDurationMs: number;
  prevVisitors: number;
  prevPageviews: number;
  prevSessions: number;
  prevAvgDurationMs: number;
}

export interface AnalyticsTopPage {
  path: string;
  title: string | null;
  pageviews: number;
  visitors: number;
  avgDurationMs: number;
  bounceRate: number | null;
}

export interface AnalyticsHeatmapCell {
  dow: number;
  hour: number;
  hits: number;
  visitors: number;
}

export interface AnalyticsFunnelStep {
  step: string;
  count: number;
}

export interface AnalyticsOverview extends AnalyticsPeriod {
  range: AnalyticsRange;
  segment: AnalyticsSegment;
  from: string;
  to: string;
  previous: AnalyticsPeriod;
  series: AnalyticsSeriesPoint[];
  topPages: AnalyticsTopPage[];
  landings: Array<{ path: string; sessions: number }>;
  exits: Array<{ path: string; sessions: number }>;
  topReferrers: Array<{ source: string; sessions: number }>;
  devices: Array<{ device: string; sessions: number }>;
  contentGroups: Array<{ group: string; pageviews: number; visitors: number }>;
  channels: Array<{ channel: string; sessions: number; visitors: number }>;
  browsers: Array<{ name: string; sessions: number }>;
  operatingSystems: Array<{ name: string; sessions: number }>;
  heatmap: AnalyticsHeatmapCell[];
  funnels: {
    candidate: AnalyticsFunnelStep[];
    recruiter: AnalyticsFunnelStep[];
  };
}

export interface AnalyticsRealtime {
  activeVisitors: number;
  active30m: number;
  activeWindowSec: number;
  pagesWindowMin: number;
  pages: Array<{ path: string; visitors: number }>;
  perMinute: Array<{ minutesAgo: number; hits: number; visitors: number }>;
  devices: Array<{ device: string; visitors: number }>;
  updatedAt: string;
}

export interface AnalyticsSessionItem {
  sessionId: string;
  startedAt: string;
  lastSeenAt: string;
  pageviews: number;
  durationMs: number;
  path: string;
  landing: string;
  device: string;
  source: string;
}

export interface AnalyticsSessionPage {
  page: number;
  limit: number;
  total: number;
  items: AnalyticsSessionItem[];
}

export interface AnalyticsSessionDetail {
  sessionId: string;
  visitorId: string;
  ip: string | null;
  ips: string[];
  userAgent: string | null;
  device: string;
  source: string;
  referrer: string | null;
  startedAt: string;
  lastSeenAt: string;
  hits: Array<{ path: string; title: string | null; createdAt: string; durationMs: number }>;
}

export function fetchAnalyticsOverview(params: {
  range: AnalyticsRange;
  segment: AnalyticsSegment;
  from?: string;
  to?: string;
}): Promise<AnalyticsOverview> {
  const qs = new URLSearchParams({ range: params.range, segment: params.segment });
  if (params.range === 'custom' && params.from && params.to) {
    qs.set('from', params.from);
    qs.set('to', params.to);
  }
  return apiRequest<AnalyticsOverview>(`/admin/analytics/overview?${qs}`);
}

export function fetchAnalyticsRealtime(): Promise<AnalyticsRealtime> {
  return apiRequest<AnalyticsRealtime>('/admin/analytics/realtime');
}

export function fetchAnalyticsSessions(
  page: number,
  q: string,
  segment: AnalyticsSegment = 'all',
  device = '',
  engagedOnly = false,
): Promise<AnalyticsSessionPage> {
  const qs = new URLSearchParams({ page: String(page), segment });
  if (q) qs.set('q', q);
  if (device) qs.set('device', device);
  if (engagedOnly) qs.set('engaged', '1');
  return apiRequest<AnalyticsSessionPage>(`/admin/analytics/sessions?${qs}`);
}

export function fetchAnalyticsSession(sessionId: string): Promise<AnalyticsSessionDetail> {
  return apiRequest<AnalyticsSessionDetail>(
    `/admin/analytics/sessions/${encodeURIComponent(sessionId)}`,
  );
}
