import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  ApplicationStatus,
  type AdminApplicationCompanySummary,
  type AdminApplicationCounts,
  type AdminApplicationCskhLog,
  type AdminApplicationDetailView,
  type AdminApplicationListItem,
  type AdminApplicationListPage,
  type AdminApplicationListQuery,
  type AdminApplicationRecruiterContact,
  type AdminRemindRecruiterRequest,
  type AdminRemindRecruiterResponse,
} from '@industriallink/contracts';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../../../shared/infrastructure/audit.service';
import { EmailService } from '../../../shared/infrastructure/email/email.service';
import type { EmailMessage } from '../../../shared/infrastructure/email/email.types';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service';
import type { AuthenticatedUser } from '../../../shared/security/security.types';

const AUDIT_REMIND_ACTION = 'application.admin.remind_recruiter';
const AUDIT_NOTE_ACTION = 'application.admin.cskh_note';
const HOUR_MS = 3_600_000;

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractCompanyContact(
  profile: unknown,
  fallbackEmail: string | null,
): { phone: string | null; email: string | null } {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) {
    return { phone: null, email: fallbackEmail };
  }
  const obj = profile as Record<string, unknown>;
  const phoneKeys = ['contactPhone', 'phone', 'hotline', 'recruiterPhone'];
  const emailKeys = ['contactEmail', 'email', 'hrEmail', 'recruiterEmail'];
  let phone: string | null = null;
  let email: string | null = null;
  for (const k of phoneKeys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim()) {
      phone = v.trim();
      break;
    }
  }
  for (const k of emailKeys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim()) {
      email = v.trim();
      break;
    }
  }
  return { phone, email: email ?? fallbackEmail };
}

function computeSla(
  status: string,
  createdAt: Date,
  nowMs: number,
): { ageHours: number; slaLevel: 'ok' | 'warn_24h' | 'critical_72h' } {
  const ageHours = Math.max(0, Math.round(((nowMs - createdAt.getTime()) / HOUR_MS) * 10) / 10);
  if (status !== ApplicationStatus.Applied) {
    return { ageHours, slaLevel: 'ok' };
  }
  if (ageHours >= 72) return { ageHours, slaLevel: 'critical_72h' };
  if (ageHours >= 24) return { ageHours, slaLevel: 'warn_24h' };
  return { ageHours, slaLevel: 'ok' };
}

function buildRecruiterPortalOrigin(webOrigin: string): string {
  const trimmed = webOrigin.replace(/\/+$/, '');
  try {
    const u = new URL(trimmed);
    if (u.hostname === 'inlink.vn' || u.hostname === 'www.inlink.vn') {
      u.hostname = 'tuyendung.inlink.vn';
      return u.toString().replace(/\/+$/, '');
    }
  } catch {
    // fallback
  }
  return trimmed;
}

