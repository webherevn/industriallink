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
  lcpMs?: number | null;
}

export interface AnalyticsUtmCampaign {
  source: string;
  sessions: number;
  visitors: number;
  engagementRate: number;
  bounceRate: number;
  avgDurationMs: number;
}

export interface AnalyticsInternalSearch {
  keyword: string;
  searches: number;
  visitors: number;
}

export interface AnalyticsWebVitals {
  lcpMs: number | null;
  inpMs: number | null;
  cls: number | null;
  samples: number;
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
  utmCampaigns?: AnalyticsUtmCampaign[];
  internalSearches?: AnalyticsInternalSearch[];
  webVitals?: AnalyticsWebVitals;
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

export interface AnalyticsPageDetail {
  path: string;
  title: string | null;
  pageviews: number;
  visitors: number;
  avgDurationMs: number;
  bounceRate: number | null;
  series: Array<{
    label: string;
    visitors: number;
    pageviews: number;
    sessions: number;
    avgDurationMs: number;
  }>;
  sources: Array<{ source: string; sessions: number }>;
  nextPages: Array<{ path: string; sessions: number }>;
  devices: Array<{ device: string; sessions: number }>;
}

export function fetchAnalyticsMyIp(): Promise<{ ip: string | null }> {
  return apiRequest<{ ip: string | null }>('/admin/analytics/my-ip');
}

export function fetchAnalyticsOverview(params: {
  range: AnalyticsRange;
  segment: AnalyticsSegment;
  from?: string;
  to?: string;
  excludeIps?: string[];
}): Promise<AnalyticsOverview> {
  const qs = new URLSearchParams({ range: params.range, segment: params.segment });
  if (params.range === 'custom' && params.from && params.to) {
    qs.set('from', params.from);
    qs.set('to', params.to);
  }
  if (params.excludeIps && params.excludeIps.length > 0) {
    qs.set('excludeIps', params.excludeIps.join(','));
  }
  return apiRequest<AnalyticsOverview>(`/admin/analytics/overview?${qs}`);
}

export function fetchAnalyticsPageDetail(params: {
  path: string;
  range: AnalyticsRange;
  segment: AnalyticsSegment;
  from?: string;
  to?: string;
  excludeIps?: string[];
}): Promise<AnalyticsPageDetail> {
  const qs = new URLSearchParams({
    path: params.path,
    range: params.range,
    segment: params.segment,
  });
  if (params.range === 'custom' && params.from && params.to) {
    qs.set('from', params.from);
    qs.set('to', params.to);
  }
  if (params.excludeIps && params.excludeIps.length > 0) {
    qs.set('excludeIps', params.excludeIps.join(','));
  }
  return apiRequest<AnalyticsPageDetail>(`/admin/analytics/page-detail?${qs}`);
}

export function fetchAnalyticsRealtime(): Promise<AnalyticsRealtime> {
  return apiRequest<AnalyticsRealtime>('/admin/analytics/realtime');
}

export function fetchAnalyticsSessions(params: {
  page: number;
  q: string;
  segment: AnalyticsSegment;
  device?: string;
  engagedOnly?: boolean;
  range?: AnalyticsRange;
  from?: string;
  to?: string;
  excludeIps?: string[];
}): Promise<AnalyticsSessionPage> {
  const qs = new URLSearchParams({ page: String(params.page), segment: params.segment });
  if (params.q) qs.set('q', params.q);
  if (params.device) qs.set('device', params.device);
  if (params.engagedOnly) qs.set('engaged', '1');
  if (params.range) qs.set('range', params.range);
  if (params.range === 'custom' && params.from && params.to) {
    qs.set('from', params.from);
    qs.set('to', params.to);
  }
  if (params.excludeIps && params.excludeIps.length > 0) {
    qs.set('excludeIps', params.excludeIps.join(','));
  }
  return apiRequest<AnalyticsSessionPage>(`/admin/analytics/sessions?${qs}`);
}

export function fetchAnalyticsSession(sessionId: string): Promise<AnalyticsSessionDetail> {
  return apiRequest<AnalyticsSessionDetail>(
    `/admin/analytics/sessions/${encodeURIComponent(sessionId)}`,
  );
}
