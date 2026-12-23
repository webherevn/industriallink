import type {
  AdminApplicationDetailView,
  AdminApplicationListPage,
  AdminApplicationListQuery,
  AdminApplicationNoteRequest,
  AdminApplicationSlaReport,
  AdminAutoSlaRunResult,
  AdminRemindRecruiterRequest,
  AdminRemindRecruiterResponse,
} from '@industriallink/contracts';
import { apiRequest, asArray, withItems } from './api';

export type ApplicationsPortalScope = 'admin' | 'crm';

function basePath(scope: ApplicationsPortalScope): string {
  return scope === 'crm' ? '/crm/applications' : '/admin/applications';
}

export async function fetchAdminApplications(
  params: AdminApplicationListQuery = {},
  scope: ApplicationsPortalScope = 'admin',
): Promise<AdminApplicationListPage> {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.sla && params.sla !== 'all') qs.set('sla', params.sla);
  if (params.companyId) qs.set('companyId', params.companyId);
  if (params.jobId) qs.set('jobId', params.jobId);
  if (params.days) qs.set('days', String(params.days));
  if (params.q) qs.set('q', params.q);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs}` : '';
  const page = withItems(
    await apiRequest<AdminApplicationListPage>(`${basePath(scope)}${suffix}`),
  );
  return {
    ...page,
    companyBacklog: asArray(page?.companyBacklog),
    companies: asArray(page?.companies),
  };
}

export async function fetchAdminApplicationDetail(
  applicationId: string,
  scope: ApplicationsPortalScope = 'admin',
): Promise<AdminApplicationDetailView> {
  return apiRequest<AdminApplicationDetailView>(`${basePath(scope)}/${applicationId}`);
}

export async function fetchAdminApplicationsSlaReport(
  days = 30,
  scope: ApplicationsPortalScope = 'admin',
): Promise<AdminApplicationSlaReport> {
  const res = await apiRequest<AdminApplicationSlaReport>(
    `${basePath(scope)}/sla-report?days=${days}`,
  );
  return { ...res, companies: asArray(res?.companies) };
}

export async function runAdminAutoSlaReminders(): Promise<AdminAutoSlaRunResult> {
  return apiRequest<AdminAutoSlaRunResult>('/admin/applications/auto-sla-remind', {
    method: 'POST',
    body: {},
  });
}

export async function remindAdminApplicationRecruiter(
  applicationId: string,
  body: AdminRemindRecruiterRequest,
  scope: ApplicationsPortalScope = 'admin',
): Promise<AdminRemindRecruiterResponse> {
  return apiRequest<AdminRemindRecruiterResponse>(
    `${basePath(scope)}/${applicationId}/remind`,
    {
      method: 'POST',
      body,
    },
  );
}

export async function remindAdminCompanyBacklog(
  companyId: string,
  body: AdminRemindRecruiterRequest,
  scope: ApplicationsPortalScope = 'admin',
): Promise<AdminRemindRecruiterResponse> {
  return apiRequest<AdminRemindRecruiterResponse>(
    `${basePath(scope)}/companies/${companyId}/remind`,
    {
      method: 'POST',
      body,
    },
  );
}

export async function addAdminApplicationCskhNote(
  applicationId: string,
  body: AdminApplicationNoteRequest,
  scope: ApplicationsPortalScope = 'admin',
): Promise<AdminApplicationDetailView> {
  return apiRequest<AdminApplicationDetailView>(`${basePath(scope)}/${applicationId}/note`, {
    method: 'POST',
    body,
  });
}