function buildReminderEmail(params: {
  to: string;
  recruiterName: string;
  companyName: string;
  subject: string;
  headline: string;
  bodyLines: string[];
  ctaUrl: string;
  ctaLabel: string;
  customMessage?: string;
}): EmailMessage {
  const customBlockText = params.customMessage
    ? `\nLời nhắn từ CSKH inlink: ${params.customMessage}\n`
    : '';
  const text = [
    `Xin chào ${params.recruiterName || params.companyName},`,
    '',
    ...params.bodyLines,
    customBlockText,
    `Xem và xử lý hồ sơ ngay: ${params.ctaUrl}`,
    '',
    'Trân trọng,',
    'Đội ngũ CSKH inlink.vn',
  ]
    .filter((l) => l !== undefined)
    .join('\n');

  const bodyHtml = params.bodyLines
    .map((line) => `<p style="margin:0 0 10px;color:#334155;font-size:14px;line-height:1.6">${escHtml(line)}</p>`)
    .join('');

  const customBlockHtml = params.customMessage
    ? `<div style="margin:14px 0;padding:12px 14px;border-left:3px solid #E8872A;background:#FFF8F1;border-radius:0 8px 8px 0;font-size:13px;color:#7C2D12">
         <strong>Lời nhắn từ đội CSKH inlink:</strong><br/>${escHtml(params.customMessage)}
       </div>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="vi"><body style="margin:0;padding:24px;background:#F8FAFC;font-family:Segoe UI,Arial,sans-serif;color:#0F172A">
  <table width="580" style="margin:0 auto;background:#fff;border-radius:16px;border:1px solid #E2E8F0;overflow:hidden">
    <tr><td style="background:linear-gradient(135deg,#072348,#0B468C);padding:24px;color:#fff">
      <div style="font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#FFD0A3;font-weight:700">inlink · Chăm sóc Nhà tuyển dụng</div>
      <div style="font-size:20px;font-weight:700;margin-top:6px">${escHtml(params.headline)}</div>
    </td></tr>
    <tr><td style="padding:26px">
      <p style="margin:0 0 12px;font-size:14px">Xin chào <strong>${escHtml(params.recruiterName || params.companyName)}</strong>,</p>
      ${bodyHtml}
      ${customBlockHtml}
      <p style="margin:22px 0 0">
        <a href="${escHtml(params.ctaUrl)}" style="display:inline-block;background:#E8872A;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-size:14px;font-weight:700">
          ${escHtml(params.ctaLabel)}
        </a>
      </p>
      <p style="margin:18px 0 0;font-size:12px;color:#64748B">
        Phản hồi ứng viên sớm trong vòng 24–48 giờ giúp tăng tỷ lệ nhận lời phỏng vấn và nâng cao uy tín thương hiệu tuyển dụng của doanh nghiệp trên inlink.vn.
      </p>
    </td></tr>
  </table>
</body></html>`;

  return { to: params.to, subject: params.subject, text, html };
}

const APP_LIST_SELECT = {
  id: true,
  code: true,
  status: true,
  matchScore: true,
  createdAt: true,
  updatedAt: true,
  candidateId: true,
  jobId: true,
  candidate: {
    select: {
      id: true,
      code: true,
      displayName: true,
      user: { select: { email: true } },
      profile: { select: { phone: true, currentPosition: true } },
      _count: { select: { resumes: true } },
    },
  },
  job: {
    select: {
      id: true,
      code: true,
      title: true,
      slug: true,
      companyId: true,
      jobPackage: { select: { packageName: true } },
      company: {
        select: {
          id: true,
          code: true,
          name: true,
          profile: true,
          members: {
            select: {
              roleInCompany: true,
              user: { select: { id: true, displayName: true, email: true } },
            },
            orderBy: { createdAt: 'asc' },
            take: 10,
          },
        },
      },
    },
  },
} satisfies Prisma.ApplicationSelect;

@Injectable()
export class AdminApplicationsService {
  private readonly logger = new Logger(AdminApplicationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly email: EmailService,
  ) {}

