import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../../shared/infrastructure/prisma/prisma.service';
import type { CollectHitDto } from './dto/collect-hit.dto';
import type { CollectWebVitalDto } from './dto/collect-web-vital.dto';

const DIRECT = 'Trực tiếp';
const SELF_HOSTS = new Set(['inlink.vn', 'www.inlink.vn', 'localhost', '127.0.0.1']);
const BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|preview|wget|curl\//i;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export type AnalyticsRange = 'today' | 'yesterday' | '7d' | '30d' | '90d' | 'custom';
export type AnalyticsSegment = 'all' | 'public' | 'portal';

type SeriesRow = {
  label: string;
  visitors: number;
  pageviews: number;
  sessions: number;
  avg_duration_ms: number;
};
type PageRow = {
  path: string;
  title: string | null;
  pageviews: number;
  visitors: number;
  avg_duration_ms: number;
  bounce_rate: number | null;
};
type HeatmapRow = {
  dow: number;
  hour: number;
  hits: number;
  visitors: number;
};
type UtmCampaignRow = {
  source: string;
  sessions: number;
  visitors: number;
  engagement_rate: number | null;
  bounce_rate: number | null;
  avg_duration_ms: number;
};
type InternalSearchRow = {
  keyword: string;
  searches: number;
  visitors: number;
};
type PageLcpRow = {
  path: string;
  lcp_p75: number;
};
type SiteVitalRow = {
  name: string;
  p75: number;
  samples: number;
};
type PathCountRow = { path: string; sessions: number };
type SourceRow = { source: string; sessions: number };
type DeviceRow = { device: string; sessions: number };
type ContentGroupRow = { group_name: string; pageviews: number; visitors: number };
type ChannelRow = { channel: string; sessions: number; visitors: number };
type UaRow = { user_agent: string | null; sessions: number };
type MinuteRow = { minute_offset: number; hits: number; visitors: number };
type PeriodRow = {
  visitors: number;
  sessions: number;
  pageviews: number;
  bounce: number | null;
  engagement: number | null;
  avg_session_ms: number | null;
  pages_per_session: number | null;
  new_visitors: number;
};
type SessionRow = {
  session_id: string;
  started_at: Date;
  last_seen_at: Date;
  pageviews: number;
  duration_ms: number;
  path: string;
  landing: string;
  device: string;
  source: string;
};
type HitRow = {
  path: string;
  title: string | null;
  created_at: Date;
  ip: string | null;
  user_agent: string | null;
  device: string;
  source: string;
  visitor_id: string;
  referrer: string | null;
  duration_ms: number;
};

function num(value: unknown): number {
  if (typeof value === 'bigint') return Number(value);
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function vnWall(now = new Date()): { y: number; m: number; d: number; h: number } {
  const shifted = new Date(now.getTime() + VN_OFFSET_MS);
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth(),
    d: shifted.getUTCDate(),
    h: shifted.getUTCHours(),
  };
}

function vnMidnightUtc(dayOffset = 0, now = new Date()): Date {
  const wall = vnWall(now);
  const utcMidnight = Date.UTC(wall.y, wall.m, wall.d + dayOffset);
  return new Date(utcMidnight - VN_OFFSET_MS);
}

function parseVnDate(isoDate: string | undefined): Date | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate.trim())) return null;
  const [y, m, d] = isoDate.trim().split('-').map(Number);
  if (!y || !m || !d) return null;
  const utcMidnight = Date.UTC(y, m - 1, d);
  if (Number.isNaN(utcMidnight)) return null;
  return new Date(utcMidnight - VN_OFFSET_MS);
}

export function analyticsRange(
  preset: string | undefined,
  fromRaw?: string,
  toRaw?: string,
  now = new Date(),
): {
  key: AnalyticsRange;
  from: Date;
  to: Date;
} {
  const todayStart = vnMidnightUtc(0, now);
  const tomorrow = vnMidnightUtc(1, now);

  if (preset === 'custom') {
    const start = parseVnDate(fromRaw);
    const endDay = parseVnDate(toRaw);
    if (start && endDay && endDay.getTime() >= start.getTime()) {
      const maxSpanMs = 180 * 24 * 60 * 60 * 1000;
      const clampedStart =
        endDay.getTime() - start.getTime() > maxSpanMs
          ? new Date(endDay.getTime() - maxSpanMs)
          : start;
      return {
        key: 'custom',
        from: clampedStart,
        to: new Date(endDay.getTime() + 24 * 60 * 60 * 1000),
      };
    }
  }

  if (preset === 'today') return { key: 'today', from: todayStart, to: tomorrow };
  if (preset === 'yesterday') {
    return { key: 'yesterday', from: vnMidnightUtc(-1, now), to: todayStart };
  }
  if (preset === '30d') return { key: '30d', from: vnMidnightUtc(-29, now), to: tomorrow };
  if (preset === '90d') return { key: '90d', from: vnMidnightUtc(-89, now), to: tomorrow };
  return { key: '7d', from: vnMidnightUtc(-6, now), to: tomorrow };
}

function normalizeSegment(raw: string | undefined): AnalyticsSegment {
  if (raw === 'public' || raw === 'portal') return raw;
  return 'all';
}

function parseExcludeIps(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  return [...new Set(
    raw
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3 && s.length <= 64 && /^[0-9a-fA-F:.]+$/.test(s)),
  )].slice(0, 20);
}

function ipExcludeCondition(excludeIps: string[]): Prisma.Sql {
  if (excludeIps.length === 0) return Prisma.sql`TRUE`;
  return Prisma.sql`(ip IS NULL OR ip NOT IN (${Prisma.join(excludeIps)}))`;
}

function segmentCondition(segment: AnalyticsSegment): Prisma.Sql {
  if (segment === 'all') return Prisma.sql`TRUE`;
  const isPortal = Prisma.sql`(
    path LIKE '/recruiter%'
    OR path LIKE '/crm%'
    OR path LIKE '/company%'
    OR path LIKE '/jobs/manage%'
    OR path LIKE '/jobs/new%'
    OR path LIKE '/dashboard%'
    OR path LIKE '/profile%'
    OR path LIKE '/ctv%'
    OR path LIKE '/messages%'
    OR path LIKE '/tin-nhan%'
    OR path LIKE '/notifications%'
    OR path LIKE '/saved-jobs%'
    OR path LIKE '/progress%'
    OR path LIKE '/recommended%'
    OR path LIKE '/cv/%'
  )`;
  return segment === 'portal' ? isPortal : Prisma.sql`NOT ${isPortal}`;
}

