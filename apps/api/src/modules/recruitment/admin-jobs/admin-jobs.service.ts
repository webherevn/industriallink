import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  AdminJobAction,
  DomainEvents,
  JobModerationStatus,
  JobStatus,
  type AdminBulkJobActionResult,
  type AdminExtendJobRequest,
  type AdminJobDetailView,
  type AdminJobListItem,
  type AdminJobListPage,
  type AdminJobListQuery,
  type AdminUpdateJobRequest,
} from '@industriallink/contracts';
import type { Prisma } from '@prisma/client';
import { createDomainEvent } from '../../../shared/domain/domain-event';
import { isVnDeadlineStillOpen, toVnCalendarDate } from '../../../shared/domain/vn-date.util';
import { AppEventBus } from '../../../shared/events/event-bus';
import { AuditService } from '../../../shared/infrastructure/audit.service';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service';
import { GoogleIndexingService } from '../../../shared/seo/google-indexing.service';
import type { AuthenticatedUser } from '../../../shared/security/security.types';
import { JobService } from '../job.service';

const APPROVED = new Set<string>([
  JobModerationStatus.ApprovedAuto,
  JobModerationStatus.ApprovedManual,
]);

const LIST_SELECT = {
  id: true,
  code: true,
  title: true,
  slug: true,
  industry: true,
  location: true,
  jobTrack: true,
  salaryMin: true,
  salaryMax: true,
  viewCount: true,
  companyId: true,
  status: true,
  moderationStatus: true,
  aiRiskScore: true,
  aiReason: true,
  createdAt: true,
  publishedAt: true,
  moderatedAt: true,
  createdBy: true,
  company: { select: { name: true, trustScore: true } },
  jobPackage: { select: { packageName: true, packageType: true, expiresAt: true } },
  _count: { select: { applications: true } },
} satisfies Prisma.JobSelect;

const DETAIL_SELECT = {
  ...LIST_SELECT,
  description: true,
  requirements: true,
  benefits: true,
  experienceBand: true,
  employmentType: true,
  headcount: true,
  deadline: true,
  moderationNote: true,
} satisfies Prisma.JobSelect;

@Injectable()
export class AdminJobsService {
  private readonly logger = new Logger(AdminJobsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobService,
    private readonly events: AppEventBus,
    private readonly audit: AuditService,
    private readonly indexing: GoogleIndexingService,
  ) {}

