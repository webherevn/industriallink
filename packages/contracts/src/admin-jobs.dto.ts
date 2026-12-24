import type { AdminJobAction, JobModerationStatus, JobStatus } from './enums';
import type { ParsedSalesJobDraft } from './jd-sales-matching';
import type { ParsedTechnicalJobDraft } from './jd-technical-matching';
import type { CreateJobRequest } from './job.dto';

/** Một dòng trên console SuperAdmin /admin/jobs. */
export interface AdminJobListItem {
  id: string;
  code: string;
  title: string;
  slug: string | null;
  industry: string | null;
  location: string | null;
  jobTrack: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  viewCount: number;
  applicantCount: number;
  packageName: string | null;
  packageType: string | null;
  packageExpiresAt: string | null;
  companyId: string;
  companyName: string;
  companyTrustScore: number;
  status: JobStatus;
  moderationStatus: JobModerationStatus;
  aiRiskScore: number | null;
  aiReason: string | null;
  createdAt: string;
  publishedAt: string | null;
  moderatedAt: string | null;
  submittedByEmail: string | null;
}

export interface AdminJobDetailView extends AdminJobListItem {
  description: string;
  requirements: string | null;
  benefits: string | null;
  experienceBand: string | null;
  employmentType: string | null;
  headcount: number | null;
  deadline: string | null;
  moderationNote: string | null;
}

export interface AdminJobCompanyOption {
  id: string;
  name: string;
}

export interface AdminJobCounts {
  total: number;
  draft: number;
  published: number;
  paused: number;
  closed: number;
  pending: number;
  needsManualReview: number;
}

export interface AdminJobListPage {
  items: AdminJobListItem[];
  total: number;
  page: number;
  limit: number;
  counts: AdminJobCounts;
  companies: AdminJobCompanyOption[];
}

export interface AdminJobListQuery {
  status?: JobStatus;
  moderationStatus?: JobModerationStatus;
  companyId?: string;
  jobTrack?: 'sales' | 'technical';
  sort?: 'newest' | 'risk_desc' | 'applicants_desc' | 'applicants_asc';
  q?: string;
  page?: number;
  limit?: number;
}

export interface AdminJobActionRequest {
  action: AdminJobAction;
  note?: string;
}

export interface AdminUpdateJobRequest {
  title?: string;
  location?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  deadline?: string | null;
  description?: string;
  requirements?: string | null;
  benefits?: string | null;
  note?: string;
}

export interface AdminExtendJobRequest {
  extendDays?: number;
  boostTop?: boolean;
  note?: string;
}

export interface AdminBulkJobActionRequest {
  jobIds: string[];
  action: AdminJobAction;
  note?: string;
}

export interface AdminBulkJobActionResult {
  total: number;
  succeeded: number;
  failed: number;
  errors: Array<{ jobId: string; message: string }>;
}

export interface AdminQuickPostParseRequest {
  text: string;
  track: 'sales' | 'technical';
}

export interface AdminQuickPostParseResponse {
  track: 'sales' | 'technical';
  draft: ParsedSalesJobDraft | ParsedTechnicalJobDraft;
  extractedContact: {
    phones: string[];
    emails: string[];
    companyNameHint: string | null;
  };
}

export interface AdminQuickPostNewCompanyInput {
  name: string;
  industry?: string;
  address?: string;
  contactPhone?: string;
  contactEmail?: string;
  hrName?: string;
  sourceNote?: string;
}

export interface AdminQuickPostJobRequest {
  companyId?: string;
  newCompany?: AdminQuickPostNewCompanyInput;
  jobTrack: 'sales' | 'technical';
  job: CreateJobRequest;
  /** Mặc định true: tự duyệt & công khai ngay vì SuperAdmin đăng hộ. */
  publishImmediately?: boolean;
  /** Số ngày hạn nộp mặc định nếu job.deadline trống (mặc định 20 ngày). */
  deadlineDays?: number;
  sourceNote?: string;
}

export interface AdminQuickPostJobResponse {
  job: AdminJobDetailView;
  company: {
    id: string;
    code: string;
    name: string;
    isNew: boolean;
    unclaimed: boolean;
    contactPhone: string | null;
    contactEmail: string | null;
  };
  publicPath: string;
}
