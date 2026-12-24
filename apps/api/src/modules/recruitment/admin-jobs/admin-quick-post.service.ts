import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  CompanyStatus,
  JobModerationStatus,
  JobStatus,
  JobTrack,
  defaultDepartmentForTrack,
  jobPublicPath,
  mergeInferredIndustries,
  normalizeIndustry,
  normalizeJobSalesCriteria,
  normalizeJobTechnicalCriteria,
  type AdminQuickPostJobRequest,
  type AdminQuickPostJobResponse,
  type AdminQuickPostParseRequest,
  type AdminQuickPostParseResponse,
} from '@industriallink/contracts';
import type { Prisma } from '@prisma/client';
import { toVnCalendarDate } from '../../../shared/domain/vn-date.util';
import { AuditService } from '../../../shared/infrastructure/audit.service';
import { CodeGeneratorService } from '../../../shared/infrastructure/code-generator.service';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service';
import {
  allocateUniqueCompanySlug,
  allocateUniqueJobSlug,
} from '../../../shared/seo/unique-slug';
import type { AuthenticatedUser } from '../../../shared/security/security.types';
import { AiGatewayService } from '../../ai/ai-gateway.service';
import { JobService } from '../job.service';
import { AdminJobsService } from './admin-jobs.service';

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const VN_PHONE_RE = /(?:\+?84|0)(?:[\s.\-()]*\d){8,10}/g;

function extractContactsFromText(raw: string): {
  phones: string[];
  emails: string[];
  companyNameHint: string | null;
} {
  const emailMatches = raw.match(EMAIL_RE) ?? [];
  const emails = [...new Set(emailMatches.map((e) => e.trim().toLowerCase()))].slice(0, 5);

  const phoneMatches = raw.match(VN_PHONE_RE) ?? [];
  const phones: string[] = [];
  const seenDigits = new Set<string>();
  for (const m of phoneMatches) {
    const digits = m.replace(/\D/g, '');
    const normalized = digits.startsWith('84') ? `0${digits.slice(2)}` : digits;
    if (normalized.length >= 9 && normalized.length <= 11 && !seenDigits.has(normalized)) {
      seenDigits.add(normalized);
      phones.push(normalized);
    }
  }

  let companyNameHint: string | null = null;
  const companyRe =
    /(?:công\s*ty|cty)\s+(?:tnhh|cổ\s*phần|cp|tập\s*đoàn|tm|sx|kỹ\s*thuật|thiết\s*bị|công\s*nghiệp)?[^\n,.]{3,90}/i;
  const m = companyRe.exec(raw);
  if (m) {
    companyNameHint = m[0].replace(/\s+/g, ' ').trim();
  }

  return { phones: phones.slice(0, 5), emails, companyNameHint };
}

/**
 * Loại bỏ SĐT, Zalo, Email và dòng kêu gọi gửi CV qua email/Zalo khỏi nội dung JD công khai
 * để tuân thủ quy tắc ẩn thông tin liên hệ của inLink và giữ ứng viên nộp qua hệ thống.
 */
function stripPublicContactInfo(raw: string | null | undefined): string {
  if (!raw) return '';
  const cleanedLines = raw
    .split(/\r?\n/)
    .map((line) => {
      const stripped = line
        .replace(EMAIL_RE, '')
        .replace(VN_PHONE_RE, '')
        .replace(/\b(?:zalo|hotline|sđt|sdt|điện\s*thoại|tel|mobile|phone)\s*[:：\-]?\s*$/gi, '')
        .trim();
      if (
        !stripped ||
        /^(?:liên\s*hệ|ứng\s*tuyển|gửi\s*cv|nộp\s*cv|ib|inbox|zalo|email|sđt|sdt)\s*[:：\-.,!]*$/i.test(
          stripped,
        )
      ) {
        return '';
      }
      return stripped;
    })
    .filter(Boolean);
  return cleanedLines.join('\n').trim();
}

@Injectable()
export class AdminQuickPostService {
  private readonly logger = new Logger(AdminQuickPostService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiGatewayService,
    private readonly codeGen: CodeGeneratorService,
    private readonly jobs: JobService,
    private readonly adminJobs: AdminJobsService,
    private readonly audit: AuditService,
  ) {}

