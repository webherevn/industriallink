import { UserRole, UserStatus } from './enums';

export interface AdminUserView {
  id: string;
  code: string;
  email: string;
  displayName: string;
  role: UserRole;
  department: string | null;
  status: UserStatus | string;
  isVerified: boolean;
  mfaEnabled: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserDetailView extends AdminUserView {
  lastLoginIp: string | null;
  activeSessions: number;
  mfaMethod: string | null;
  phone: string | null;
  company: {
    id: string;
    code: string;
    name: string;
    roleInCompany: string;
    status: string;
    trustScore: number;
    jobCount: number;
    creditBalance: number;
  } | null;
  candidate: {
    id: string;
    code: string;
    profileCompletion: number;
    currentPosition: string | null;
    currentCity: string | null;
    applicationCount: number;
  } | null;
}

export interface AdminCreateUserRequest {
  email: string;
  password: string;
  displayName: string;
  role: UserRole;
}

export interface AdminUpdateUserRequest {
  displayName?: string;
  email?: string;
  role?: UserRole;
  status?: UserStatus;
  password?: string;
  /** Phòng ban trên bảng nhân sự. Bỏ trống thì xóa. */
  department?: string | null;
  /** Ghi chú / lý do nội bộ lưu vào Audit Log. */
  note?: string;
}

export type AdminBulkUserAction = 'lock' | 'unlock' | 'delete';

export interface AdminBulkUserActionRequest {
  userIds: string[];
  action: AdminBulkUserAction;
  note?: string;
}

export interface AdminBulkUserActionResult {
  total: number;
  succeeded: number;
  failed: number;
  errors: Array<{ userId: string; message: string }>;
}

export interface AdminRevokeSessionsResult {
  ok: true;
  revokedCount: number;
}

export interface AdminSystemResetPreviewView {
  superAdminCount: number;
  editorCount: number;
  salesStaffCount: number;
  recruiterUserCount: number;
  candidateUserCount: number;
  companyCount: number;
  jobCount: number;
  applicationCount: number;
  candidateProfileCount: number;
  billingOrderCount: number;
  crmLeadCount: number;
  crmDealCount: number;
  crmPartnerCount: number;
  analyticsHitCount: number;
  auditLogCount: number;
}

export interface AdminSystemResetRequest {
  confirmPhrase: string;
  password: string;
  keepEditors?: boolean;
  keepSalesStaff?: boolean;
  clearAnalyticsAndAudit?: boolean;
}

export interface AdminSystemResetResultView {
  ok: true;
  resetAt: string;
  keptUsersCount: number;
  deletedUsersCount: number;
  deletedCompaniesCount: number;
  deletedJobsCount: number;
  deletedCandidatesCount: number;
  deletedOrdersCount: number;
  deletedCrmLeadsCount: number;
}
