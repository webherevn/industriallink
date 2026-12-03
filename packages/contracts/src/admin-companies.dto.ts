import type { CompanyRole, CompanyStatus, JobModerationStatus, JobStatus, UserStatus } from './enums';

export interface AdminCompanyListItem {
  id: string;
  code: string;
  slug: string | null;
  name: string;
  taxCode: string | null;
  industry: string | null;
  status: CompanyStatus;
  trustScore: number;
  verified: boolean;
  trustedEmployer: boolean;
  memberCount: number;
  jobCount: number;
  publishedJobCount: number;
  createdAt: string;
  /** Gói nền tảng đang bật. null = chưa gán. */
  platformPlanCode: string | null;
  platformPlanName: string | null;
  platformPlanEndsAt?: string | null;
  /** Gói Săn đang bật. null = chưa gán. */
  sourcingPlanCode: string | null;
  sourcingPlanName: string | null;
  sourcingPlanEndsAt?: string | null;
  /** Số dư Credit hiện tại của công ty. */
  creditBalance?: number;
  /** CTV giới thiệu (nếu có). */
  referredByCtvCode?: string | null;
  referredByCtvName?: string | null;
}

export interface AdminCompanyCounts {
  total: number;
  active: number;
  suspended: number;
  banned: number;
}

export interface AdminCompanyListPage {
  items: AdminCompanyListItem[];
  total: number;
  page: number;
  limit: number;
  counts: AdminCompanyCounts;
}

export interface AdminCompanyListQuery {
  status?: CompanyStatus;
  verification?: 'verified' | 'unverified' | 'missing_tax';
  planFilter?: 'paid' | 'free' | 'sourcing';
  sort?: 'newest' | 'trust_desc' | 'trust_asc' | 'jobs_desc';
  q?: string;
  page?: number;
  limit?: number;
}

export interface AdminCompanyMemberItem {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  roleInCompany: CompanyRole;
  userStatus: UserStatus | string;
  createdAt: string;
}

export interface AdminCompanyJobItem {
  id: string;
  code: string;
  title: string;
  status: JobStatus;
  moderationStatus: JobModerationStatus;
  publishedAt: string | null;
}

export interface AdminCompanyDetail extends AdminCompanyListItem {
  website: string | null;
  address: string | null;
  description: string | null;
  members: AdminCompanyMemberItem[];
  jobs: AdminCompanyJobItem[];
}

/** Cập nhật SuperAdmin. Trường bỏ trống = giữ nguyên. */
export interface UpdateAdminCompanyRequest {
  name?: string;
  taxCode?: string | null;
  industry?: string | null;
  website?: string | null;
  address?: string | null;
  status?: CompanyStatus;
  trustScore?: number;
  verified?: boolean;
  trustedEmployer?: boolean;
  note?: string;
}

export type AdminBulkCompanyAction = 'suspend' | 'activate' | 'ban' | 'delete';

export interface AdminBulkCompanyActionRequest {
  companyIds: string[];
  action: AdminBulkCompanyAction;
  note?: string;
}

export interface AdminBulkCompanyActionResult {
  total: number;
  succeeded: number;
  failed: number;
  errors: Array<{ companyId: string; message: string }>;
}