  async list(query: AdminApplicationListQuery = {}): Promise<AdminApplicationListPage> {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
    const skip = (page - 1) * limit;
    const now = new Date();
    const nowMs = now.getTime();
    const cutoff24h = new Date(nowMs - 24 * HOUR_MS);
    const cutoff72h = new Date(nowMs - 72 * HOUR_MS);

    const where: Prisma.ApplicationWhereInput = { isDeleted: false };
    if (query.status) where.status = query.status;
    if (query.companyId) where.job = { companyId: query.companyId };
    if (query.jobId) where.jobId = query.jobId;
    if (query.days && query.days > 0) {
      where.createdAt = { gte: new Date(nowMs - query.days * 24 * HOUR_MS) };
    }
    if (query.sla === 'pending') {
      where.status = ApplicationStatus.Applied;
    } else if (query.sla === 'overdue_24h') {
      where.status = ApplicationStatus.Applied;
      where.createdAt = { lte: cutoff24h };
    } else if (query.sla === 'overdue_72h') {
      where.status = ApplicationStatus.Applied;
      where.createdAt = { lte: cutoff72h };
    }

    const q = query.q?.trim();
    if (q) {
      where.OR = [
        { code: { contains: q, mode: 'insensitive' } },
        { candidate: { displayName: { contains: q, mode: 'insensitive' } } },
        { candidate: { code: { contains: q, mode: 'insensitive' } } },
        { candidate: { user: { email: { contains: q, mode: 'insensitive' } } } },
        { candidate: { profile: { phone: { contains: q, mode: 'insensitive' } } } },
        { job: { title: { contains: q, mode: 'insensitive' } } },
        { job: { code: { contains: q, mode: 'insensitive' } } },
        { job: { company: { name: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    const [
      rows,
      total,
      statusGroups,
      overdue24hCount,
      overdue72hCount,
      companiesWithApps,
      pendingAppsForBacklog,
    ] = await Promise.all([
      this.prisma.application.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        select: APP_LIST_SELECT,
      }),
      this.prisma.application.count({ where }),
      this.prisma.application.groupBy({
        by: ['status'],
        where: { isDeleted: false },
        _count: { _all: true },
      }),
      this.prisma.application.count({
        where: {
          isDeleted: false,
          status: ApplicationStatus.Applied,
          createdAt: { lte: cutoff24h },
        },
      }),
      this.prisma.application.count({
        where: {
          isDeleted: false,
          status: ApplicationStatus.Applied,
          createdAt: { lte: cutoff72h },
        },
      }),
      this.prisma.company.findMany({
        where: { jobs: { some: { applications: { some: { isDeleted: false } } } } },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
        take: 500,
      }),
      this.prisma.application.findMany({
        where: { isDeleted: false, status: ApplicationStatus.Applied },
        orderBy: { createdAt: 'asc' },
        take: 1000,
        select: {
          id: true,
          createdAt: true,
          jobId: true,
          job: {
            select: {
              id: true,
              title: true,
              companyId: true,
              company: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  profile: true,
                  members: {
                    select: {
                      roleInCompany: true,
                      user: { select: { id: true, displayName: true, email: true } },
                    },
                    orderBy: { createdAt: 'asc' },
                    take: 6,
                  },
                },
              },
            },
          },
        },
      }),
    ]);

    const appIds = [
      ...new Set([
        ...rows.map((r) => r.id),
        ...pendingAppsForBacklog.map((r) => r.id),
      ]),
    ];

    const auditRows = appIds.length
      ? await this.prisma.auditLog.findMany({
          where: {
            entityType: 'application',
            entityId: { in: appIds },
            action: { in: [AUDIT_REMIND_ACTION, AUDIT_NOTE_ACTION] },
          },
          select: { entityId: true, action: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        })
      : [];

    const remindStats = new Map<string, { count: number; lastAt: Date | null }>();
    const noteCountMap = new Map<string, number>();
    for (const log of auditRows) {
      if (!log.entityId) continue;
      if (log.action === AUDIT_REMIND_ACTION) {
        const cur = remindStats.get(log.entityId) ?? { count: 0, lastAt: null };
        cur.count += 1;
        if (!cur.lastAt || log.createdAt > cur.lastAt) cur.lastAt = log.createdAt;
        remindStats.set(log.entityId, cur);
      } else if (log.action === AUDIT_NOTE_ACTION) {
        noteCountMap.set(log.entityId, (noteCountMap.get(log.entityId) ?? 0) + 1);
      }
    }

    const statusCount = (s: ApplicationStatus) =>
      statusGroups.find((g) => g.status === s)?._count._all ?? 0;
    const totalAll = statusGroups.reduce((acc, g) => acc + g._count._all, 0);
    const appliedAll = statusCount(ApplicationStatus.Applied);
    const withdrawnAll = statusCount(ApplicationStatus.Withdrawn);
    const actionableTotal = Math.max(0, totalAll - withdrawnAll);
    const respondedTotal = Math.max(0, actionableTotal - appliedAll);
    const responseRatePct =
      actionableTotal > 0 ? Math.round((respondedTotal / actionableTotal) * 100) : 0;

    const counts: AdminApplicationCounts = {
      total: totalAll,
      applied: appliedAll,
      overdue24h: overdue24hCount,
      overdue72h: overdue72hCount,
      screening: statusCount(ApplicationStatus.Screening),
      interview: statusCount(ApplicationStatus.Interview),
      offer: statusCount(ApplicationStatus.Offer),
      hired: statusCount(ApplicationStatus.Hired),
      rejected: statusCount(ApplicationStatus.Rejected),
      withdrawn: withdrawnAll,
      responseRatePct,
    };

    const items: AdminApplicationListItem[] = rows.map((row) => {
      const { ageHours, slaLevel } = computeSla(row.status, row.createdAt, nowMs);
      const fallbackEmail = row.job.company.members[0]?.user.email ?? null;
      const contact = extractCompanyContact(row.job.company.profile, fallbackEmail);
      const rStat = remindStats.get(row.id);
      return {
        id: row.id,
        code: row.code,
        status: row.status as ApplicationStatus,
        matchScore: row.matchScore,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        ageHours,
        slaLevel,
        candidateId: row.candidate.id,
        candidateCode: row.candidate.code,
        candidateName: row.candidate.displayName,
        candidateEmail: row.candidate.user?.email ?? null,
        candidatePhone: row.candidate.profile?.phone ?? null,
        candidatePosition: row.candidate.profile?.currentPosition ?? null,
        hasResume: row.candidate._count.resumes > 0,
        jobId: row.job.id,
        jobCode: row.job.code,
        jobTitle: row.job.title,
        jobSlug: row.job.slug,
        jobPackageName: row.job.jobPackage?.packageName ?? null,
        companyId: row.job.company.id,
        companyCode: row.job.company.code,
        companyName: row.job.company.name,
        companyContactPhone: contact.phone,
        companyContactEmail: contact.email,
        reminderCount: rStat?.count ?? 0,
        lastRemindedAt: rStat?.lastAt ? rStat.lastAt.toISOString() : null,
        cskhNoteCount: noteCountMap.get(row.id) ?? 0,
      };
    });

    // Gom nhóm công ty đang có hồ sơ tồn đọng (applied) để CSKH thúc giục theo từng doanh nghiệp
    const backlogMap = new Map<
      string,
      AdminApplicationCompanySummary & { _jobs: Map<string, { jobId: string; jobTitle: string; pendingCount: number }> }
    >();

    for (const app of pendingAppsForBacklog) {
      const c = app.job.company;
      const { ageHours } = computeSla(ApplicationStatus.Applied, app.createdAt, nowMs);
      const rStat = remindStats.get(app.id);
      let entry = backlogMap.get(c.id);
      if (!entry) {
        const contacts: AdminApplicationRecruiterContact[] = c.members.map((m) => ({
          userId: m.user.id,
          displayName: m.user.displayName,
          email: m.user.email,
          roleInCompany: m.roleInCompany,
        }));
        const contact = extractCompanyContact(c.profile, contacts[0]?.email ?? null);
        entry = {
          companyId: c.id,
          companyCode: c.code,
          companyName: c.name,
          contactPhone: contact.phone,
          contactEmail: contact.email,
          contacts,
          pendingCount: 0,
          overdue24hCount: 0,
          overdue72hCount: 0,
          totalApplications: 0,
          oldestPendingAt: null,
          oldestPendingHours: 0,
          lastRemindedAt: null,
          reminderCount: 0,
          sampleJobs: [],
          _jobs: new Map(),
        };
        backlogMap.set(c.id, entry);
      }

      entry.pendingCount += 1;
      if (ageHours >= 24) entry.overdue24hCount += 1;
      if (ageHours >= 72) entry.overdue72hCount += 1;
      if (!entry.oldestPendingAt || app.createdAt.toISOString() < entry.oldestPendingAt) {
        entry.oldestPendingAt = app.createdAt.toISOString();
        entry.oldestPendingHours = ageHours;
      }
      if (rStat) {
        entry.reminderCount += rStat.count;
        if (rStat.lastAt && (!entry.lastRemindedAt || rStat.lastAt.toISOString() > entry.lastRemindedAt)) {
          entry.lastRemindedAt = rStat.lastAt.toISOString();
        }
      }
      const j = entry._jobs.get(app.job.id) ?? {
        jobId: app.job.id,
        jobTitle: app.job.title,
        pendingCount: 0,
      };
      j.pendingCount += 1;
      entry._jobs.set(app.job.id, j);
    }

    const companyBacklog: AdminApplicationCompanySummary[] = [...backlogMap.values()]
      .map(({ _jobs, ...rest }) => ({
        ...rest,
        totalApplications: rest.pendingCount,
        sampleJobs: [..._jobs.values()].sort((a, b) => b.pendingCount - a.pendingCount).slice(0, 5),
      }))
      .sort(
        (a, b) =>
          b.overdue72hCount - a.overdue72hCount ||
          b.overdue24hCount - a.overdue24hCount ||
          b.oldestPendingHours - a.oldestPendingHours,
      );

    return {
      items,
      total,
      page,
      limit,
      counts,
      companyBacklog,
      companies: companiesWithApps,
    };
  }

  async getDetail(applicationId: string): Promise<AdminApplicationDetailView> {
    const row = await this.prisma.application.findFirst({
      where: { id: applicationId, isDeleted: false },
      select: {
        ...APP_LIST_SELECT,
        coverLetter: true,
        candidate: {
          select: {
            id: true,
            code: true,
            displayName: true,
            user: { select: { email: true } },
            profile: { select: { phone: true, currentPosition: true } },
            _count: { select: { resumes: true } },
            resumes: {
              select: { id: true, fileName: true, createdAt: true },
              orderBy: { createdAt: 'desc' },
              take: 5,
            },
          },
        },
        timeline: {
          select: { id: true, type: true, title: true, description: true, occurredAt: true },
          orderBy: { occurredAt: 'desc' },
          take: 50,
        },
      },
    });
    if (!row) throw new NotFoundException('Không tìm thấy hồ sơ ứng tuyển');

    const auditLogs = await this.prisma.auditLog.findMany({
      where: {
        entityType: 'application',
        entityId: row.id,
        action: { in: [AUDIT_REMIND_ACTION, AUDIT_NOTE_ACTION] },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, action: true, actorId: true, after: true, createdAt: true },
    });

    const actorIds = [...new Set(auditLogs.map((l) => l.actorId).filter(Boolean))] as string[];
    const actors = actorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, displayName: true, email: true },
        })
      : [];
    const actorNameMap = new Map(actors.map((a) => [a.id, a.displayName || a.email]));