  async list(query: AdminJobListQuery = {}): Promise<AdminJobListPage> {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
    const skip = (page - 1) * limit;

    const where: Prisma.JobWhereInput = { isDeleted: false };
    if (query.status) where.status = query.status;
    if (query.moderationStatus) where.moderationStatus = query.moderationStatus;
    if (query.companyId) where.companyId = query.companyId;
    if (query.jobTrack === 'sales' || query.jobTrack === 'technical') {
      where.jobTrack = query.jobTrack;
    }
    const q = query.q?.trim();
    if (q) {
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { code: { contains: q, mode: 'insensitive' } },
        { company: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const orderBy: Prisma.JobOrderByWithRelationInput[] =
      query.sort === 'risk_desc'
        ? [{ aiRiskScore: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }]
        : query.sort === 'applicants_desc'
          ? [{ applications: { _count: 'desc' } }, { createdAt: 'desc' }]
          : query.sort === 'applicants_asc'
            ? [{ applications: { _count: 'asc' } }, { createdAt: 'desc' }]
            : [{ publishedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }];

    const [rows, total, statusGroups, modGroups, companies] = await Promise.all([
      this.prisma.job.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        select: LIST_SELECT,
      }),
      this.prisma.job.count({ where }),
      this.prisma.job.groupBy({
        by: ['status'],
        where: { isDeleted: false },
        _count: { _all: true },
      }),
      this.prisma.job.groupBy({
        by: ['moderationStatus'],
        where: { isDeleted: false },
        _count: { _all: true },
      }),
      this.prisma.company.findMany({
        where: { jobs: { some: { isDeleted: false } } },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
        take: 500,
      }),
    ]);

    const statusCount = (s: JobStatus) =>
      statusGroups.find((g) => g.status === s)?._count._all ?? 0;
    const modCount = (s: JobModerationStatus) =>
      modGroups.find((g) => g.moderationStatus === s)?._count._all ?? 0;

    const submitterIds = [...new Set(rows.map((r) => r.createdBy).filter(Boolean))] as string[];
    const submitters = submitterIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: submitterIds } },
          select: { id: true, email: true },
        })
      : [];
    const emailById = new Map(submitters.map((u) => [u.id, u.email]));

    return {
      items: rows.map((r) => this.toItem(r, emailById)),
      total,
      page,
      limit,
      counts: {
        total: statusGroups.reduce((n, g) => n + g._count._all, 0),
        draft: statusCount(JobStatus.Draft),
        published: statusCount(JobStatus.Published),
        paused: statusCount(JobStatus.Paused),
        closed: statusCount(JobStatus.Closed),
        pending: modCount(JobModerationStatus.Pending),
        needsManualReview: modCount(JobModerationStatus.NeedsManualReview),
      },
      companies,
    };
  }

  async getDetail(jobId: string): Promise<AdminJobDetailView> {
    const row = await this.prisma.job.findFirst({
      where: { id: jobId, isDeleted: false },
      select: DETAIL_SELECT,
    });
    if (!row) throw new NotFoundException('Không tìm thấy tin tuyển dụng');
    const email = row.createdBy
      ? (
          await this.prisma.user.findUnique({
            where: { id: row.createdBy },
            select: { email: true },
          })
        )?.email ?? null
      : null;
    const base = this.toItem(row, new Map(row.createdBy ? [[row.createdBy, email ?? '']] : []));
    return {
      ...base,
      description: row.description,
      requirements: row.requirements,
      benefits: row.benefits,
      experienceBand: row.experienceBand,
      employmentType: row.employmentType,
      headcount: row.headcount,
      deadline: row.deadline ? row.deadline.toISOString() : null,
      moderationNote: row.moderationNote,
    };
  }

  async quickEdit(
    admin: AuthenticatedUser,
    jobId: string,
    input: AdminUpdateJobRequest,
    correlationId: string,
  ): Promise<AdminJobDetailView> {
    const existing = await this.prisma.job.findFirst({
      where: { id: jobId, isDeleted: false },
      select: {
        id: true,
        code: true,
        title: true,
        location: true,
        salaryMin: true,
        salaryMax: true,
        deadline: true,
        description: true,
        requirements: true,
        benefits: true,
      },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy tin tuyển dụng');

    const data: Prisma.JobUpdateInput = { updatedBy: admin.id };
    if (input.title !== undefined) {
      const t = input.title.trim();
      if (t.length < 3) throw new BadRequestException('Tiêu đề tin tối thiểu 3 ký tự');
      data.title = t;
    }
    if (input.location !== undefined) {
      data.location = input.location?.trim() || null;
    }
    if (input.salaryMin !== undefined) {
      data.salaryMin = input.salaryMin === null ? null : Math.round(input.salaryMin);
    }
    if (input.salaryMax !== undefined) {
      data.salaryMax = input.salaryMax === null ? null : Math.round(input.salaryMax);
    }
    const nextSalaryMin =
      data.salaryMin !== undefined ? (data.salaryMin as number | null) : existing.salaryMin;
    const nextSalaryMax =
      data.salaryMax !== undefined ? (data.salaryMax as number | null) : existing.salaryMax;
    if (nextSalaryMin !== null && nextSalaryMax !== null && nextSalaryMin > nextSalaryMax) {
      throw new BadRequestException('Mức lương tối thiểu không được lớn hơn mức lương tối đa');
    }
    if (input.deadline !== undefined) {
      if (!input.deadline || !input.deadline.trim()) {
        data.deadline = null;
      } else {
        const parsed = new Date(input.deadline.trim());
        if (Number.isNaN(parsed.getTime())) {
          throw new BadRequestException('Hạn nộp không hợp lệ (YYYY-MM-DD)');
        }
        data.deadline = parsed;
      }
    }
    if (input.description !== undefined) {
      const desc = input.description.trim();
      if (desc.length < 10) throw new BadRequestException('Mô tả công việc tối thiểu 10 ký tự');
      data.description = desc;
    }
    if (input.requirements !== undefined) {
      data.requirements = input.requirements?.trim() || null;
    }
    if (input.benefits !== undefined) {
      data.benefits = input.benefits?.trim() || null;
    }

    await this.prisma.job.update({ where: { id: existing.id }, data });
    await this.audit.record({
      tenantId: admin.tenantId,
      actorId: admin.id,
      action: 'job.admin.quick_edit',
      entityType: 'job',
      entityId: existing.id,
      before: {
        title: existing.title,
        location: existing.location,
        salaryMin: existing.salaryMin,
        salaryMax: existing.salaryMax,
      },
      after: {
        title: data.title ?? existing.title,
        location: data.location !== undefined ? data.location : existing.location,
        salaryMin: data.salaryMin !== undefined ? data.salaryMin : existing.salaryMin,
        salaryMax: data.salaryMax !== undefined ? data.salaryMax : existing.salaryMax,
        note: input.note?.trim() || null,
      },
      correlationId,
    });
    this.logger.log(`SuperAdmin quickEdit job ${existing.code}`);
    return this.getDetail(existing.id);
  }

  async boostOrExtend(
    admin: AuthenticatedUser,
    jobId: string,
    input: AdminExtendJobRequest,
    correlationId: string,
  ): Promise<AdminJobDetailView> {
    if (!input.boostTop && !input.extendDays) {
      throw new BadRequestException('Cần chọn Đẩy Top hoặc nhập số ngày gia hạn thêm');
    }
    const existing = await this.prisma.job.findFirst({
      where: { id: jobId, isDeleted: false },
      select: {
        id: true,
        code: true,
        status: true,
        moderationStatus: true,
        deadline: true,
        publishedAt: true,
        jobPackageId: true,
        jobPackage: { select: { id: true, expiresAt: true, status: true } },
      },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy tin tuyển dụng');

    const now = new Date();
    const canPublish = APPROVED.has(existing.moderationStatus) || Boolean(existing.publishedAt);
    if (existing.status === JobStatus.Draft && !canPublish) {
      throw new BadRequestException(
        'Tin đang ở trạng thái Nháp / chưa duyệt — cần duyệt tin trước khi Đẩy Top hoặc Gia hạn.',
      );
    }

    const hasExtend = Boolean(input.extendDays && input.extendDays > 0);
    const currentlyOpen = isVnDeadlineStillOpen(existing.deadline, now);
    if (input.boostTop && !hasExtend && existing.deadline && !currentlyOpen) {
      throw new BadRequestException(
        'Tin đã hết hạn nộp hồ sơ — vui lòng nhập thêm số ngày gia hạn để tin hiển thị lại lên đầu danh sách.',
      );
    }

    const jobUpdate: Prisma.JobUpdateInput = { updatedBy: admin.id };
    if (input.boostTop) {
      jobUpdate.publishedAt = now;
    }
    if (hasExtend && input.extendDays) {
      const ms = input.extendDays * 86_400_000;
      const todayVn = toVnCalendarDate(now);
      const baseDeadline =
        existing.deadline && existing.deadline.getTime() > todayVn.getTime()
          ? existing.deadline
          : todayVn;
      jobUpdate.deadline = new Date(baseDeadline.getTime() + ms);

      if (existing.jobPackage) {
        const basePkgExp =
          existing.jobPackage.expiresAt && existing.jobPackage.expiresAt.getTime() > now.getTime()
            ? existing.jobPackage.expiresAt
            : now;
        await this.prisma.billingJobPackage.update({
          where: { id: existing.jobPackage.id },
          data: {
            expiresAt: new Date(basePkgExp.getTime() + ms),
            status: 'ACTIVE',
          },
        });
      }
    }

    const shouldReopen =
      canPublish &&
      (existing.status === JobStatus.Closed || existing.status === JobStatus.Paused) &&
      (hasExtend || currentlyOpen);
    if (shouldReopen) {
      jobUpdate.status = JobStatus.Published;
      jobUpdate.pausedAt = null;
      if (!jobUpdate.publishedAt && !existing.publishedAt) {
        jobUpdate.publishedAt = now;
      }
    }

    await this.prisma.job.update({ where: { id: existing.id }, data: jobUpdate });
    if (shouldReopen) {
      await this.jobs.applyPublishSideEffects(existing.id, correlationId);
    }
    await this.audit.record({
      tenantId: admin.tenantId,
      actorId: admin.id,
      action: 'job.admin.boost_extend',
      entityType: 'job',
      entityId: existing.id,
      after: {
        boostTop: Boolean(input.boostTop),
        extendDays: input.extendDays ?? null,
        reopened: shouldReopen,
        note: input.note?.trim() || null,
      },
      correlationId,
    });
    this.logger.log(
      `SuperAdmin boostOrExtend job ${existing.code} (boost=${Boolean(input.boostTop)}, +${input.extendDays ?? 0}d, reopened=${shouldReopen})`,
    );
    return this.getDetail(existing.id);
  }

  async bulkAct(
    admin: AuthenticatedUser,
    jobIds: string[],
    action: AdminJobAction,
    correlationId: string,
    note?: string,
  ): Promise<AdminBulkJobActionResult> {
    const uniqueIds = [...new Set(jobIds)].slice(0, 100);
    let succeeded = 0;
    const errors: AdminBulkJobActionResult['errors'] = [];
    for (const id of uniqueIds) {
      try {
        await this.act(admin, id, action, correlationId, note);
        succeeded += 1;
      } catch (err) {
        errors.push({
          jobId: id,
          message: err instanceof Error ? err.message : 'Thao tác thất bại',
        });
      }
    }
    return {
      total: uniqueIds.length,
      succeeded,
      failed: errors.length,
      errors,
    };
  }

  async act(
    admin: AuthenticatedUser,
    jobId: string,
    action: AdminJobAction,
    correlationId: string,
    note?: string,
  ): Promise<AdminJobListItem> {
    const job = await this.prisma.job.findFirst({
      where: { id: jobId, isDeleted: false },
      select: { ...LIST_SELECT, tenantId: true },
    });
    if (!job) throw new NotFoundException('Không tìm thấy tin tuyển dụng');

    const cleanNote = note?.trim() || undefined;
    if (action === AdminJobAction.Hide) {
      if (job.status === JobStatus.Paused) {
        return this.reloadItem(job.id);
      }
      await this.setStatus(job.id, JobStatus.Paused, admin.id, cleanNote);
      if (job.status === JobStatus.Published) {
        void this.indexing.notifyJob(job, 'URL_DELETED');
      }
    } else if (action === AdminJobAction.Unhide) {
      if (job.status !== JobStatus.Paused) {
        throw new BadRequestException('Chỉ hiện lại được tin đang ẩn (tạm dừng).');
      }
      const canRestore = APPROVED.has(job.moderationStatus) || Boolean(job.publishedAt);
      if (!canRestore) {
        throw new BadRequestException('Tin chưa được duyệt — hãy đẩy lại hàng đợi kiểm duyệt.');
      }
      await this.prisma.job.update({
        where: { id: job.id },
        data: {
          status: JobStatus.Published,
          publishedAt: job.publishedAt ?? new Date(),
          updatedBy: admin.id,
          ...(cleanNote ? { moderationNote: cleanNote } : {}),
        },
      });
      await this.jobs.applyPublishSideEffects(job.id, correlationId);
    } else if (action === AdminJobAction.Close) {
      if (job.status !== JobStatus.Closed) {
        await this.setStatus(job.id, JobStatus.Closed, admin.id, cleanNote);
        if (job.status === JobStatus.Published) {
          void this.indexing.notifyJob(job, 'URL_DELETED');
        }
      }
    } else if (action === AdminJobAction.Requeue) {
      const wasPublic = job.status === JobStatus.Published;
      await this.prisma.job.update({
        where: { id: job.id },
        data: {
          status: JobStatus.Draft,
          moderationStatus: JobModerationStatus.Pending,
          updatedBy: admin.id,
          ...(cleanNote ? { moderationNote: cleanNote } : {}),
        },
      });
      await this.jobs.enqueueModeration(job.id, job.tenantId, correlationId);
      this.events.publish(
        createDomainEvent({
          name: DomainEvents.JobSubmittedForModeration,
          tenantId: job.tenantId,
          correlationId,
          payload: { jobId: job.id, code: job.code, title: job.title, requeued: true },
        }),
      );
      if (wasPublic) void this.indexing.notifyJob(job, 'URL_DELETED');
    } else if (action === AdminJobAction.Delete) {
      const wasPublic = job.status === JobStatus.Published;
      await this.prisma.job.update({
        where: { id: job.id },
        data: {
          isDeleted: true,
          deletedAt: new Date(),
          deletedBy: admin.id,
          status: JobStatus.Closed,
          updatedBy: admin.id,
          ...(cleanNote ? { moderationNote: cleanNote } : {}),
        },
      });
      if (wasPublic) void this.indexing.notifyJob(job, 'URL_DELETED');
      await this.audit.record({
        tenantId: admin.tenantId,
        actorId: admin.id,
        action: `job.admin.${action}`,
        entityType: 'job',
        entityId: job.id,
        after: { action, note: cleanNote ?? null, isDeleted: true },
        correlationId,
      });
      this.logger.log(`SuperAdmin delete job ${job.code}`);
      return this.toItem(job, new Map());
    } else {
      throw new BadRequestException('Thao tác không hợp lệ');
    }

    await this.audit.record({
      tenantId: admin.tenantId,
      actorId: admin.id,
      action: `job.admin.${action}`,
      entityType: 'job',
      entityId: job.id,
      after: { action, note: cleanNote ?? null },
      correlationId,
    });
    this.logger.log(`SuperAdmin ${action} job ${job.code}`);
    return this.reloadItem(job.id);
  }

  private async setStatus(
    jobId: string,
    status: JobStatus,
    adminId: string,
    note?: string,
  ): Promise<void> {
    await this.prisma.job.update({
      where: { id: jobId },
      data: { status, updatedBy: adminId, ...(note ? { moderationNote: note } : {}) },
    });
  }

  private async reloadItem(jobId: string): Promise<AdminJobListItem> {
    const row = await this.prisma.job.findFirst({
      where: { id: jobId },
      select: LIST_SELECT,
    });
    if (!row) throw new NotFoundException('Không tìm thấy tin tuyển dụng');
    const email = row.createdBy
      ? (
          await this.prisma.user.findUnique({
            where: { id: row.createdBy },
            select: { email: true },
          })
        )?.email ?? null
      : null;
    return this.toItem(row, new Map(row.createdBy ? [[row.createdBy, email ?? '']] : []));
  }

  private toItem(
    row: Prisma.JobGetPayload<{ select: typeof LIST_SELECT }>,
    emailById: Map<string, string>,
  ): AdminJobListItem {
    return {
      id: row.id,
      code: row.code,
      title: row.title,
      slug: row.slug,
      industry: row.industry,
      location: row.location,
      jobTrack: row.jobTrack,
      salaryMin: row.salaryMin,
      salaryMax: row.salaryMax,
      viewCount: row.viewCount,
      applicantCount: row._count?.applications ?? 0,
      packageName: row.jobPackage?.packageName ?? null,
      packageType: row.jobPackage?.packageType ?? null,
      packageExpiresAt: row.jobPackage?.expiresAt ? row.jobPackage.expiresAt.toISOString() : null,
      companyId: row.companyId,
      companyName: row.company?.name ?? '',
      companyTrustScore: row.company?.trustScore ?? 0,
      status: row.status as JobStatus,
      moderationStatus: row.moderationStatus as JobModerationStatus,
      aiRiskScore: row.aiRiskScore,
      aiReason: row.aiReason,
      createdAt: row.createdAt.toISOString(),
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      moderatedAt: row.moderatedAt ? row.moderatedAt.toISOString() : null,
      submittedByEmail: row.createdBy ? emailById.get(row.createdBy) ?? null : null,
    };
  }
}
