import type { ApplicationStatus } from './enums';

export type AdminApplicationSlaFilter = 'all' | 'pending' | 'overdue_24h' | 'overdue_72h';

export interface AdminApplicationCounts {
  total: number;
  applied: number;
  overdue24h: number;
  overdue72h: number;
  screening: number;
  interview: number;
  offer: number;
  hired: number;
  rejected: number;
  withdrawn: number;
  responseRatePct: number;
}

export interface AdminApplicationRecruiterContact {
  userId: string;
  displayName: string;
  email: string;
  roleInCompany: string;
}

export interface AdminApplicationListItem {
  id: string;
  code: string;
  status: ApplicationStatus;
  matchScore: number | null;
  createdAt: string;
  updatedAt: string;
  /** Số giờ kể từ lúc ứng viên nộp hồ sơ. */
  ageHours: number;
  /** Đang ở trạng thái applied và quá 24h / 72h chưa xử lý. */
  slaLevel: 'ok' | 'warn_24h' | 'critical_72h';

  candidateId: string;
  candidateCode: string;
  candidateName: string;
  candidateEmail: string | null;
  candidatePhone: string | null;
  candidatePosition: string | null;
  hasResume: boolean;

  jobId: string;
  jobCode: string;
  jobTitle: string;
  jobSlug: string | null;
  jobPackageName: string | null;

  companyId: string;
  companyCode: string;
  companyName: string;
  companyContactPhone: string | null;
  companyContactEmail: string | null;

  /** Lịch sử CSKH nhắc NTD cho hồ sơ này. */
  reminderCount: number;
  lastRemindedAt: string | null;
  cskhNoteCount: number;
}

export interface AdminApplicationCompanySummary {
  companyId: string;
  companyCode: string;
  companyName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  contacts: AdminApplicationRecruiterContact[];
  pendingCount: number;
  overdue24hCount: number;
  overdue72hCount: number;
  totalApplications: number;
  oldestPendingAt: string | null;
  oldestPendingHours: number;
  lastRemindedAt: string | null;
  reminderCount: number;
  sampleJobs: { jobId: string; jobTitle: string; pendingCount: number }[];
}

export interface AdminApplicationListQuery {
  status?: ApplicationStatus;
  sla?: AdminApplicationSlaFilter;
  companyId?: string;
  jobId?: string;
  days?: number;
  q?: string;
  page?: number;
  limit?: number;
}

export interface AdminApplicationListPage {
  items: AdminApplicationListItem[];
  total: number;
  page: number;
  limit: number;
  counts: AdminApplicationCounts;
  companyBacklog: AdminApplicationCompanySummary[];
  companies: { id: string; name: string }[];
}

export interface AdminApplicationCskhLog {
  id: string;
  action: 'remind' | 'note';
  actorName: string;
  createdAt: string;
  message: string;
  recipients?: string[];
  emailSent?: number;
}

export interface AdminApplicationDetailView extends AdminApplicationListItem {
  coverLetter: string | null;
  resumes: {
    id: string;
    fileName: string;
    createdAt: string;
  }[];
  recruiterContacts: AdminApplicationRecruiterContact[];
  timeline: {
    id: string;
    type: string;
    title: string;
    description: string | null;
    occurredAt: string;
  }[];
  cskhLogs: AdminApplicationCskhLog[];
}

export interface AdminRemindRecruiterRequest {
  message?: string;
  sendEmail?: boolean;
  sendInApp?: boolean;
}

export interface AdminRemindRecruiterResponse {
  notifiedUsers: number;
  emailsSent: number;
  emailsFailed: number;
  recipients: string[];
  remindedAt: string;
}

export interface AdminApplicationNoteRequest {
  note: string;
}

export interface AdminApplicationSlaCompanyMetric {
  companyId: string;
  companyCode: string;
  companyName: string;
  planCode: string;
  planName: string;
  isPaidPlan: boolean;
  contactPhone: string | null;
  contactEmail: string | null;
  totalApplications: number;
  respondedCount: number;
  pendingCount: number;
  overdue24hCount: number;
  overdue72hCount: number;
  responseRatePct: number;
  avgResponseHours: number | null;
  paidChurnRisk: boolean;
  lastRemindedAt: string | null;
}

export interface AdminApplicationSlaReport {
  days: number;
  totalApplications: number;
  respondedApplications: number;
  responseRatePct: number;
  avgResponseHours: number | null;
  paidCompaniesAtRisk: number;
  companies: AdminApplicationSlaCompanyMetric[];
}

export interface AdminAutoSlaRunResult {
  scannedCompanies: number;
  remindedCompanies: number;
  skippedRecentlyReminded: number;
  totalPendingApps: number;
  emailsSent: number;
  notifiedUsers: number;
  executedAt: string;
}