    const cskhLogs: AdminApplicationCskhLog[] = auditLogs.map((log) => {
      const after = (log.after && typeof log.after === 'object' ? log.after : {}) as Record<string, unknown>;
      const isRemind = log.action === AUDIT_REMIND_ACTION;
      return {
        id: log.id,
        action: isRemind ? 'remind' : 'note',
        actorName: (log.actorId ? actorNameMap.get(log.actorId) : null) ?? 'SuperAdmin',
        createdAt: log.createdAt.toISOString(),
        message: String(after.message ?? after.note ?? (isRemind ? 'Đã gửi nhắc NTD xem hồ sơ' : '')),
        recipients: Array.isArray(after.recipients) ? (after.recipients as string[]) : undefined,
        emailSent: typeof after.emailsSent === 'number' ? after.emailsSent : undefined,
      };
    });

    const remindLogs = cskhLogs.filter((l) => l.action === 'remind');
    const noteLogs = cskhLogs.filter((l) => l.action === 'note');
    const { ageHours, slaLevel } = computeSla(row.status, row.createdAt, Date.now());
    const recruiterContacts: AdminApplicationRecruiterContact[] = row.job.company.members.map((m) => ({
      userId: m.user.id,
      displayName: m.user.displayName,
      email: m.user.email,
      roleInCompany: m.roleInCompany,
    }));
    const contact = extractCompanyContact(
      row.job.company.profile,
      recruiterContacts[0]?.email ?? null,
    );