function detectBrowser(ua: string | null): string {
  if (!ua) return 'Khác';
  if (/Zalo/i.test(ua)) return 'Zalo In-App';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook In-App';
  if (/coc_coc_browser/i.test(ua)) return 'Cốc Cốc';
  if (/Edg\//i.test(ua)) return 'Microsoft Edge';
  if (/OPR\/|Opera/i.test(ua)) return 'Opera';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  if (/Chrome\/|CriOS\//i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua)) return 'Safari';
  return 'Khác';
}

function detectOs(ua: string | null): string {
  if (!ua) return 'Khác';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Android/i.test(ua)) return 'Android';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Khác';
}

function normalizePath(raw: string): { path: string; search: string } | null {
  const text = raw.trim();
  if (!text.startsWith('/') || text.startsWith('//') || text.includes('://') || text.includes('\\')) {
    return null;
  }
  const hashless = text.split('#')[0] ?? '';
  const [pathname, search = ''] = hashless.split('?');
  const path = (pathname ?? '').slice(0, 500);
  if (!path.startsWith('/') || path.includes('..')) return null;
  return { path, search: search.slice(0, 300) };
}

function isTrackedPath(path: string): boolean {
  return !path.startsWith('/admin') && !path.startsWith('/api') && !path.startsWith('/_next');
}

function deviceOf(ua: string): 'mobile' | 'tablet' | 'desktop' {
  if (/iPad|Tablet|PlayBook/i.test(ua)) return 'tablet';
  if (/Mobile|Android|iPhone|iPod/i.test(ua)) return 'mobile';
  return 'desktop';
}

function sourceOf(referrer: string | undefined, search: string): string {
  const params = new URLSearchParams(search);
  const utmSource = params.get('utm_source')?.trim();
  const utmMedium = params.get('utm_medium')?.trim();
  const utmCampaign = params.get('utm_campaign')?.trim();
  if (utmSource || utmCampaign) {
    const parts = [utmSource || 'utm', utmMedium, utmCampaign].filter(Boolean);
    return parts.join(' / ').slice(0, 200);
  }
  if (!referrer?.trim()) return DIRECT;
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, '').toLowerCase();
    if (!host || SELF_HOSTS.has(host) || host.endsWith('.inlink.vn')) return DIRECT;
    return host.slice(0, 200);
  } catch {
    return DIRECT;
  }
}

function extractSearchKeyword(path: string, search: string): string | null {
  if (
    !search ||
    !(path === '/search' || path.startsWith('/viec-lam') || path === '/jobs')
  ) {
    return null;
  }
  const params = new URLSearchParams(search);
  const kw = (params.get('q') || params.get('keyword') || params.get('k') || '').trim();
  if (kw.length < 2) return null;
  return kw.replace(/[\[\]]/g, '').slice(0, 100);
}

function clientIp(req: Request): string | null {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0];
  const ip = (raw || req.ip || '').replace(/^::ffff:/, '').trim();
  if (!ip) return null;
  return ip.slice(0, 64);
}