  async parseFacebookPost(
    input: AdminQuickPostParseRequest,
  ): Promise<AdminQuickPostParseResponse> {
    const rawText = input.text.trim();
    if (rawText.length < 20) {
      throw new BadRequestException('Nội dung bài tuyển dụng quá ngắn (tối thiểu 20 ký tự)');
    }

    const extractedContact = extractContactsFromText(rawText);
    const track = input.track === 'technical' ? JobTrack.Technical : JobTrack.Sales;
    const draft = await this.ai.parseJobDescription({
      fileName: 'facebook-quick-post.txt',
      text: rawText,
      track,
    });

    // Làm sạch thông tin liên hệ khỏi phần nội dung hiển thị công khai
    draft.description = stripPublicContactInfo(draft.description);
    draft.requirements = stripPublicContactInfo(draft.requirements);
    draft.benefits = stripPublicContactInfo(draft.benefits);

    return {
      track: input.track,
      draft,
      extractedContact,
    };
  }

  async createQuickPost(
    admin: AuthenticatedUser,
    input: AdminQuickPostJobRequest,
    correlationId: string,
  ): Promise<AdminQuickPostJobResponse> {
    if (!input.companyId && !input.newCompany?.name?.trim()) {
      throw new BadRequestException('Cần chọn công ty có sẵn hoặc nhập tên công ty mới');
    }

    const jobTitle = input.job?.title?.trim();
    const jobDesc = stripPublicContactInfo(input.job?.description);
    if (!jobTitle) {
      throw new BadRequestException('Thiếu tiêu đề tin tuyển dụng');
    }
    if (!jobDesc) {
      throw new BadRequestException('Thiếu mô tả công việc');
    }

    const isTechnical = input.jobTrack === 'technical';
    const track = isTechnical ? JobTrack.Technical : JobTrack.Sales;
    const salesCriteria = !isTechnical
      ? normalizeJobSalesCriteria(input.job.salesCriteria)
      : null;
    const technicalCriteria = isTechnical
      ? normalizeJobTechnicalCriteria(input.job.technicalCriteria)
      : null;

    const products = isTechnical
      ? (technicalCriteria?.equipmentSystems ?? [])
      : (salesCriteria?.productsSold ?? []);
    const rawIndustries = input.job.industry
      ? [input.job.industry]
      : isTechnical
        ? (technicalCriteria?.industries ?? [])
        : (salesCriteria?.industries ?? []);
    const inferredIndustries = mergeInferredIndustries(rawIndustries, products);
    const primaryIndustry =
      normalizeIndustry(inferredIndustries[0] ?? input.job.industry ?? null) ??
      inferredIndustries[0] ??
      null;

    // 1. Resolve hoặc tạo nhanh công ty (không tạo User giả, giữ members = [] để bàn giao sau)
    let companyId = input.companyId;
    let companyCode = '';
    let companyName = '';
    let isNewCompany = false;
    let unclaimed = false;
    let contactPhone: string | null = null;
    let contactEmail: string | null = null;

    if (companyId) {
      const existingCompany = await this.prisma.company.findFirst({
        where: { id: companyId, isDeleted: false },
        select: {
          id: true,
          code: true,
          name: true,
          profile: true,
          _count: { select: { members: true } },
        },
      });
      if (!existingCompany) {
        throw new NotFoundException('Không tìm thấy công ty đã chọn');
      }
      companyCode = existingCompany.code;
      companyName = existingCompany.name;
      unclaimed = existingCompany._count.members === 0;
      const prof = (existingCompany.profile ?? {}) as Record<string, unknown>;
      contactPhone = typeof prof.contactPhone === 'string' ? prof.contactPhone : null;
      contactEmail = typeof prof.contactEmail === 'string' ? prof.contactEmail : null;
    } else {
      const nc = input.newCompany!;
      const cleanName = nc.name.trim();
      const code = await this.codeGen.next('COM');
      const slug = await allocateUniqueCompanySlug(this.prisma, cleanName);
      contactPhone = nc.contactPhone?.trim() || null;
      contactEmail = nc.contactEmail?.trim().toLowerCase() || null;

      const profileJson: Record<string, unknown> = {
        createdByAdminQuickPost: true,
        ...(contactPhone ? { contactPhone } : {}),
        ...(contactEmail ? { contactEmail } : {}),
        ...(nc.hrName?.trim() ? { hrName: nc.hrName.trim() } : {}),
        ...(nc.sourceNote?.trim() ? { sourceNote: nc.sourceNote.trim() } : {}),
      };

      const createdCompany = await this.prisma.company.create({
        data: {
          code,
          slug,
          tenantId: admin.tenantId,
          name: cleanName,
          industry: normalizeIndustry(nc.industry) ?? primaryIndustry,
          address: nc.address?.trim() || null,
          status: CompanyStatus.Active,
          profile: profileJson as Prisma.InputJsonValue,
          createdBy: admin.id,
          updatedBy: admin.id,
        },
        select: { id: true, code: true, name: true },
      });

      companyId = createdCompany.id;
      companyCode = createdCompany.code;
      companyName = createdCompany.name;
      isNewCompany = true;
      unclaimed = true;

      await this.audit.record({
        tenantId: admin.tenantId,
        actorId: admin.id,
        action: 'company.admin.quick_create',
        entityType: 'company',
        entityId: createdCompany.id,
        after: {
          code: createdCompany.code,
          name: createdCompany.name,
          contactPhone,
          contactEmail,
          sourceNote: nc.sourceNote?.trim() || input.sourceNote?.trim() || null,
        },
        correlationId,
      });
    }

    // 2. Tạo tin tuyển dụng & công khai ngay nếu publishImmediately !== false
    const now = new Date();
    const deadlineDays = Math.min(Math.max(input.deadlineDays ?? 20, 3), 90);
    let deadline: Date;
    if (input.job.deadline) {
      const parsed = new Date(input.job.deadline);
      deadline = Number.isNaN(parsed.getTime())
        ? new Date(toVnCalendarDate(now).getTime() + deadlineDays * 86_400_000)
        : parsed;
    } else {
      deadline = new Date(toVnCalendarDate(now).getTime() + deadlineDays * 86_400_000);
    }

    const jobCode = await this.codeGen.next('JOB');
    const slug = await allocateUniqueJobSlug(this.prisma, jobTitle, undefined, {
      code: jobCode,
      industry: primaryIndustry,
      location: input.job.location ?? null,
      companyName,
    });

    const publishImmediately = input.publishImmediately !== false;
    const reqClean = stripPublicContactInfo(input.job.requirements);
    const benClean = stripPublicContactInfo(input.job.benefits);
    const skillList = (input.job.skills ?? [])
      .map((s) => (typeof s === 'string' ? s : s?.name ?? '').trim())
      .filter(Boolean)
      .slice(0, 20);

    const createdJob = await this.prisma.job.create({
      data: {
        code: jobCode,
        slug,
        tenantId: admin.tenantId,
        companyId,
        title: jobTitle,
        description: jobDesc,
        requirements: reqClean || null,
        benefits: benClean || null,
        industry: primaryIndustry,
        subIndustry: input.job.subIndustry?.trim() || null,
        department: input.job.department?.trim() || defaultDepartmentForTrack(track),
        jobLevel: input.job.jobLevel ?? null,
        employmentType: input.job.employmentType ?? null,
        location: input.job.location?.trim() || null,
        headcount: input.job.headcount ?? 1,
        deadline,
        experienceBand: input.job.experienceBand ?? null,
        salaryMin: input.job.salaryMin ?? null,
        salaryMax: input.job.salaryMax ?? null,
        jobTrack: track,
        salesCriteria: salesCriteria ? (salesCriteria as unknown as Prisma.InputJsonValue) : undefined,
        technicalCriteria: technicalCriteria
          ? (technicalCriteria as unknown as Prisma.InputJsonValue)
          : undefined,
        status: publishImmediately ? JobStatus.Published : JobStatus.Draft,
        moderationStatus: publishImmediately
          ? JobModerationStatus.ApprovedManual
          : JobModerationStatus.Draft,
        moderationNote: input.sourceNote?.trim()
          ? `Đăng hộ bởi SuperAdmin (${input.sourceNote.trim()})`
          : 'Đăng hộ bởi SuperAdmin',
        publishedAt: publishImmediately ? now : null,
        moderatedAt: publishImmediately ? now : null,
        moderatedBy: publishImmediately ? admin.id : null,
        createdBy: admin.id,
        updatedBy: admin.id,
        ...(skillList.length > 0
          ? {
              skills: {
                create: skillList.map((name) => ({ name })),
              },
            }
          : {}),
      },
      select: { id: true, code: true, slug: true },
    });

    if (publishImmediately) {
      await this.jobs.applyPublishSideEffects(createdJob.id, correlationId);
    }

    await this.audit.record({
      tenantId: admin.tenantId,
      actorId: admin.id,
      action: 'job.admin.quick_post',
      entityType: 'job',
      entityId: createdJob.id,
      after: {
        code: createdJob.code,
        companyId,
        companyName,
        isNewCompany,
        publishImmediately,
        sourceNote: input.sourceNote?.trim() || null,
      },
      correlationId,
    });

    this.logger.log(
      `SuperAdmin quickPost job ${createdJob.code} for company ${companyCode} (newCompany=${isNewCompany}, published=${publishImmediately})`,
    );

    const detail = await this.adminJobs.getDetail(createdJob.id);
    return {
      job: detail,
      company: {
        id: companyId,
        code: companyCode,
        name: companyName,
        isNew: isNewCompany,
        unclaimed,
        contactPhone,
        contactEmail,
      },
      publicPath: jobPublicPath({ id: createdJob.id, slug: createdJob.slug }),
    };
  }
}