    return {
      id: row.id,
      code: row.code,
      status: row.status as ApplicationStatus,
      matchScore: row.matchScore,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      ageHours,
      slaLevel,
      candidateId: row.candidate.id,
      candidateCode: row.candidate.code,
      candidateName: row.candidate.displayName,
      candidateEmail: row.candidate.user?.email ?? null,
      candidatePhone: row.candidate.profile?.phone ?? null,
      candidatePosition: row.candidate.profile?.currentPosition ?? null,
      hasResume: row.candidate._count.resumes > 0,
      jobId: row.job.id,
      jobCode: row.job.code,
      jobTitle: row.job.title,
      jobSlug: row.job.slug,
      jobPackageName: row.job.jobPackage?.packageName ?? null,
      companyId: row.job.company.id,
      companyCode: row.job.company.code,
      companyName: row.job.company.name,
      companyContactPhone: contact.phone,
      companyContactEmail: contact.email,
      reminderCount: remindLogs.length,
      lastRemindedAt: remindLogs[0]?.createdAt ?? null,
      cskhNoteCount: noteLogs.length,
      coverLetter: row.coverLetter,
      resumes: row.candidate.resumes.map((r) => ({
        id: r.id,
        fileName: r.fileName,
        createdAt: r.createdAt.toISOString(),
      })),
      recruiterContacts,
      timeline: row.timeline.map((t) => ({
        id: t.id,
        type: t.type,
        title: t.title,
        description: t.description,
        occurredAt: t.occurredAt.toISOString(),
      })),
      cskhLogs,
    };
  }

  async remindRecruiter(
    admin: AuthenticatedUser,
    applicationId: string,
    input: AdminRemindRecruiterRequest,
    correlationId: string,
  ): Promise<AdminRemindRecruiterResponse> {
    const app = await this.prisma.application.findFirst({
      where: { id: applicationId, isDeleted: false },
      select: {
        id: true,
        code: true,
        tenantId: true,
        createdAt: true,
        candidate: { select: { displayName: true } },
        job: {
          select: {
            id: true,
            title: true,
            company: {
              select: {
                id: true,
                name: true,
                members: {
                  select: { user: { select: { id: true, displayName: true, email: true } } },
                },
              },
            },
          },
        },
      },
    });
    if (!app) throw new NotFoundException('Không tìm thấy hồ sơ ứng tuyển');

    const members = app.job.company.members.map((m) => m.user);
    if (members.length === 0) {
      throw new BadRequestException('Công ty chưa có tài khoản NTD nào để gửi nhắc nhở');
    }

    const sendEmail = input.sendEmail !== false;
    const sendInApp = input.sendInApp !== false;
    const customMessage = input.message?.trim() || undefined;
    const portalOrigin = buildRecruiterPortalOrigin(this.email.webOrigin);
    const applicantsUrl = `${portalOrigin}/jobs/${app.job.id}/applicants`;
    const appliedDate = app.createdAt.toLocaleDateString('vi-VN');

    let notifiedUsers = 0;
    if (sendInApp) {
      await this.prisma.notification.createMany({
        data: members.map((u) => ({
          tenantId: app.tenantId,
          userId: u.id,
          type: 'admin_application_reminder',
          title: `Nhắc duyệt hồ sơ ứng viên — ${app.job.title}`,
          body: customMessage
            ? `Ứng viên ${app.candidate.displayName} đã nộp ngày ${appliedDate}. ${customMessage}`
            : `Ứng viên ${app.candidate.displayName} đã nộp hồ sơ ngày ${appliedDate} cho vị trí «${app.job.title}» và đang chờ phản hồi.`,
          link: `/jobs/${app.job.id}/applicants`,
          entityType: 'application',
          entityId: app.id,
        })),
      });
      notifiedUsers = members.length;
    }

    let emailsSent = 0;
    let emailsFailed = 0;
    const recipients = members.map((m) => m.email);

    if (sendEmail) {
      const messages = members.map((m) =>
        buildReminderEmail({
          to: m.email,
          recruiterName: m.displayName,
          companyName: app.job.company.name,
          subject: `[inlink] Nhắc xem hồ sơ ứng viên ${app.candidate.displayName} — ${app.job.title}`,
          headline: 'Bạn có hồ sơ ứng viên đang chờ phản hồi',
          bodyLines: [
            `Ứng viên ${app.candidate.displayName} đã nộp hồ sơ cho vị trí «${app.job.title}» của ${app.job.company.name} vào ngày ${appliedDate}.`,
            'Đội ngũ CSKH inlink gửi nhắc nhở để Quý doanh nghiệp không bỏ lỡ ứng viên phù hợp.',
          ],
          ctaUrl: applicantsUrl,
          ctaLabel: 'Mở danh sách ứng viên ngay',
          customMessage,
        }),
      );
      const res = await this.email.sendMany(messages);
      emailsSent = res.sent;
      emailsFailed = res.failed;
    }

    const remindedAt = new Date();
    await this.audit.record({
      tenantId: admin.tenantId,
      actorId: admin.id,
      action: AUDIT_REMIND_ACTION,
      entityType: 'application',
      entityId: app.id,
      after: {
        companyId: app.job.company.id,
        recipients,
        notifiedUsers,
        emailsSent,
        emailsFailed,
        message: customMessage ?? 'Đã gửi nhắc NTD xem hồ sơ ứng viên',
      },
      correlationId,
    });

    this.logger.log(
      `SuperAdmin reminded recruiter for application ${app.code}: inApp=${notifiedUsers}, email=${emailsSent}/${recipients.length}`,
    );

    return {
      notifiedUsers,
      emailsSent,
      emailsFailed,
      recipients,
      remindedAt: remindedAt.toISOString(),
    };
  }

  async remindCompanyBacklog(
    admin: AuthenticatedUser,
    companyId: string,
    input: AdminRemindRecruiterRequest,
    correlationId: string,
  ): Promise<AdminRemindRecruiterResponse> {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, isDeleted: false },
      select: {
        id: true,
        name: true,
        tenantId: true,
        members: {
          select: { user: { select: { id: true, displayName: true, email: true } } },
        },
      },
    });
    if (!company) throw new NotFoundException('Không tìm thấy công ty');

    const members = company.members.map((m) => m.user);
    if (members.length === 0) {
      throw new BadRequestException('Công ty chưa có tài khoản NTD nào để gửi nhắc nhở');
    }

    const pendingApps = await this.prisma.application.findMany({
      where: {
        isDeleted: false,
        status: ApplicationStatus.Applied,
        job: { companyId: company.id },
      },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        code: true,
        job: { select: { id: true, title: true } },
        candidate: { select: { displayName: true } },
      },
      take: 100,
    });

    if (pendingApps.length === 0) {
      throw new BadRequestException('Công ty hiện không còn hồ sơ nào đang chờ xử lý');
    }

    const sendEmail = input.sendEmail !== false;
    const sendInApp = input.sendInApp !== false;
    const customMessage = input.message?.trim() || undefined;
    const portalOrigin = buildRecruiterPortalOrigin(this.email.webOrigin);
    const firstJobId = pendingApps[0]!.job.id;
    const portalUrl = `${portalOrigin}/jobs/${firstJobId}/applicants`;

    const byJob = new Map<string, number>();
    for (const a of pendingApps) {
      byJob.set(a.job.title, (byJob.get(a.job.title) ?? 0) + 1);
    }
    const jobSummaryLines = [...byJob.entries()]
      .slice(0, 6)
      .map(([title, count]) => `• ${title}: ${count} hồ sơ chưa xử lý`);

    let notifiedUsers = 0;
    if (sendInApp) {
      await this.prisma.notification.createMany({
        data: members.map((u) => ({
          tenantId: company.tenantId,
          userId: u.id,
          type: 'admin_application_reminder',
          title: `Bạn có ${pendingApps.length} hồ sơ ứng viên đang chờ duyệt`,
          body: customMessage
            ? `${company.name} hiện có ${pendingApps.length} CV mới chưa xử lý. ${customMessage}`
            : `${company.name} hiện có ${pendingApps.length} hồ sơ ứng viên đang chờ phản hồi. Vui lòng kiểm tra sớm để không bỏ lỡ ứng viên phù hợp.`,
          link: `/jobs/${firstJobId}/applicants`,
          entityType: 'company',
          entityId: company.id,
        })),
      });
      notifiedUsers = members.length;
    }

    let emailsSent = 0;
    let emailsFailed = 0;
    const recipients = members.map((m) => m.email);

    if (sendEmail) {
      const messages = members.map((m) =>
        buildReminderEmail({
          to: m.email,
          recruiterName: m.displayName,
          companyName: company.name,
          subject: `[inlink] ${company.name} đang có ${pendingApps.length} hồ sơ ứng viên chờ duyệt`,
          headline: `${pendingApps.length} hồ sơ ứng viên đang chờ Quý doanh nghiệp`,
          bodyLines: [
            `Hiện tại ${company.name} đang có ${pendingApps.length} hồ sơ ứng viên mới nộp chưa được xử lý trên inlink:`,
            ...jobSummaryLines,
          ],
          ctaUrl: portalUrl,
          ctaLabel: 'Vào duyệt hồ sơ ứng viên',
          customMessage,
        }),
      );
      const res = await this.email.sendMany(messages);
      emailsSent = res.sent;
      emailsFailed = res.failed;
    }

    const remindedAt = new Date();
    // Ghi log cho từng hồ sơ tồn để hiển thị trạng thái "Đã nhắc" ở cả 2 tab
    for (const app of pendingApps) {
      await this.audit.record({
        tenantId: admin.tenantId,
        actorId: admin.id,
        action: AUDIT_REMIND_ACTION,
        entityType: 'application',
        entityId: app.id,
        after: {
          companyId: company.id,
          bulkCompanyRemind: true,
          recipients,
          notifiedUsers,
          emailsSent,
          emailsFailed,
          message:
            customMessage ??
            `Đã gửi nhắc tổng hợp ${pendingApps.length} hồ sơ chờ duyệt cho ${company.name}`,
        },
        correlationId,
      });
    }

    this.logger.log(
      `SuperAdmin reminded company ${company.name} for ${pendingApps.length} pending apps: email=${emailsSent}/${recipients.length}`,
    );

    return {
      notifiedUsers,
      emailsSent,
      emailsFailed,
      recipients,
      remindedAt: remindedAt.toISOString(),
    };
  }

  async addCskhNote(
    admin: AuthenticatedUser,
    applicationId: string,
    note: string,
    correlationId: string,
  ): Promise<AdminApplicationDetailView> {
    const clean = note.trim();
    if (!clean) throw new BadRequestException('Nội dung ghi chú không được để trống');

    const exists = await this.prisma.application.findFirst({
      where: { id: applicationId, isDeleted: false },
      select: { id: true, code: true },
    });
    if (!exists) throw new NotFoundException('Không tìm thấy hồ sơ ứng tuyển');

    await this.audit.record({
      tenantId: admin.tenantId,
      actorId: admin.id,
      action: AUDIT_NOTE_ACTION,
      entityType: 'application',
      entityId: exists.id,
      after: { note: clean },
      correlationId,
    });

    this.logger.log(`SuperAdmin added CSKH note on application ${exists.code}`);
    return this.getDetail(exists.id);
  }
}