function likePattern(q: string): string {
  return `%${q.replace(/[%_\\]/g, '\\$&')}%`;
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async collect(dto: CollectHitDto, req: Request): Promise<{ ok: true }> {
    const purpose = String(req.headers['sec-purpose'] || req.headers.purpose || '');
    if (/prefetch/i.test(purpose)) return { ok: true };

    const ua = String(req.headers['user-agent'] || '').slice(0, 400);
    if (!ua || BOT_UA.test(ua)) return { ok: true };

    const parsed = normalizePath(dto.path);
    if (!parsed || !isTrackedPath(parsed.path)) return { ok: true };

    const durationMs = Math.max(0, Math.min(30 * 60 * 1000, Math.round(dto.durationMs ?? 0)));
    if (durationMs > 0) {
      const sinceStay = new Date(Date.now() - 45 * 60 * 1000);
      await this.prisma.$executeRaw`
        UPDATE shared.analytics_hit
        SET duration_ms = ${durationMs}
        WHERE id = (
          SELECT id FROM shared.analytics_hit
          WHERE session_id = ${dto.sessionId}
            AND path = ${parsed.path}
            AND created_at >= ${sinceStay}
          ORDER BY created_at DESC
          LIMIT 1
        )
        AND duration_ms < ${durationMs}
      `;
      return { ok: true };
    }

    const since = new Date(Date.now() - 15_000);
    const duplicate = await this.prisma.analyticsHit.findFirst({
      where: { sessionId: dto.sessionId, path: parsed.path, createdAt: { gte: since } },
      select: { id: true },
    });
    if (duplicate) return { ok: true };

    const searchKw = extractSearchKeyword(parsed.path, parsed.search);
    const rawTitle = dto.title?.trim() || '';
    const storedTitle = searchKw
      ? `[search:${searchKw}] ${rawTitle}`.trim().slice(0, 300)
      : rawTitle.slice(0, 300) || null;

    await this.prisma.analyticsHit.create({
      data: {
        visitorId: dto.visitorId,
        sessionId: dto.sessionId,
        path: parsed.path,
        title: storedTitle,
        referrer: dto.referrer?.trim().slice(0, 500) || null,
        source: sourceOf(dto.referrer, parsed.search),
        ip: clientIp(req),
        userAgent: ua || null,
        device: deviceOf(ua),
      },
    });
    return { ok: true };
  }

  async collectVital(dto: CollectWebVitalDto, req: Request): Promise<{ ok: true }> {
    const ua = String(req.headers['user-agent'] || '').slice(0, 400);
    if (!ua || BOT_UA.test(ua)) return { ok: true };
    const parsed = normalizePath(dto.path);
    if (!parsed || !isTrackedPath(parsed.path)) return { ok: true };
    const value = dto.name === 'CLS' ? Math.min(10, dto.value) : Math.round(Math.min(60_000, dto.value));
    await this.prisma.webVitalSample.createMany({
      data: [{ metricId: `${dto.name}:${dto.id}`.slice(0, 100), path: parsed.path, name: dto.name, value, device: deviceOf(ua) }],
      skipDuplicates: true,
    });
    return { ok: true };
  }

  async overview(
    preset: string | undefined,
    segmentRaw?: string,
    fromRaw?: string,
    toRaw?: string,
    excludeIpsRaw?: string,
  ) {
    const range = analyticsRange(preset, fromRaw, toRaw);
    const segment = normalizeSegment(segmentRaw);
    const excludeIps = parseExcludeIps(excludeIpsRaw);
    const segWhere = Prisma.sql`(${segmentCondition(segment)} AND ${ipExcludeCondition(excludeIps)})`;
    const span = range.to.getTime() - range.from.getTime();
    const hourMode = range.key === 'today' || range.key === 'yesterday' || span <= 24 * 60 * 60 * 1000;
    const bucket = hourMode
      ? Prisma.sql`to_char(date_trunc('hour', (created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'HH24:00')`
      : Prisma.sql`to_char(date_trunc('day', (created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'DD/MM')`;

    const previous = { from: new Date(range.from.getTime() - span), to: range.from };

    const [
      current,
      prior,
      series,
      priorSeries,
      topPages,
      landings,
      exits,
      topReferrers,
      devices,
      contentGroups,
      channels,
      uaRows,
      heatmapRows,
      funnels,
      utmCampaignRows,
      internalSearchRows,
      pageLcpRows,
      siteVitalRows,
    ] = await Promise.all([
      this.periodStats(range.from, range.to, segWhere),
      this.periodStats(previous.from, previous.to, segWhere),
      this.seriesQuery(range.from, range.to, bucket, segWhere),
      this.seriesQuery(previous.from, previous.to, bucket, segWhere),
      this.prisma.$queryRaw<PageRow[]>`
        WITH range_hits AS (
          SELECT path, title, visitor_id, session_id, duration_ms, created_at
          FROM shared.analytics_hit
          WHERE created_at >= ${range.from} AND created_at < ${range.to} AND ${segWhere}
        ),
        session_sizes AS (
          SELECT
            session_id,
            (ARRAY_AGG(path ORDER BY created_at ASC))[1] AS landing,
            COUNT(*)::int AS pv
          FROM range_hits
          GROUP BY session_id
        ),
        landing_bounce AS (
          SELECT
            landing AS path,
            (COUNT(*) FILTER (WHERE pv = 1))::float / NULLIF(COUNT(*), 0) AS bounce_rate
          FROM session_sizes
          GROUP BY landing
        )
        SELECT
          h.path,
          (ARRAY_AGG(h.title ORDER BY h.created_at DESC) FILTER (WHERE h.title IS NOT NULL AND h.title <> ''))[1] AS title,
          COUNT(*)::int AS pageviews,
          COUNT(DISTINCT h.visitor_id)::int AS visitors,
          COALESCE(ROUND(AVG(NULLIF(h.duration_ms, 0)))::int, 0) AS avg_duration_ms,
          lb.bounce_rate
        FROM range_hits h
        LEFT JOIN landing_bounce lb ON lb.path = h.path
        GROUP BY h.path, lb.bounce_rate
        ORDER BY pageviews DESC
        LIMIT 30
      `,
      this.edgePages(range.from, range.to, 'ASC', segWhere),
      this.edgePages(range.from, range.to, 'DESC', segWhere),
      this.prisma.$queryRaw<SourceRow[]>`
        SELECT source, COUNT(DISTINCT session_id)::int AS sessions
        FROM shared.analytics_hit
        WHERE created_at >= ${range.from} AND created_at < ${range.to} AND ${segWhere}
        GROUP BY source
        ORDER BY sessions DESC
        LIMIT 8
      `,
      this.prisma.$queryRaw<DeviceRow[]>`
        SELECT device, COUNT(DISTINCT session_id)::int AS sessions
        FROM shared.analytics_hit
        WHERE created_at >= ${range.from} AND created_at < ${range.to} AND ${segWhere}
        GROUP BY device
        ORDER BY sessions DESC
      `,
      this.prisma.$queryRaw<ContentGroupRow[]>`
        SELECT
          CASE
            WHEN path = '/' THEN 'Trang chủ'
            WHEN path LIKE '/viec-lam%' OR path = '/search' OR (path LIKE '/jobs/%' AND path NOT LIKE '/jobs/manage%' AND path NOT LIKE '/jobs/new%') THEN 'Tin việc làm'
            WHEN path LIKE '/cong-ty%' THEN 'Trang công ty'
            WHEN path LIKE '/blog%' OR path LIKE '/danh-muc%' OR path LIKE '/tac-gia%' OR path LIKE '/trang/%' THEN 'Blog & SEO'
            WHEN path LIKE '%pricing%' OR path LIKE '/bang-gia%' THEN 'Bảng giá'
            WHEN path IN ('/login', '/register') THEN 'Đăng nhập / Đăng ký'
            WHEN path LIKE '/recruiter%' OR path LIKE '/company%' OR path LIKE '/jobs/manage%' OR path LIKE '/jobs/new%' OR path LIKE '/dashboard%' OR path LIKE '/profile%' OR path LIKE '/cv/%' THEN 'Cổng NTD & Ứng viên'
            WHEN path LIKE '/crm%' OR path LIKE '/ctv%' THEN 'CRM & CTV'
            ELSE 'Khác'
          END AS group_name,
          COUNT(*)::int AS pageviews,
          COUNT(DISTINCT visitor_id)::int AS visitors
        FROM shared.analytics_hit
        WHERE created_at >= ${range.from} AND created_at < ${range.to} AND ${segWhere}
        GROUP BY 1
        ORDER BY pageviews DESC
      `,
      this.prisma.$queryRaw<ChannelRow[]>`
        SELECT
          CASE
            WHEN source = 'Trực tiếp' THEN 'Direct'
            WHEN source ILIKE '%google%' OR source ILIKE '%bing%' OR source ILIKE '%coccoc%' OR source ILIKE '%yahoo%' OR source ILIKE '%duckduckgo%' THEN 'Organic Search'
            WHEN source ILIKE '%zalo%' OR source ILIKE '%facebook%' OR source ILIKE '%fb.%' OR source ILIKE '%threads%' OR source ILIKE '%linkedin%' OR source ILIKE '%tiktok%' OR source ILIKE '%youtube%' OR source ILIKE '%instagram%' OR source ILIKE '%t.co%' THEN 'Social & Zalo'
            ELSE 'Referral / UTM'
          END AS channel,
          COUNT(DISTINCT session_id)::int AS sessions,
          COUNT(DISTINCT visitor_id)::int AS visitors
        FROM shared.analytics_hit
        WHERE created_at >= ${range.from} AND created_at < ${range.to} AND ${segWhere}
        GROUP BY 1
        ORDER BY sessions DESC
      `,
      this.prisma.$queryRaw<UaRow[]>`
        SELECT user_agent, COUNT(DISTINCT session_id)::int AS sessions
        FROM shared.analytics_hit
        WHERE created_at >= ${range.from} AND created_at < ${range.to} AND ${segWhere}
        GROUP BY user_agent
        LIMIT 500
      `,
      this.prisma.$queryRaw<HeatmapRow[]>`
        SELECT
          EXTRACT(DOW FROM (created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS dow,
          EXTRACT(HOUR FROM (created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS hour,
          COUNT(*)::int AS hits,
          COUNT(DISTINCT visitor_id)::int AS visitors
        FROM shared.analytics_hit
        WHERE created_at >= ${range.from} AND created_at < ${range.to} AND ${segWhere}
        GROUP BY 1, 2
      `,
      this.conversionFunnels(range.from, range.to, segWhere, ipExcludeCondition(excludeIps)),
      this.prisma.$queryRaw<UtmCampaignRow[]>`
        WITH range_hits AS (
          SELECT session_id, visitor_id, source, duration_ms, created_at
          FROM shared.analytics_hit
          WHERE created_at >= ${range.from} AND created_at < ${range.to} AND ${segWhere}
        ),
        sess AS (
          SELECT
            session_id,
            (ARRAY_AGG(visitor_id ORDER BY created_at ASC))[1] AS visitor_id,
            (ARRAY_AGG(source ORDER BY created_at ASC))[1] AS source,
            COUNT(*)::int AS pv,
            GREATEST(
              COALESCE(SUM(duration_ms), 0),
              EXTRACT(EPOCH FROM (MAX(created_at) - MIN(created_at))) * 1000
            ) AS engaged_ms
          FROM range_hits
          GROUP BY session_id
        )
        SELECT
          source,
          COUNT(*)::int AS sessions,
          COUNT(DISTINCT visitor_id)::int AS visitors,
          (COUNT(*) FILTER (WHERE pv >= 2 OR engaged_ms >= 10000))::float / NULLIF(COUNT(*), 0) AS engagement_rate,
          (COUNT(*) FILTER (WHERE pv = 1))::float / NULLIF(COUNT(*), 0) AS bounce_rate,
          COALESCE(ROUND(AVG(engaged_ms)::numeric)::int, 0) AS avg_duration_ms
        FROM sess
        GROUP BY source
        ORDER BY sessions DESC
        LIMIT 12
      `,
      this.prisma.$queryRaw<InternalSearchRow[]>`
        WITH matched AS (
          SELECT
            LOWER(SUBSTRING(title FROM '^\\[search:([^\\]]+)\\]')) AS keyword,
            visitor_id
          FROM shared.analytics_hit
          WHERE created_at >= ${range.from} AND created_at < ${range.to} AND ${segWhere}
            AND title LIKE '[search:%'
        )
        SELECT
          keyword,
          COUNT(*)::int AS searches,
          COUNT(DISTINCT visitor_id)::int AS visitors
        FROM matched
        WHERE keyword IS NOT NULL AND keyword <> ''
        GROUP BY keyword
        ORDER BY searches DESC
        LIMIT 15
      `,
      this.prisma.$queryRaw<PageLcpRow[]>`
        SELECT
          path,
          ROUND((PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY value))::numeric)::int AS lcp_p75
        FROM shared.web_vital_sample
        WHERE created_at >= ${range.from} AND created_at < ${range.to}
          AND name = 'LCP'
        GROUP BY path
      `,
      this.prisma.$queryRaw<SiteVitalRow[]>`
        SELECT
          name,
          PERCENTILE_CONT(0.75) WITHIN GROUP (ORDER BY value)::float AS p75,
          COUNT(*)::int AS samples
        FROM shared.web_vital_sample
        WHERE created_at >= ${range.from} AND created_at < ${range.to}
          AND name IN ('LCP', 'INP', 'CLS')
        GROUP BY name
      `,
    ]);

    const browserCounts = new Map<string, number>();
    const osCounts = new Map<string, number>();
    for (const row of uaRows) {
      const count = num(row.sessions);
      const b = detectBrowser(row.user_agent);
      const os = detectOs(row.user_agent);
      browserCounts.set(b, (browserCounts.get(b) ?? 0) + count);
      osCounts.set(os, (osCounts.get(os) ?? 0) + count);
    }
    const browsers = [...browserCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, sessions]) => ({ name, sessions }));
    const operatingSystems = [...osCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, sessions]) => ({ name, sessions }));

    const currentFilled = this.fillSeries(range, series, hourMode);
    const prevFilled = this.fillSeries({ ...previous, key: range.key }, priorSeries, hourMode, true);
    const mergedSeries = currentFilled.map((pt, idx) => ({
      ...pt,
      prevVisitors: prevFilled[idx]?.visitors ?? 0,
      prevPageviews: prevFilled[idx]?.pageviews ?? 0,
      prevSessions: prevFilled[idx]?.sessions ?? 0,
      prevAvgDurationMs: prevFilled[idx]?.avgDurationMs ?? 0,
    }));

    const lcpByPath = new Map<string, number>(
      pageLcpRows.map((r) => [r.path, num(r.lcp_p75)]),
    );
    const vitalByName = new Map<string, { p75: number; samples: number }>(
      siteVitalRows.map((r) => [r.name, { p75: num(r.p75), samples: num(r.samples) }]),
    );
    const cleanTitle = (t: string | null) =>
      t ? t.replace(/^\[search:[^\]]+\]\s*/i, '').trim() || null : null;

    return {
      range: range.key,
      segment,
      from: range.from.toISOString(),
      to: range.to.toISOString(),
      ...current,
      previous: prior,
      series: mergedSeries,
      topPages: topPages.map((row) => ({
        path: row.path,
        title: cleanTitle(row.title),
        pageviews: num(row.pageviews),
        visitors: num(row.visitors),
        avgDurationMs: num(row.avg_duration_ms),
        bounceRate:
          row.bounce_rate !== null && row.bounce_rate !== undefined
            ? Math.round(num(row.bounce_rate) * 1000) / 10
            : null,
        lcpMs: lcpByPath.get(row.path) ?? null,
      })),
      landings: landings.map((row) => ({ path: row.path, sessions: num(row.sessions) })),
      exits: exits.map((row) => ({ path: row.path, sessions: num(row.sessions) })),
      topReferrers: topReferrers.map((row) => ({
        source: row.source,
        sessions: num(row.sessions),
      })),
      devices: devices.map((row) => ({
        device: row.device,
        sessions: num(row.sessions),
      })),
      contentGroups: contentGroups.map((row) => ({
        group: row.group_name,
        pageviews: num(row.pageviews),
        visitors: num(row.visitors),
      })),
      channels: channels.map((row) => ({
        channel: row.channel,
        sessions: num(row.sessions),
        visitors: num(row.visitors),
      })),
      browsers,
      operatingSystems,
      heatmap: heatmapRows.map((row) => ({
        dow: num(row.dow),
        hour: num(row.hour),
        hits: num(row.hits),
        visitors: num(row.visitors),
      })),
      funnels,
      utmCampaigns: utmCampaignRows.map((row) => ({
        source: row.source,
        sessions: num(row.sessions),
        visitors: num(row.visitors),
        engagementRate: Math.round(num(row.engagement_rate) * 1000) / 10,
        bounceRate: Math.round(num(row.bounce_rate) * 1000) / 10,
        avgDurationMs: num(row.avg_duration_ms),
      })),
      internalSearches: internalSearchRows
        .filter((row) => Boolean(row.keyword))
        .map((row) => ({
          keyword: row.keyword,
          searches: num(row.searches),
          visitors: num(row.visitors),
        })),
      webVitals: {
        lcpMs: vitalByName.has('LCP') ? Math.round(vitalByName.get('LCP')!.p75) : null,
        inpMs: vitalByName.has('INP') ? Math.round(vitalByName.get('INP')!.p75) : null,
        cls: vitalByName.has('CLS') ? Math.round(vitalByName.get('CLS')!.p75 * 1000) / 1000 : null,
        samples:
          (vitalByName.get('LCP')?.samples ?? 0) +
          (vitalByName.get('INP')?.samples ?? 0) +
          (vitalByName.get('CLS')?.samples ?? 0),
      },
    };
  }

  private async conversionFunnels(
    from: Date,
    to: Date,
    segWhere: Prisma.Sql,
    ipWhere: Prisma.Sql,
  ) {
    const [
      allVisitorsRows,
      jobViewerRows,
      recruiterInterestRows,
      candidateSignups,
      applications,
      recruiterSignups,
      jobsCreated,
      paidOrders,
    ] = await Promise.all([
      this.prisma.$queryRaw<Array<{ cnt: number }>>`
        SELECT COUNT(DISTINCT visitor_id)::int AS cnt
        FROM shared.analytics_hit
        WHERE created_at >= ${from} AND created_at < ${to} AND ${segWhere}
      `,
      this.prisma.$queryRaw<Array<{ cnt: number }>>`
        SELECT COUNT(DISTINCT visitor_id)::int AS cnt
        FROM shared.analytics_hit
        WHERE created_at >= ${from} AND created_at < ${to} AND ${segWhere}
          AND (path LIKE '/viec-lam%' OR path = '/search' OR (path LIKE '/jobs/%' AND path NOT LIKE '/jobs/manage%' AND path NOT LIKE '/jobs/new%'))
      `,
      this.prisma.$queryRaw<Array<{ cnt: number }>>`
        SELECT COUNT(DISTINCT visitor_id)::int AS cnt
        FROM shared.analytics_hit
        WHERE created_at >= ${from} AND created_at < ${to} AND ${ipWhere}
          AND (path LIKE '/recruiter%' OR path LIKE '%pricing%' OR path LIKE '/bang-gia%' OR path = '/register')
      `,
      this.prisma.user.count({
        where: { isDeleted: false, role: 'candidate', createdAt: { gte: from, lt: to } },
      }),
      this.prisma.application.count({
        where: { createdAt: { gte: from, lt: to } },
      }),
      this.prisma.user.count({
        where: {
          isDeleted: false,
          role: { in: ['recruiter', 'company_admin', 'hiring_manager'] },
          createdAt: { gte: from, lt: to },
        },
      }),
      this.prisma.job.count({
        where: { isDeleted: false, createdAt: { gte: from, lt: to } },
      }),
      this.prisma.billingOrder.count({
        where: { status: 'paid', createdAt: { gte: from, lt: to } },
      }),
    ]);

    return {
      candidate: [
        { step: 'Vào website', count: num(allVisitorsRows[0]?.cnt) },
        { step: 'Xem tin việc làm', count: num(jobViewerRows[0]?.cnt) },
        { step: 'Đăng ký Ứng viên', count: candidateSignups },
        { step: 'Nộp hồ sơ ứng tuyển', count: applications },
      ],
      recruiter: [
        { step: 'Xem Tuyển dụng / Bảng giá', count: num(recruiterInterestRows[0]?.cnt) },
        { step: 'Đăng ký NTD mới', count: recruiterSignups },
        { step: 'Tin tuyển dụng mới (mọi NTD)', count: jobsCreated },
        { step: 'Đơn hàng thanh toán', count: paidOrders },
      ],
    };
  }

  getClientIp(req: Request): { ip: string | null } {
    return { ip: clientIp(req) };
  }

  async pageDetail(params: {
    path: string;
    range?: string;
    segment?: string;
    from?: string;
    to?: string;
    excludeIps?: string;
  }) {
    const cleanPath = (params.path || '').trim().slice(0, 500);
    if (!cleanPath.startsWith('/')) {
      throw new NotFoundException('Đường dẫn không hợp lệ');
    }
    const range = analyticsRange(params.range, params.from, params.to);
    const segment = normalizeSegment(params.segment);
    const excludeIps = parseExcludeIps(params.excludeIps);
    const segWhere = Prisma.sql`(${segmentCondition(segment)} AND ${ipExcludeCondition(excludeIps)})`;
    const span = range.to.getTime() - range.from.getTime();
    const hourMode = range.key === 'today' || range.key === 'yesterday' || span <= 24 * 60 * 60 * 1000;
    const bucket = hourMode
      ? Prisma.sql`to_char(date_trunc('hour', (created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'HH24:00')`
      : Prisma.sql`to_char(date_trunc('day', (created_at AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'DD/MM')`;

    const [summaryRows, seriesRows, sourceRows, nextPageRows, deviceRows] = await Promise.all([
      this.prisma.$queryRaw<PageRow[]>`
        WITH range_hits AS (
          SELECT path, title, visitor_id, session_id, duration_ms, created_at
          FROM shared.analytics_hit
          WHERE created_at >= ${range.from} AND created_at < ${range.to} AND ${segWhere}
        ),
        session_sizes AS (
          SELECT
            session_id,
            (ARRAY_AGG(path ORDER BY created_at ASC))[1] AS landing,
            COUNT(*)::int AS pv
          FROM range_hits
          GROUP BY session_id
        ),
        landing_bounce AS (
          SELECT
            (COUNT(*) FILTER (WHERE pv = 1))::float / NULLIF(COUNT(*), 0) AS bounce_rate
          FROM session_sizes
          WHERE landing = ${cleanPath}
        )
        SELECT
          ${cleanPath} AS path,
          (ARRAY_AGG(title ORDER BY created_at DESC) FILTER (WHERE title IS NOT NULL AND title <> ''))[1] AS title,
          COUNT(*)::int AS pageviews,
          COUNT(DISTINCT visitor_id)::int AS visitors,
          COALESCE(ROUND(AVG(NULLIF(duration_ms, 0)))::int, 0) AS avg_duration_ms,
          (SELECT bounce_rate FROM landing_bounce) AS bounce_rate
        FROM range_hits
        WHERE path = ${cleanPath}
      `,
      this.prisma.$queryRaw<SeriesRow[]>`
        SELECT
          ${bucket} AS label,
          COUNT(DISTINCT visitor_id)::int AS visitors,
          COUNT(*)::int AS pageviews,
          COUNT(DISTINCT session_id)::int AS sessions,
          COALESCE(ROUND(AVG(NULLIF(duration_ms, 0)))::int, 0) AS avg_duration_ms
        FROM shared.analytics_hit
        WHERE created_at >= ${range.from} AND created_at < ${range.to}
          AND path = ${cleanPath} AND ${segWhere}
        GROUP BY 1
        ORDER BY 1
      `,
      this.prisma.$queryRaw<SourceRow[]>`
        SELECT source, COUNT(DISTINCT session_id)::int AS sessions
        FROM shared.analytics_hit
        WHERE created_at >= ${range.from} AND created_at < ${range.to}
          AND path = ${cleanPath} AND ${segWhere}
        GROUP BY source
        ORDER BY sessions DESC
        LIMIT 8
      `,
      this.prisma.$queryRaw<PathCountRow[]>`
        WITH ordered AS (
          SELECT
            path,
            LEAD(path) OVER (PARTITION BY session_id ORDER BY created_at ASC) AS next_path
          FROM shared.analytics_hit
          WHERE created_at >= ${range.from} AND created_at < ${range.to} AND ${segWhere}
        )
        SELECT next_path AS path, COUNT(*)::int AS sessions
        FROM ordered
        WHERE path = ${cleanPath} AND next_path IS NOT NULL AND next_path <> ${cleanPath}
        GROUP BY next_path
        ORDER BY sessions DESC
        LIMIT 8
      `,
      this.prisma.$queryRaw<DeviceRow[]>`
        SELECT device, COUNT(DISTINCT session_id)::int AS sessions
        FROM shared.analytics_hit
        WHERE created_at >= ${range.from} AND created_at < ${range.to}
          AND path = ${cleanPath} AND ${segWhere}
        GROUP BY device
        ORDER BY sessions DESC
      `,
    ]);

    const s = summaryRows[0];
    return {
      path: cleanPath,
      title: s?.title || null,
      pageviews: num(s?.pageviews),
      visitors: num(s?.visitors),
      avgDurationMs: num(s?.avg_duration_ms),
      bounceRate:
        s?.bounce_rate !== null && s?.bounce_rate !== undefined
          ? Math.round(num(s.bounce_rate) * 1000) / 10
          : null,
      series: this.fillSeries(range, seriesRows, hourMode),
      sources: sourceRows.map((r) => ({ source: r.source, sessions: num(r.sessions) })),
      nextPages: nextPageRows.map((r) => ({ path: r.path, sessions: num(r.sessions) })),
      devices: deviceRows.map((r) => ({ device: r.device, sessions: num(r.sessions) })),
    };
  }

  private seriesQuery(from: Date, to: Date, bucket: Prisma.Sql, segWhere: Prisma.Sql) {
    return this.prisma.$queryRaw<SeriesRow[]>`
      SELECT
        ${bucket} AS label,
        COUNT(DISTINCT visitor_id)::int AS visitors,
        COUNT(*)::int AS pageviews,
        COUNT(DISTINCT session_id)::int AS sessions,
        COALESCE(ROUND(AVG(NULLIF(duration_ms, 0)))::int, 0) AS avg_duration_ms
      FROM shared.analytics_hit
      WHERE created_at >= ${from} AND created_at < ${to} AND ${segWhere}
      GROUP BY 1
      ORDER BY 1
    `;
  }

  private async periodStats(from: Date, to: Date, segWhere: Prisma.Sql) {
    const rows = await this.prisma.$queryRaw<PeriodRow[]>`
      WITH range_hits AS (
        SELECT * FROM shared.analytics_hit
        WHERE created_at >= ${from} AND created_at < ${to} AND ${segWhere}
      ),
      sessions AS (
        SELECT
          session_id,
          COUNT(*)::int AS pageviews,
          GREATEST(
            COALESCE(SUM(duration_ms), 0),
            EXTRACT(EPOCH FROM (MAX(created_at) - MIN(created_at))) * 1000
          ) AS engaged_ms
        FROM range_hits
        GROUP BY session_id
      )
      SELECT
        (SELECT COUNT(DISTINCT visitor_id)::int FROM range_hits) AS visitors,
        (SELECT COUNT(*)::int FROM sessions) AS sessions,
        (SELECT COUNT(*)::int FROM range_hits) AS pageviews,
        (SELECT (COUNT(*) FILTER (WHERE pageviews = 1))::float / NULLIF(COUNT(*), 0) FROM sessions) AS bounce,
        (SELECT (COUNT(*) FILTER (WHERE pageviews >= 2 OR engaged_ms >= 10000))::float / NULLIF(COUNT(*), 0) FROM sessions) AS engagement,
        (SELECT AVG(engaged_ms) FROM sessions) AS avg_session_ms,
        (SELECT CASE WHEN COUNT(*) = 0 THEN 0 ELSE SUM(pageviews)::float / COUNT(*) END FROM sessions) AS pages_per_session,
        (
          SELECT COUNT(*)::int FROM (
            SELECT visitor_id
            FROM shared.analytics_hit
            WHERE visitor_id IN (SELECT DISTINCT visitor_id FROM range_hits)
            GROUP BY visitor_id
            HAVING MIN(created_at) >= ${from} AND MIN(created_at) < ${to}
          ) newcomers
        ) AS new_visitors
    `;
    const row = rows[0];
    const visitors = num(row?.visitors);
    const newVisitors = Math.min(visitors, num(row?.new_visitors));
    return {
      visitors,
      sessions: num(row?.sessions),
      pageviews: num(row?.pageviews),
      bounceRate: Math.round(num(row?.bounce) * 1000) / 10,
      engagementRate: Math.round(num(row?.engagement) * 1000) / 10,
      avgSessionMs: Math.round(num(row?.avg_session_ms)),
      pagesPerSession: Math.round(num(row?.pages_per_session) * 10) / 10,
      newVisitors,
      returningVisitors: Math.max(0, visitors - newVisitors),
    };
  }

  private edgePages(from: Date, to: Date, direction: 'ASC' | 'DESC', segWhere: Prisma.Sql) {
    const order = direction === 'ASC' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    return this.prisma.$queryRaw<PathCountRow[]>`
      SELECT path, COUNT(*)::int AS sessions
      FROM (
        SELECT DISTINCT ON (session_id) path
        FROM shared.analytics_hit
        WHERE created_at >= ${from} AND created_at < ${to} AND ${segWhere}
        ORDER BY session_id, created_at ${order}
      ) edges
      GROUP BY path
      ORDER BY sessions DESC
      LIMIT 6
    `;
  }

  async realtime() {
    const now = Date.now();
    const since5m = new Date(now - 5 * 60 * 1000);
    const since30m = new Date(now - 30 * 60 * 1000);
    const [active5m, active30m, pages5m, pages30m, minuteRows, devices30m] = await Promise.all([
      this.prisma.$queryRaw<Array<{ visitors: number }>>`
        SELECT COUNT(DISTINCT visitor_id)::int AS visitors
        FROM shared.analytics_hit
        WHERE created_at >= ${since5m}
      `,
      this.prisma.$queryRaw<Array<{ visitors: number }>>`
        SELECT COUNT(DISTINCT visitor_id)::int AS visitors
        FROM shared.analytics_hit
        WHERE created_at >= ${since30m}
      `,
      this.prisma.$queryRaw<Array<{ path: string; visitors: number }>>`
        SELECT path, COUNT(DISTINCT visitor_id)::int AS visitors
        FROM shared.analytics_hit
        WHERE created_at >= ${since5m}
        GROUP BY path
        ORDER BY visitors DESC
        LIMIT 8
      `,
      this.prisma.$queryRaw<Array<{ path: string; visitors: number }>>`
        SELECT path, COUNT(DISTINCT visitor_id)::int AS visitors
        FROM shared.analytics_hit
        WHERE created_at >= ${since30m}
        GROUP BY path
        ORDER BY visitors DESC
        LIMIT 8
      `,
      this.prisma.$queryRaw<MinuteRow[]>`
        SELECT
          FLOOR(EXTRACT(EPOCH FROM (NOW() - created_at)) / 60)::int AS minute_offset,
          COUNT(*)::int AS hits,
          COUNT(DISTINCT visitor_id)::int AS visitors
        FROM shared.analytics_hit
        WHERE created_at >= ${since30m}
        GROUP BY 1
      `,
      this.prisma.$queryRaw<DeviceRow[]>`
        SELECT device, COUNT(DISTINCT visitor_id)::int AS sessions
        FROM shared.analytics_hit
        WHERE created_at >= ${since30m}
        GROUP BY device
        ORDER BY sessions DESC
      `,
    ]);

    const minuteMap = new Map<number, { hits: number; visitors: number }>();
    for (const row of minuteRows) {
      minuteMap.set(num(row.minute_offset), { hits: num(row.hits), visitors: num(row.visitors) });
    }
    const perMinute = Array.from({ length: 30 }, (_, idx) => {
      const offset = 29 - idx;
      const found = minuteMap.get(offset);
      return {
        minutesAgo: offset,
        hits: found?.hits ?? 0,
        visitors: found?.visitors ?? 0,
      };
    });

    const use30mPages = pages5m.length === 0 && pages30m.length > 0;
    return {
      activeVisitors: num(active5m[0]?.visitors),
      active30m: num(active30m[0]?.visitors),
      activeWindowSec: 300,
      pagesWindowMin: use30mPages ? 30 : 5,
      pages: (use30mPages ? pages30m : pages5m).map((row) => ({
        path: row.path,
        visitors: num(row.visitors),
      })),
      perMinute,
      devices: devices30m.map((row) => ({
        device: row.device,
        visitors: num(row.sessions),
      })),
      updatedAt: new Date().toISOString(),
    };
  }

  async sessions(
    pageRaw?: string,
    qRaw?: string,
    segmentRaw?: string,
    deviceRaw?: string,
    engagedRaw?: string,
    rangeRaw?: string,
    fromRaw?: string,
    toRaw?: string,
    excludeIpsRaw?: string,
  ) {
    const page = Math.max(1, Number(pageRaw) || 1);
    const limit = 20;
    const q = (qRaw ?? '').trim().slice(0, 200);
    const segment = normalizeSegment(segmentRaw);
    const excludeIps = parseExcludeIps(excludeIpsRaw);
    const segWhere = Prisma.sql`(${segmentCondition(segment)} AND ${ipExcludeCondition(excludeIps)})`;
    const range = rangeRaw ? analyticsRange(rangeRaw, fromRaw, toRaw) : null;
    const dateFilter = range
      ? Prisma.sql`AND created_at >= ${range.from} AND created_at < ${range.to}`
      : Prisma.empty;
    const device =
      deviceRaw === 'desktop' || deviceRaw === 'mobile' || deviceRaw === 'tablet'
        ? deviceRaw
        : null;
    const engagedOnly = engagedRaw === '1' || engagedRaw === 'true';
    const offset = (page - 1) * limit;
    const qFilter = q
      ? Prisma.sql`AND (path ILIKE ${likePattern(q)} ESCAPE '\\' OR ip = ${q} OR source ILIKE ${likePattern(q)} ESCAPE '\\')`
      : Prisma.empty;
    const devFilter = device ? Prisma.sql`AND device = ${device}` : Prisma.empty;
    const filter = Prisma.sql`WHERE ${segWhere} ${dateFilter} ${qFilter} ${devFilter}`;
    const having = engagedOnly
      ? Prisma.sql`HAVING COUNT(*) >= 2 OR COALESCE(SUM(duration_ms), 0) >= 10000`
      : Prisma.empty;

    const [rows, totalRows] = await Promise.all([
      this.prisma.$queryRaw<SessionRow[]>`
        SELECT
          session_id,
          MIN(created_at) AS started_at,
          MAX(created_at) AS last_seen_at,
          COUNT(*)::int AS pageviews,
          COALESCE(SUM(duration_ms), 0)::int AS duration_ms,
          (ARRAY_AGG(path ORDER BY created_at DESC))[1] AS path,
          (ARRAY_AGG(path ORDER BY created_at ASC))[1] AS landing,
          (ARRAY_AGG(device ORDER BY created_at DESC))[1] AS device,
          (ARRAY_AGG(source ORDER BY created_at ASC))[1] AS source
        FROM shared.analytics_hit
        ${filter}
        GROUP BY session_id
        ${having}
        ORDER BY MAX(created_at) DESC
        LIMIT ${limit} OFFSET ${offset}
      `,
      this.prisma.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS total FROM (
          SELECT session_id
          FROM shared.analytics_hit
          ${filter}
          GROUP BY session_id
          ${having}
        ) s
      `,
    ]);

    return {
      page,
      limit,
      total: num(totalRows[0]?.total),
      items: rows.map((row) => ({
        sessionId: row.session_id,
        startedAt: new Date(row.started_at).toISOString(),
        lastSeenAt: new Date(row.last_seen_at).toISOString(),
        pageviews: num(row.pageviews),
        durationMs: num(row.duration_ms),
        path: row.path,
        landing: row.landing,
        device: row.device,
        source: row.source,
      })),
    };
  }

  async sessionDetail(sessionId: string) {
    if (!ID_RE.test(sessionId)) throw new NotFoundException('Không thấy phiên');
    const hits = await this.prisma.$queryRaw<HitRow[]>`
      SELECT path, title, created_at, ip, user_agent, device, source, visitor_id, referrer, duration_ms
      FROM shared.analytics_hit
      WHERE session_id = ${sessionId}
      ORDER BY created_at ASC
    `;
    if (hits.length === 0) throw new NotFoundException('Không thấy phiên');
    const last = hits[hits.length - 1];
    const ips = [...new Set(hits.map((hit) => hit.ip).filter((ip): ip is string => Boolean(ip)))];
    return {
      sessionId,
      visitorId: hits[0].visitor_id,
      ip: last.ip,
      ips,
      userAgent: last.user_agent,
      device: last.device,
      source: hits[0].source,
      referrer: hits[0].referrer,
      startedAt: new Date(hits[0].created_at).toISOString(),
      lastSeenAt: new Date(last.created_at).toISOString(),
      hits: hits.map((hit) => ({
        path: hit.path,
        title: hit.title,
        createdAt: new Date(hit.created_at).toISOString(),
        durationMs: num(hit.duration_ms),
      })),
    };
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async pruneOldHits(): Promise<void> {
    const cutoff = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000);
    const removed = await this.prisma.analyticsHit.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    if (removed.count > 0) {
      this.logger.log(`Đã xoá ${removed.count} lượt xem cũ hơn 180 ngày`);
    }
    const vitals = await this.prisma.webVitalSample.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) } },
    });
    if (vitals.count > 0) {
      this.logger.log(`Đã xoá ${vitals.count} mẫu Web Vitals cũ hơn 90 ngày`);
    }
  }

  private fillSeries(
    range: { from: Date; to: Date; key: AnalyticsRange },
    rows: SeriesRow[],
    hourMode: boolean,
    isPrevious = false,
  ) {
    const map = new Map<
      string,
      { visitors: number; pageviews: number; sessions: number; avgDurationMs: number }
    >();
    for (const row of rows) {
      map.set(row.label, {
        visitors: num(row.visitors),
        pageviews: num(row.pageviews),
        sessions: num(row.sessions),
        avgDurationMs: num(row.avg_duration_ms),
      });
    }
    const points: Array<{
      label: string;
      visitors: number;
      pageviews: number;
      sessions: number;
      avgDurationMs: number;
    }> = [];
    if (hourMode) {
      // Với "Hôm nay", cả kỳ này lẫn đường so sánh hôm qua dừng đúng ở giờ hiện tại (pace-to-date như GA4)
      const maxHour = range.key === 'today' ? vnWall().h : 23;
      for (let hour = 0; hour <= maxHour; hour += 1) {
        const label = `${String(hour).padStart(2, '0')}:00`;
        const found = map.get(label);
        points.push({
          label,
          visitors: found?.visitors ?? 0,
          pageviews: found?.pageviews ?? 0,
          sessions: found?.sessions ?? 0,
          avgDurationMs: found?.avgDurationMs ?? 0,
        });
      }
      return points;
    }
    const cursor = new Date(range.from);
    while (cursor < range.to) {
      const wall = vnWall(cursor);
      const label = `${String(wall.d).padStart(2, '0')}/${String(wall.m + 1).padStart(2, '0')}`;
      const found = map.get(label);
      points.push({
        label,
        visitors: found?.visitors ?? 0,
        pageviews: found?.pageviews ?? 0,
        sessions: found?.sessions ?? 0,
        avgDurationMs: found?.avgDurationMs ?? 0,
      });
      cursor.setTime(cursor.getTime() + 24 * 60 * 60 * 1000);
    }
    return points;
  }
}
