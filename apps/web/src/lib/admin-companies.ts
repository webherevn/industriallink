import type {
  AdminBulkCompanyActionRequest,
  AdminBulkCompanyActionResult,
  AdminCompanyDetail,
  AdminCompanyListPage,
  AdminCompanyListQuery,
  AdminHandoverCompanyRequest,
  AdminHandoverCompanyResponse,
  AdminVerificationQueueItem,
  ReviewCompanyVerificationRequest,
  UpdateAdminCompanyRequest,
} from '@industriallink/contracts';
import { apiRequest, asArray, getApiBase, tokenStore, withItems } from './api';

export async function fetchAdminCompanies(
  params: AdminCompanyListQuery = {},
): Promise<AdminCompanyListPage> {
  const qs = new URLSearchParams();
  if (params.status) qs.set('status', params.status);
  if (params.verification) qs.set('verification', params.verification);
  if (params.planFilter) qs.set('planFilter', params.planFilter);
  if (params.ownership) qs.set('ownership', params.ownership);
  if (params.sort) qs.set('sort', params.sort);
  if (params.q) qs.set('q', params.q);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  const suffix = qs.toString() ? `?${qs}` : '';
  return withItems(await apiRequest<AdminCompanyListPage>(`/admin/companies${suffix}`));
}

export async function fetchAdminCompany(id: string): Promise<AdminCompanyDetail> {
  const data = await apiRequest<AdminCompanyDetail>(`/admin/companies/${id}`);
  return {
    ...data,
    members: asArray(data?.members),
    jobs: asArray(data?.jobs),
  };
}

export async function fetchVerificationQueue(
  status: 'pending' | 'approved' | 'rejected' | 'all' = 'pending',
): Promise<AdminVerificationQueueItem[]> {
  return asArray(await apiRequest(`/admin/companies/verification?status=${status}`));
}

export async function reviewCompanyVerification(
  id: string,
  body: ReviewCompanyVerificationRequest,
): Promise<AdminVerificationQueueItem> {
  return apiRequest(`/admin/companies/${id}/verification`, { method: 'POST', body });
}

export async function updateAdminCompany(
  id: string,
  body: UpdateAdminCompanyRequest,
): Promise<AdminCompanyDetail> {
  return apiRequest<AdminCompanyDetail>(`/admin/companies/${id}`, { method: 'PATCH', body });
}

export async function deleteAdminCompany(id: string, note?: string): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>(`/admin/companies/${id}`, {
    method: 'DELETE',
    body: note?.trim() ? { note: note.trim() } : {},
  });
}

export async function bulkActAdminCompanies(
  body: AdminBulkCompanyActionRequest,
): Promise<AdminBulkCompanyActionResult> {
  return apiRequest<AdminBulkCompanyActionResult>('/admin/companies/bulk-action', {
    method: 'POST',
    body,
  });
}

export async function handoverAdminCompany(
  companyId: string,
  body: AdminHandoverCompanyRequest,
): Promise<AdminHandoverCompanyResponse> {
  return apiRequest<AdminHandoverCompanyResponse>(`/admin/companies/${companyId}/handover`, {
    method: 'POST',
    body,
  });
}

/** SuperAdmin tải file Giấy phép ĐKKD riêng tư (Bearer) → blob URL. */
export async function fetchAdminCompanyLicenseObjectUrl(
  companyId: string,
): Promise<string | null> {
  const token = tokenStore.get();
  if (!token) return null;
  const res = await fetch(`${getApiBase()}/admin/companies/${companyId}/verification/license`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
