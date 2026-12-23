import type {
  AdminApplicationDetailView,
  AdminApplicationListPage,
  AdminApplicationListQuery,
  AdminApplicationNoteRequest,
  AdminRemindRecruiterRequest,
  AdminRemindRecruiterResponse,
} from '@industriallink/contracts';
import { apiRequest, asArray, withItems } from './api';

export async function fetchAdminApplications(
  params: AdminApplicationListQuery = {},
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
    await apiRequest<AdminApplicationListPage>(`/admin/applications${suffix}`),
  );
  return {
    ...page,
    companyBacklog: asArray(page?.companyBacklog),
    companies: asArray(page?.companies),
  };
}

export async function fetchAdminApplicationDetail(
  applicationId: string,
): Promise<AdminApplicationDetailView> {
  return apiRequest<AdminApplicationDetailView>(`/admin/applications/${applicationId}`);
}

export async function remindAdminApplicationRecruiter(
  applicationId: string,
  body: AdminRemindRecruiterRequest,
): Promise<AdminRemindRecruiterResponse> {
  return apiRequest<AdminRemindRecruiterResponse>(
    `/admin/applications/${applicationId}/remind`,
    {
      method: 'POST',
      body,
    },
  );
}

export async function remindAdminCompanyBacklog(
  companyId: string,
  body: AdminRemindRecruiterRequest,
): Promise<AdminRemindRecruiterResponse> {
  return apiRequest<AdminRemindRecruiterResponse>(
    `/admin/applications/companies/${companyId}/remind`,
    {
      method: 'POST',
      body,
    },
  );
}

export async function addAdminApplicationCskhNote(
  applicationId: string,
  body: AdminApplicationNoteRequest,
): Promise<AdminApplicationDetailView> {
  return apiRequest<AdminApplicationDetailView>(
    `/admin/applications/${applicationId}/note`,
    {
      method: 'POST',
      body,
    },
  );
}
