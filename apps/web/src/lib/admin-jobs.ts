import type {
  AdminJobActionRequest,
  AdminJobDetailView,
  AdminJobListItem,
  AdminJobListPage,
  AdminJobListQuery,
} from '@industriallink/contracts';
import { apiRequest, asArray, withItems } from './api';

export async function fetchAdminJobs(params: AdminJobListQuery = {}): Promise<AdminJobListPage> {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.moderationStatus) qs.set('moderationStatus', params.moderationStatus);
  if (params.companyId) qs.set('companyId', params.companyId);
  if (params.jobTrack) qs.set('jobTrack', params.jobTrack);
  if (params.sort) qs.set('sort', params.sort);
  if (params.q) qs.set('q', params.q);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs}` : '';
  const page = withItems(await apiRequest<AdminJobListPage>(`/admin/jobs${suffix}`));
  return { ...page, companies: asArray(page?.companies) };
}

export async function fetchAdminJobDetail(jobId: string): Promise<AdminJobDetailView> {
  return apiRequest<AdminJobDetailView>(`/admin/jobs/${jobId}`);
}

export async function actAdminJob(
  jobId: string,
  body: AdminJobActionRequest,
): Promise<AdminJobListItem> {
  return apiRequest<AdminJobListItem>(`/admin/jobs/${jobId}/action`, {
    method: 'POST',
    body,
  });
}
