import type {
  AdminBulkUserActionRequest,
  AdminBulkUserActionResult,
  AdminCreateUserRequest,
  AdminRevokeSessionsResult,
  AdminSystemResetPreviewView,
  AdminSystemResetRequest,
  AdminSystemResetResultView,
  AdminUpdateUserRequest,
  AdminUserDetailView,
  AdminUserView,
} from '@industriallink/contracts';
import { apiRequest, asArray } from './api';

export async function listAdminUsers(): Promise<AdminUserView[]> {
  return asArray(await apiRequest('/admin/users'));
}

export async function fetchAdminUserDetail(id: string): Promise<AdminUserDetailView> {
  return apiRequest(`/admin/users/${id}`);
}

export async function createAdminUser(body: AdminCreateUserRequest): Promise<AdminUserView> {
  return apiRequest('/admin/users', { method: 'POST', body });
}

export async function updateAdminUser(
  id: string,
  body: AdminUpdateUserRequest,
): Promise<AdminUserView> {
  return apiRequest(`/admin/users/${id}`, { method: 'PATCH', body });
}

export async function deleteAdminUser(id: string, note?: string): Promise<{ ok: true }> {
  return apiRequest(`/admin/users/${id}`, {
    method: 'DELETE',
    body: note?.trim() ? { note: note.trim() } : {},
  });
}

export async function revokeAdminUserSessions(
  id: string,
  note?: string,
): Promise<AdminRevokeSessionsResult> {
  return apiRequest(`/admin/users/${id}/revoke-sessions`, {
    method: 'POST',
    body: note?.trim() ? { note: note.trim() } : {},
  });
}

export async function disableAdminUserMfa(id: string, note?: string): Promise<AdminUserView> {
  return apiRequest(`/admin/users/${id}/disable-mfa`, {
    method: 'POST',
    body: note?.trim() ? { note: note.trim() } : {},
  });
}

export async function verifyAdminUser(id: string, note?: string): Promise<AdminUserView> {
  return apiRequest(`/admin/users/${id}/verify`, {
    method: 'POST',
    body: note?.trim() ? { note: note.trim() } : {},
  });
}

export async function bulkActAdminUsers(
  body: AdminBulkUserActionRequest,
): Promise<AdminBulkUserActionResult> {
  return apiRequest('/admin/users/bulk-action', { method: 'POST', body });
}

export async function fetchSystemResetPreview(): Promise<AdminSystemResetPreviewView> {
  return apiRequest('/admin/users/system-reset/preview');
}

export async function executeSystemReset(
  body: AdminSystemResetRequest,
): Promise<AdminSystemResetResultView> {
  return apiRequest('/admin/users/system-reset', { method: 'POST', body });
}
