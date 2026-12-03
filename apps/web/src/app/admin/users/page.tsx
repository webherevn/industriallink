'use client';

import type {
  AdminBulkUserAction,
  AdminUpdateUserRequest,
  AdminUserDetailView,
  AdminUserView,
} from '@industriallink/contracts';
import { isSalesStaff, UserRole, UserStatus } from '@industriallink/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  BadgeCheck,
  Briefcase,
  Building2,
  Coins,
  Download,
  Eye,
  KeyRound,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Save,
  Search,
  Shield,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { Button, Field, Input, Select } from '@/components/ui';
import { ApiError } from '@/lib/api';
import {
  bulkActAdminUsers,
  createAdminUser,
  deleteAdminUser,
  disableAdminUserMfa,
  fetchAdminUserDetail,
  listAdminUsers,
  revokeAdminUserSessions,
  updateAdminUser,
  verifyAdminUser,
} from '@/lib/admin-users';
import { fetchMe } from '@/lib/auth';
import { goToCrmApp } from '@/lib/hosts';

const ROLE_OPTIONS: { value: UserRole; label: string; hint: string }[] = [
  { value: UserRole.SuperAdmin, label: 'Superadmin', hint: 'Toàn quyền nền tảng' },
  { value: UserRole.Editor, label: 'Biên tập viên', hint: 'CMS · viết bài · SEO' },
  { value: UserRole.Sales, label: 'Nhân viên kinh doanh', hint: 'CRM · hồ sơ của mình' },
  { value: UserRole.SalesManager, label: 'Trưởng phòng kinh doanh', hint: 'CRM · cả đội · không vào SuperAdmin' },
  { value: UserRole.CompanyAdmin, label: 'Admin công ty', hint: 'Quản trị NTD' },
  { value: UserRole.HiringManager, label: 'Hiring manager', hint: 'Tuyển dụng nội bộ' },
  { value: UserRole.Recruiter, label: 'Nhà tuyển dụng', hint: 'Đăng JD & inbox' },
  { value: UserRole.Candidate, label: 'Ứng viên', hint: 'Tìm việc & CV' },
];

const STATUS_OPTIONS: { value: UserStatus; label: string }[] = [
  { value: UserStatus.Active, label: 'Hoạt động' },
  { value: UserStatus.Verified, label: 'Đã xác minh' },
  { value: UserStatus.Created, label: 'Mới tạo' },
  { value: UserStatus.Locked, label: 'Đã khoá' },
];

function roleLabel(role: UserRole | string) {
  return ROLE_OPTIONS.find((o) => o.value === role)?.label ?? role;
}

function statusLabel(status: string) {
  return STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status;
}

function roleBadgeClass(role: string) {
  switch (role) {
    case UserRole.SuperAdmin:
      return 'bg-brand-600 text-white';
    case UserRole.Editor:
      return 'bg-violet-50 text-violet-800 ring-1 ring-violet-100';
    case UserRole.Sales:
      return 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-100';
    case UserRole.SalesManager:
      return 'bg-[#072348] text-white';
    case UserRole.CompanyAdmin:
      return 'bg-brand-100 text-brand-800';
    case UserRole.HiringManager:
      return 'bg-sky-50 text-sky-800 ring-1 ring-sky-100';
    case UserRole.Recruiter:
      return 'bg-accent-50 text-accent-800 ring-1 ring-accent-100';
    default:
      return 'bg-slate-100 text-slate-700';
  }
}

function statusBadgeClass(status: string) {
  switch (status) {
    case UserStatus.Active:
    case UserStatus.Verified:
      return 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100';
    case UserStatus.Locked:
      return 'bg-rose-50 text-rose-700 ring-1 ring-rose-100';
    default:
      return 'bg-amber-50 text-amber-800 ring-1 ring-amber-100';
  }
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

function formatDateShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return 'Chưa đăng nhập';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

type SortKey = 'newest' | 'last_login' | 'name_asc';
type GroupTab = 'all' | 'recruiters' | 'candidates' | 'internal' | 'locked';

const RECRUITER_ROLES = new Set<string>([
  UserRole.Recruiter,
  UserRole.CompanyAdmin,
  UserRole.HiringManager,
]);
const INTERNAL_ROLES = new Set<string>([
  UserRole.SuperAdmin,
  UserRole.Editor,
  UserRole.Sales,
  UserRole.SalesManager,
]);

type PendingSensitiveAction =
  | {
      kind: 'role';
      user: AdminUserView;
      nextRole: UserRole;
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'navy' | 'danger';
    }
  | {
      kind: 'status';
      user: AdminUserView;
      nextStatus: UserStatus;
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'navy' | 'danger';
    }
  | {
      kind: 'delete';
      user: AdminUserView;
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'danger';
    }
  | {
      kind: 'disable_mfa';
      user: AdminUserView;
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'danger';
    }
  | {
      kind: 'bulk';
      action: AdminBulkUserAction;
      userIds: string[];
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'navy' | 'danger';
    };

export default function AdminUsersPage() {
  const qc = useQueryClient();
  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: fetchMe,
  });
  const { data = [], isLoading } = useQuery({
    queryKey: ['admin-users'],
    queryFn: listAdminUsers,
  });

  const [query, setQuery] = useState('');
  const [groupTab, setGroupTab] = useState<GroupTab>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | UserStatus>('all');
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [createOpen, setCreateOpen] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<UserRole>(UserRole.Recruiter);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const [pwUser, setPwUser] = useState<AdminUserView | null>(null);
  const [pwValue, setPwValue] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);

  // User Detail & Quick Edit Drawer
  const [detailUserId, setDetailUserId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'profile' | 'edit'>('profile');
  const [editDraft, setEditDraft] = useState<{
    displayName: string;
    email: string;
    note: string;
  } | null>(null);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerNotice, setDrawerNotice] = useState<string | null>(null);

  // Confirm modal for sensitive actions (SuperAdmin role change / Lock / Soft Delete)
  const [pendingAction, setPendingAction] = useState<PendingSensitiveAction | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['admin-user-detail', detailUserId],
    queryFn: () => fetchAdminUserDetail(detailUserId!),
    enabled: Boolean(detailUserId),
  });

  const stats = useMemo(() => {
    const total = data.length;
    const active = data.filter(
      (u) => u.status === UserStatus.Active || u.status === UserStatus.Verified,
    ).length;
    const locked = data.filter((u) => u.status === UserStatus.Locked).length;
    const admins = data.filter((u) => u.role === UserRole.SuperAdmin).length;
    return { total, active, locked, admins };
  }, [data]);

  const groupCounts = useMemo(
    () => ({
      all: data.length,
      recruiters: data.filter((u) => RECRUITER_ROLES.has(u.role)).length,
      candidates: data.filter((u) => u.role === UserRole.Candidate).length,
      internal: data.filter((u) => INTERNAL_ROLES.has(u.role)).length,
      locked: data.filter((u) => u.status === UserStatus.Locked).length,
    }),
    [data],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data.filter((u) => {
      if (groupTab === 'recruiters' && !RECRUITER_ROLES.has(u.role)) return false;
      if (groupTab === 'candidates' && u.role !== UserRole.Candidate) return false;
      if (groupTab === 'internal' && !INTERNAL_ROLES.has(u.role)) return false;
      if (groupTab === 'locked' && u.status !== UserStatus.Locked) return false;
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.code?.toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    if (sortBy === 'last_login') {
      sorted.sort((a, b) => {
        const ta = a.lastLoginAt ? new Date(a.lastLoginAt).getTime() : 0;
        const tb = b.lastLoginAt ? new Date(b.lastLoginAt).getTime() : 0;
        return tb - ta;
      });
    } else if (sortBy === 'name_asc') {
      sorted.sort((a, b) => a.displayName.localeCompare(b.displayName, 'vi'));
    } else {
      sorted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return sorted;
  }, [data, query, groupTab, roleFilter, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage],
  );

  const selectableVisibleIds = useMemo(
    () => paginated.filter((u) => u.id !== me?.id).map((u) => u.id),
    [paginated, me?.id],
  );
  const allVisibleSelected =
    selectableVisibleIds.length > 0 &&
    selectableVisibleIds.every((id) => selectedIds.includes(id));

  function toggleRow(id: string) {
    if (id === me?.id) return;
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !selectableVisibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...selectableVisibleIds])]);
    }
  }

  useEffect(() => {
    setPage(1);
  }, [query, groupTab, roleFilter, statusFilter, sortBy]);

  function openDetail(userId: string, tab: 'profile' | 'edit' = 'profile') {
    setDrawerError(null);
    setDrawerNotice(null);
    setDetailUserId(userId);
    setDrawerTab(tab);
    setEditDraft(null);
  }

  function startEditDraft(detail: AdminUserDetailView) {
    setDrawerError(null);
    setEditDraft({
      displayName: detail.displayName,
      email: detail.email,
      note: '',
    });
    setDrawerTab('edit');
  }

  useEffect(() => {
    if (drawerTab === 'edit' && !editDraft && detailQuery.data && detailQuery.data.id === detailUserId) {
      startEditDraft(detailQuery.data);
    }
  }, [drawerTab, editDraft, detailQuery.data, detailUserId]);

  const createMutation = useMutation({
    mutationFn: () => createAdminUser({ email, password, displayName, role }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin-users'] });
      setEmail('');
      setPassword('');
      setDisplayName('');
      setRole(UserRole.Recruiter);
      setError(null);
      setInfo('Đã tạo tài khoản.');
      setCreateOpen(false);
    },
    onError: (err) => {
      setInfo(null);
      setError(err instanceof ApiError ? err.message : 'Tạo thất bại');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: string;
      body: AdminUpdateUserRequest;
    }) => updateAdminUser(id, body),
    onSuccess: async (_res, vars) => {
      await qc.invalidateQueries({ queryKey: ['admin-users'] });
      if (detailUserId === vars.id) {
        await qc.invalidateQueries({ queryKey: ['admin-user-detail', detailUserId] });
      }
      setError(null);
      setDrawerError(null);
      setModalError(null);
      setInfo('Đã cập nhật tài khoản.');
      setPwUser(null);
      setPwValue('');
      setPwError(null);
      setPendingAction(null);
      setActionNote('');
      if (drawerTab === 'edit') {
        setDrawerTab('profile');
      }
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Cập nhật thất bại';
      setError(msg);
      setPwError(msg);
      setDrawerError(msg);
      setModalError(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) => deleteAdminUser(id, note),
    onSuccess: async (_res, vars) => {
      await qc.invalidateQueries({ queryKey: ['admin-users'] });
      setError(null);
      setModalError(null);
      setPendingAction(null);
      setActionNote('');
      setSelectedIds((prev) => prev.filter((id) => id !== vars.id));
      if (detailUserId === vars.id) {
        setDetailUserId(null);
      }
      setInfo('Đã xoá tài khoản (Soft Delete) và ghi Audit Log.');
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Xoá tài khoản thất bại';
      setModalError(msg);
      setError(msg);
    },
  });

  const revokeSessionsMutation = useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) =>
      revokeAdminUserSessions(id, note),
    onSuccess: async (res, vars) => {
      setDrawerError(null);
      setError(null);
      const msg =
        res.revokedCount > 0
          ? `Đã đăng xuất cưỡng bức ${res.revokedCount} phiên đăng nhập.`
          : 'Tài khoản hiện không còn phiên đăng nhập nào đang hoạt động.';
      setInfo(msg);
      setDrawerNotice(msg);
      if (detailUserId === vars.id) {
        await qc.invalidateQueries({ queryKey: ['admin-user-detail', detailUserId] });
      }
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Không thu hồi được phiên đăng nhập';
      setDrawerError(msg);
    },
  });

  const disableMfaMutation = useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) => disableAdminUserMfa(id, note),
    onSuccess: async (_res, vars) => {
      await qc.invalidateQueries({ queryKey: ['admin-users'] });
      if (detailUserId === vars.id) {
        await qc.invalidateQueries({ queryKey: ['admin-user-detail', detailUserId] });
      }
      setModalError(null);
      setDrawerError(null);
      setPendingAction(null);
      setActionNote('');
      const msg = 'Đã tắt bảo mật MFA khẩn cấp và ghi Audit Log.';
      setInfo(msg);
      setDrawerNotice(msg);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Không thể tắt MFA';
      setModalError(msg);
      setDrawerError(msg);
    },
  });

  const verifyMutation = useMutation({
    mutationFn: ({ id, note }: { id: string; note?: string }) => verifyAdminUser(id, note),
    onSuccess: async (_res, vars) => {
      await qc.invalidateQueries({ queryKey: ['admin-users'] });
      if (detailUserId === vars.id) {
        await qc.invalidateQueries({ queryKey: ['admin-user-detail', detailUserId] });
      }
      setDrawerError(null);
      setError(null);
      const msg = 'Đã xác minh & kích hoạt tài khoản.';
      setInfo(msg);
      setDrawerNotice(msg);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Không thể xác minh tài khoản';
      setDrawerError(msg);
    },
  });

  const bulkMutation = useMutation({
    mutationFn: (vars: { userIds: string[]; action: AdminBulkUserAction; note?: string }) =>
      bulkActAdminUsers(vars),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ['admin-users'] });
      setModalError(null);
      setError(null);
      setPendingAction(null);
      setActionNote('');
      setSelectedIds([]);
      setInfo(
        `Đã xử lý hàng loạt ${res.succeeded}/${res.total} tài khoản${res.failed > 0 ? ` (${res.failed} lỗi)` : ''}.`,
      );
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Thao tác hàng loạt thất bại';
      setModalError(msg);
      setError(msg);
    },
  });

  function exportCsv() {
    if (filtered.length === 0) return;
    const esc = (v: string | number | null | undefined) => {
      const s = String(v ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const header = [
      'Mã tài khoản',
      'Họ tên',
      'Email',
      'Vai trò',
      'Trạng thái',
      'MFA',
      'Ngày tạo',
      'Đăng nhập gần nhất',
    ];
    const rows = filtered.map((u) =>
      [
        u.code,
        u.displayName,
        u.email,
        roleLabel(u.role),
        statusLabel(String(u.status)),
        u.mfaEnabled ? 'Có' : 'Không',
        formatDateShort(u.createdAt),
        formatDateTime(u.lastLoginAt),
      ]
        .map(esc)
        .join(','),
    );
    const csv = `\uFEFF${[header.map(esc).join(','), ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inlink-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function requestDisableMfa(u: AdminUserView) {
    setModalError(null);
    setActionNote('');
    setPendingAction({
      kind: 'disable_mfa',
      user: u,
      title: 'Tắt bảo mật MFA khẩn cấp',
      description:
        'Tắt xác thực 2 bước (OTP/TOTP) để người dùng có thể đăng nhập lại bằng mật khẩu. Thao tác được ghi Audit Log.',
      confirmLabel: 'Xác nhận tắt MFA',
      tone: 'danger',
    });
  }

  function requestBulkAction(action: AdminBulkUserAction) {
    if (selectedIds.length === 0) return;
    setModalError(null);
    setActionNote('');
    const meta: Record<
      AdminBulkUserAction,
      { title: string; description: string; confirmLabel: string; tone: 'navy' | 'danger' }
    > = {
      lock: {
        title: `Khoá hàng loạt (${selectedIds.length} tài khoản)`,
        description:
          'Các tài khoản được chọn sẽ bị thu hồi phiên đăng nhập và tạm khoá truy cập.',
        confirmLabel: 'Khoá hàng loạt',
        tone: 'danger',
      },
      unlock: {
        title: `Mở khoá hàng loạt (${selectedIds.length} tài khoản)`,
        description: 'Các tài khoản được chọn sẽ chuyển về trạng thái Hoạt động.',
        confirmLabel: 'Mở khoá hàng loạt',
        tone: 'navy',
      },
      delete: {
        title: `Xoá hàng loạt (${selectedIds.length} tài khoản)`,
        description:
          'Các tài khoản được chọn sẽ bị xoá mềm (Soft Delete), thu hồi toàn bộ phiên đăng nhập và ghi Audit Log.',
        confirmLabel: 'Xoá hàng loạt',
        tone: 'danger',
      },
    };
    setPendingAction({
      kind: 'bulk',
      action,
      userIds: [...selectedIds],
      ...meta[action],
    });
  }

  function requestRoleChange(u: AdminUserView, nextRole: UserRole) {
    if (nextRole === u.role) return;
    if (nextRole === UserRole.SuperAdmin || u.role === UserRole.SuperAdmin) {
      setModalError(null);
      setActionNote('');
      setPendingAction({
        kind: 'role',
        user: u,
        nextRole,
        title:
          nextRole === UserRole.SuperAdmin
            ? 'Cấp quyền Superadmin'
            : 'Hạ quyền Superadmin',
        description:
          nextRole === UserRole.SuperAdmin
            ? 'Tài khoản này sẽ có toàn quyền quản trị hệ thống, dữ liệu và người dùng.'
            : `Chuyển vai trò từ Superadmin sang "${roleLabel(nextRole)}".`,
        confirmLabel: 'Xác nhận đổi vai trò',
        tone: nextRole === UserRole.SuperAdmin ? 'danger' : 'navy',
      });
      return;
    }
    updateMutation.mutate({ id: u.id, body: { role: nextRole } });
  }

  function requestStatusChange(u: AdminUserView, nextStatus: UserStatus) {
    if (nextStatus === u.status) return;
    if (nextStatus === UserStatus.Locked) {
      setModalError(null);
      setActionNote('');
      setPendingAction({
        kind: 'status',
        user: u,
        nextStatus,
        title: 'Khoá tài khoản người dùng',
        description:
          'Tài khoản sẽ bị đăng xuất khỏi mọi thiết bị và không thể đăng nhập cho đến khi được mở khoá.',
        confirmLabel: 'Xác nhận khoá tài khoản',
        tone: 'danger',
      });
      return;
    }
    updateMutation.mutate({ id: u.id, body: { status: nextStatus } });
  }

  function requestDeleteUser(u: AdminUserView) {
    setModalError(null);
    setActionNote('');
    setPendingAction({
      kind: 'delete',
      user: u,
      title: 'Xoá tài khoản (Soft Delete)',
      description:
        'Tài khoản sẽ bị ẩn khỏi danh sách, thu hồi toàn bộ phiên đăng nhập và ghi lại trong Audit Log.',
      confirmLabel: 'Xoá tài khoản này',
      tone: 'danger',
    });
  }

  function openCreate() {
    setError(null);
    setInfo(null);
    setCreateOpen(true);
  }

  return (
    <AdminShell fullWidth>
      <div className="admin-dash-rise flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#E8872A]">Nền tảng</p>
          <h1 className="cms-page-title mt-1.5">Người dùng & phân quyền</h1>
          <div className="brand-accent-bar mt-2" />
          <p className="cms-page-subtitle max-w-xl">
            Bảng người dùng giữ mọi vai trò. Tick Nhân viên kinh doanh hoặc Trưởng phòng kinh doanh thì người đó hiện ở bảng Nhân sự Inlink.
          </p>
        </div>
        <Button
          type="button"
          onClick={openCreate}
          className="shrink-0 gap-1.5 self-start !rounded-xl !bg-[#072348] !px-4 !py-2.5 !font-semibold shadow-[0_14px_28px_-16px_rgba(7,35,72,0.85)] hover:!bg-[#0c3a72] sm:self-auto"
        >
          <UserPlus className="h-4 w-4" />
          Tạo tài khoản
        </Button>
      </div>

      {(info || error) && !createOpen && !pwUser && !detailUserId && !pendingAction && (
        <div
          className={clsx(
            'mt-4 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm',
            error
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700',
          )}
        >
          <span>{error || info}</span>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setInfo(null);
            }}
            className="text-xs font-semibold opacity-75 hover:opacity-100"
          >
            Đóng
          </button>
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Tổng tài khoản', value: stats.total, icon: Users, tone: 'text-[#E8872A] bg-[#FFF8F1]' },
          { label: 'Đang hoạt động', value: stats.active, icon: ShieldCheck, tone: 'text-emerald-600 bg-emerald-50' },
          { label: 'Superadmin', value: stats.admins, icon: Shield, tone: 'text-accent-600 bg-accent-50' },
          { label: 'Đã khoá', value: stats.locked, icon: Lock, tone: 'text-rose-600 bg-rose-50' },
        ].map((s) => {
          const Icon = s.icon;
          return (
            <div
              key={s.label}
              className="admin-dash-card px-4 py-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  {s.label}
                </p>
                <span className={clsx('rounded-lg p-1.5', s.tone)}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-[#072348]">{s.value}</p>
            </div>
          );
        })}
      </div>

      {/* Tab lọc nhanh theo nhóm đối tượng */}
      <div className="mt-5 flex flex-wrap gap-1.5">
        {(
          [
            { key: 'all', label: 'Tất cả', count: groupCounts.all },
            { key: 'recruiters', label: 'Nhà tuyển dụng', count: groupCounts.recruiters },
            { key: 'candidates', label: 'Ứng viên', count: groupCounts.candidates },
            { key: 'internal', label: 'Nhân sự nội bộ', count: groupCounts.internal },
            { key: 'locked', label: 'Đã khoá', count: groupCounts.locked },
          ] as Array<{ key: GroupTab; label: string; count: number }>
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setGroupTab(tab.key)}
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors',
              groupTab === tab.key
                ? 'bg-[#072348] text-white shadow-[0_10px_20px_-12px_rgba(7,35,72,0.9)]'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-[#FFF8F1] hover:text-[#072348]',
            )}
          >
            <span>{tab.label}</span>
            <span
              className={clsx(
                'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                groupTab === tab.key
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-500',
              )}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {selectedIds.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#072348] px-4 py-3 text-sm text-white shadow-sm">
          <span className="font-semibold">Đã chọn {selectedIds.length} tài khoản</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => requestBulkAction('lock')}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <Lock className="h-3.5 w-3.5" /> Khoá hàng loạt
            </button>
            <button
              type="button"
              onClick={() => requestBulkAction('unlock')}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <Unlock className="h-3.5 w-3.5" /> Mở khoá hàng loạt
            </button>
            <button
              type="button"
              onClick={() => requestBulkAction('delete')}
              className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700"
            >
              <Trash2 className="h-3.5 w-3.5" /> Xoá hàng loạt
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="ml-1 text-xs font-semibold text-white/75 hover:text-white"
            >
              Bỏ chọn
            </button>
          </div>
        </div>
      ) : null}

      <div className="admin-dash-card admin-dash-rise mt-4 overflow-hidden" style={{ animationDelay: '80ms' }}>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-100 p-4 sm:p-5">
          <div className="relative min-w-[240px] flex-[2_1_260px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên, email, mã tài khoản…"
              className="pl-9"
            />
          </div>
          <div className="min-w-[175px] flex-[1_1_175px]">
            <Select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
            >
              <option value="all">Tất cả vai trò</option>
              {ROLE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="min-w-[175px] flex-[1_1_175px]">
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | UserStatus)}
            >
              <option value="all">Tất cả trạng thái</option>
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="min-w-[175px] flex-[1_1_175px]">
            <Select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
            >
              <option value="newest">Sắp xếp: Mới nhất</option>
              <option value="last_login">Đăng nhập gần nhất</option>
              <option value="name_asc">Tên A–Z</option>
            </Select>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={filtered.length === 0}
            onClick={exportCsv}
            title="Xuất danh sách đang lọc ra file CSV (Excel)"
            className="shrink-0 !rounded-xl px-3.5 hover:!border-[#FFD0A3] hover:!bg-[#FFF8F1]"
          >
            <Download className="h-4 w-4" /> Xuất CSV
          </Button>
        </div>

        {isLoading ? (
          <div className="space-y-2 px-5 py-8">
            <div className="admin-dash-skel h-12 rounded-xl" />
            <div className="admin-dash-skel h-12 rounded-xl" />
            <div className="admin-dash-skel h-12 rounded-xl" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF8F1] text-[#E8872A] ring-1 ring-[#FFD0A3]">
              <Users className="h-6 w-6" />
            </span>
            <p className="mt-3 text-sm font-semibold text-[#072348]">Không có tài khoản phù hợp</p>
            <p className="mt-1 text-xs text-slate-400">Thử đổi bộ lọc hoặc tạo tài khoản mới.</p>
          </div>
        ) : (
          <>
            {/* Mobile cards */}
            <ul className="divide-y divide-slate-100 md:hidden">
              {paginated.map((u) => {
                const isSelf = me?.id === u.id;
                return (
                  <li key={u.id} className="p-4">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#072348] text-xs font-bold text-white ring-2 ring-[#FFD0A3]">
                        {initials(u.displayName)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openDetail(u.id, 'profile')}
                          className="truncate text-left font-semibold text-[#072348] hover:text-[#E8872A]"
                        >
                          {u.displayName}
                          {isSelf ? (
                            <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                              Bạn
                            </span>
                          ) : null}
                        </button>
                        <p className="truncate text-xs text-slate-500">{u.email}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Tạo {formatDateShort(u.createdAt)} · Đăng nhập: {formatDateTime(u.lastLoginAt)}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <span
                            className={clsx(
                              'inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold',
                              roleBadgeClass(u.role),
                            )}
                          >
                            {roleLabel(u.role)}
                          </span>
                          <span
                            className={clsx(
                              'inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold',
                              statusBadgeClass(String(u.status)),
                            )}
                          >
                            {statusLabel(String(u.status))}
                          </span>
                          {u.mfaEnabled && (
                            <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                              MFA
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-2">
                      <Field label="Vai trò">
                        <Select
                          value={u.role}
                          disabled={isSelf}
                          onChange={(e) => requestRoleChange(u, e.target.value as UserRole)}
                        >
                          {ROLE_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <Field label="Trạng thái">
                        <Select
                          value={u.status}
                          disabled={isSelf}
                          onChange={(e) => requestStatusChange(u, e.target.value as UserStatus)}
                        >
                          {STATUS_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => openDetail(u.id, 'profile')}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#072348] transition hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5" /> Chi tiết
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPwUser(u);
                            setPwValue('');
                            setPwError(null);
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#E8872A] transition hover:border-[#FFD0A3] hover:bg-[#FFF8F1]"
                        >
                          <KeyRound className="h-3.5 w-3.5" /> Đổi MK
                        </button>
                        {!isSelf ? (
                          <button
                            type="button"
                            onClick={() => requestDeleteUser(u)}
                            className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                            aria-label="Xoá tài khoản"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            {/* Desktop table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[960px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-[#f8fafc] text-[11px] uppercase tracking-wide text-slate-400">
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả tài khoản trên trang"
                        checked={allVisibleSelected}
                        disabled={selectableVisibleIds.length === 0}
                        onChange={toggleAllVisible}
                        className="h-4 w-4 rounded border-slate-300 accent-[#072348]"
                      />
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 font-semibold">Người dùng</th>
                    <th className="whitespace-nowrap px-3 py-3 font-semibold">Vai trò</th>
                    <th className="whitespace-nowrap px-3 py-3 font-semibold">Trạng thái</th>
                    <th className="whitespace-nowrap px-3 py-3 font-semibold">Hoạt động &amp; Bảo mật</th>
                    <th className="whitespace-nowrap px-5 py-3 text-right font-semibold">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginated.map((u) => {
                    const isSelf = me?.id === u.id;
                    return (
                      <tr key={u.id} className="admin-dash-row">
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            aria-label={`Chọn ${u.displayName}`}
                            checked={selectedIds.includes(u.id)}
                            disabled={isSelf}
                            onChange={() => toggleRow(u.id)}
                            className="h-4 w-4 rounded border-slate-300 accent-[#072348] disabled:cursor-not-allowed disabled:opacity-35"
                          />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#072348] text-[11px] font-bold text-white ring-2 ring-[#FFD0A3]">
                              {initials(u.displayName)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openDetail(u.id, 'profile')}
                                  className="truncate text-left font-semibold text-[#072348] transition hover:text-[#E8872A]"
                                >
                                  {u.displayName}
                                </button>
                                {isSelf ? (
                                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                                    Bạn
                                  </span>
                                ) : null}
                              </div>
                              <p className="truncate text-xs text-slate-500">
                                {u.email}
                                <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                                  · {u.code}
                                </span>
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5">
                          <Select
                            className="h-9 min-w-[165px] text-xs"
                            value={u.role}
                            disabled={isSelf}
                            title={isSelf ? 'Không thể tự thay đổi vai trò của chính mình' : undefined}
                            onChange={(e) => requestRoleChange(u, e.target.value as UserRole)}
                          >
                            {ROLE_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </Select>
                        </td>
                        <td className="px-3 py-3.5">
                          <Select
                            className="h-9 min-w-[135px] text-xs"
                            value={u.status}
                            disabled={isSelf}
                            title={isSelf ? 'Không thể tự khoá tài khoản của chính mình' : undefined}
                            onChange={(e) => requestStatusChange(u, e.target.value as UserStatus)}
                          >
                            {STATUS_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </Select>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5">
                          <p className="text-xs font-medium text-slate-700">
                            {formatDateTime(u.lastLoginAt)}
                          </p>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                            <span>Tạo {formatDateShort(u.createdAt)}</span>
                            {u.mfaEnabled ? (
                              <span className="inline-flex items-center rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-bold text-brand-700">
                                MFA
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openDetail(u.id, 'profile')}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#072348] transition hover:border-[#0B468C] hover:bg-slate-50"
                            >
                              <Eye className="h-3.5 w-3.5 text-[#0B468C]" /> Chi tiết
                            </button>
                            <div className="flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white divide-x divide-slate-200">
                              <button
                                type="button"
                                title="Sửa tên & email"
                                aria-label="Sửa tên & email"
                                onClick={() => openDetail(u.id, 'edit')}
                                className="inline-flex h-8 w-8 items-center justify-center text-slate-600 transition hover:bg-slate-50 hover:text-[#072348]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Đổi mật khẩu"
                                aria-label="Đổi mật khẩu"
                                onClick={() => {
                                  setPwUser(u);
                                  setPwValue('');
                                  setPwError(null);
                                }}
                                className="inline-flex h-8 w-8 items-center justify-center text-[#E8872A] transition hover:bg-[#FFF8F1] hover:text-[#B85D0B]"
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title={isSelf ? 'Không thể tự xoá chính mình' : 'Xoá tài khoản (Soft Delete)'}
                                aria-label="Xoá tài khoản"
                                disabled={isSelf}
                                onClick={() => requestDeleteUser(u)}
                                className="inline-flex h-8 w-8 items-center justify-center text-rose-500 transition hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-35"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:px-5">
              <span>
                Hiển thị {paginated.length} / {filtered.length} tài khoản
                {filtered.length !== data.length ? ` (lọc từ ${data.length})` : ''} · Trang {safePage}/{totalPages}
              </span>
              {totalPages > 1 ? (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="!h-8 !rounded-lg !px-3 !text-xs"
                  >
                    Trước
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="!h-8 !rounded-lg !px-3 !text-xs"
                  >
                    Sau
                  </Button>
                </div>
              ) : null}
            </div>
          </>
        )}
      </div>

      <StaffTable
        rows={data.filter((user) => isSalesStaff(user.role))}
        onRole={(id, role) => updateMutation.mutate({ id, body: { role } })}
        onStatus={(id, status) => updateMutation.mutate({ id, body: { status } })}
        onDepartment={(id, department) => updateMutation.mutate({ id, body: { department } })}
      />

      {/* Create drawer */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            className="absolute inset-0 bg-slate-900/40"
            aria-label="Đóng"
            onClick={() => setCreateOpen(false)}
          />
          <div className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-[0_24px_50px_-24px_rgba(7,35,72,0.55)] animate-soft-rise">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <p className="text-sm font-semibold text-[#072348]">Tạo tài khoản</p>
                <p className="text-xs text-slate-500">Gán vai trò và mật khẩu đăng nhập</p>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              className="flex flex-1 flex-col overflow-y-auto px-5 py-5"
              onSubmit={(e) => {
                e.preventDefault();
                createMutation.mutate();
              }}
            >
              <div className="space-y-3">
                <Field label="Họ tên">
                  <Input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    required
                    placeholder="Nguyễn Văn A"
                  />
                </Field>
                <Field label="Email (đăng nhập)">
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="name@company.com"
                  />
                </Field>
                <Field label="Mật khẩu (≥ 8 ký tự)">
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                  />
                </Field>
                <Field label="Vai trò">
                  <Select value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
                    {ROLE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label} — {o.hint}
                      </option>
                    ))}
                  </Select>
                </Field>
                {error && <p className="text-sm text-rose-600">{error}</p>}
              </div>
              <div className="mt-auto flex gap-2 border-t border-slate-100 pt-4">
                <Button
                  type="button"
                  variant="ghost"
                  className="flex-1"
                  onClick={() => setCreateOpen(false)}
                >
                  Huỷ
                </Button>
                <Button type="submit" className="flex-1 gap-1.5 !rounded-xl !bg-[#072348] hover:!bg-[#0c3a72]" disabled={createMutation.isPending}>
                  <Plus className="h-4 w-4" />
                  {createMutation.isPending ? 'Đang tạo...' : 'Tạo tài khoản'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* User Detail & Quick Edit Drawer */}
      {detailUserId && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
          onClick={() => setDetailUserId(null)}
        >
          <div
            className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E8872A]">
                  Hồ sơ tài khoản
                </p>
                <h2 className="mt-0.5 truncate text-base font-bold text-[#072348]">
                  {detailQuery.data?.displayName ?? 'Đang tải…'}
                </h2>
                {detailQuery.data ? (
                  <p className="truncate text-xs text-slate-500">
                    {detailQuery.data.email} ·{' '}
                    <span className="font-mono">{detailQuery.data.code}</span>
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setDetailUserId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 text-sm">
              {detailQuery.isLoading ? (
                <div className="space-y-2.5">
                  <div className="admin-dash-skel h-20 rounded-xl" />
                  <div className="admin-dash-skel h-32 rounded-xl" />
                </div>
              ) : detailQuery.data ? (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerError(null);
                        setDrawerTab('profile');
                      }}
                      className={clsx(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                        drawerTab === 'profile'
                          ? 'bg-[#072348] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                      )}
                    >
                      <Eye className="h-3.5 w-3.5" /> Hồ sơ chi tiết
                    </button>
                    <button
                      type="button"
                      onClick={() => startEditDraft(detailQuery.data!)}
                      className={clsx(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                        drawerTab === 'edit'
                          ? 'bg-[#072348] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                      )}
                    >
                      <Pencil className="h-3.5 w-3.5" /> Sửa thông tin
                    </button>
                  </div>

                  {drawerNotice ? (
                    <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                      {drawerNotice}
                    </p>
                  ) : null}

                  {drawerError ? (
                    <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                      {drawerError}
                    </p>
                  ) : null}

                  {drawerTab === 'edit' && editDraft ? (
                    <form
                      className="space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        updateMutation.mutate({
                          id: detailQuery.data!.id,
                          body: {
                            displayName: editDraft.displayName.trim(),
                            email: editDraft.email.trim(),
                            note: editDraft.note.trim() || undefined,
                          },
                        });
                      }}
                    >
                      <Field label="Tên hiển thị">
                        <Input
                          value={editDraft.displayName}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, displayName: e.target.value })
                          }
                          required
                          minLength={2}
                        />
                      </Field>
                      <Field label="Email đăng nhập">
                        <Input
                          type="email"
                          value={editDraft.email}
                          onChange={(e) => setEditDraft({ ...editDraft, email: e.target.value })}
                          required
                        />
                      </Field>
                      <Field label="Ghi chú Audit (tuỳ chọn)">
                        <Input
                          value={editDraft.note}
                          onChange={(e) => setEditDraft({ ...editDraft, note: e.target.value })}
                          placeholder="VD: Chuẩn hoá tên công ty theo yêu cầu NTD..."
                        />
                      </Field>
                      <div className="flex justify-end gap-2 pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setDrawerTab('profile')}
                        >
                          Huỷ
                        </Button>
                        <button
                          type="submit"
                          disabled={updateMutation.isPending}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#072348] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0B468C] disabled:opacity-50"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {updateMutation.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-4 text-xs">
                        <div>
                          <p className="text-slate-400">Vai trò</p>
                          <span
                            className={clsx(
                              'mt-1 inline-flex rounded-md px-2 py-0.5 text-[11px] font-bold',
                              roleBadgeClass(detailQuery.data.role),
                            )}
                          >
                            {roleLabel(detailQuery.data.role)}
                          </span>
                        </div>
                        <div>
                          <p className="text-slate-400">Trạng thái</p>
                          <span
                            className={clsx(
                              'mt-1 inline-flex rounded-md px-2 py-0.5 text-[11px] font-bold',
                              statusBadgeClass(String(detailQuery.data.status)),
                            )}
                          >
                            {statusLabel(String(detailQuery.data.status))}
                          </span>
                        </div>
                        <div>
                          <p className="text-slate-400">Số điện thoại</p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {detailQuery.data.phone || '—'}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Bảo mật MFA</p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {detailQuery.data.mfaEnabled
                              ? `Đã bật (${detailQuery.data.mfaMethod || 'OTP'})`
                              : 'Chưa bật'}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Ngày tạo tài khoản</p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {formatDateTime(detailQuery.data.createdAt)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Đăng nhập gần nhất</p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {formatDateTime(detailQuery.data.lastLoginAt)}
                          </p>
                          {detailQuery.data.lastLoginIp ? (
                            <p className="font-mono text-[10px] text-slate-400">
                              IP: {detailQuery.data.lastLoginIp}
                            </p>
                          ) : null}
                        </div>
                        <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3">
                          <div>
                            <p className="text-slate-400">Phiên đăng nhập đang hoạt động</p>
                            <p className="mt-0.5 font-semibold text-slate-800">
                              {detailQuery.data.activeSessions} thiết bị / phiên
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              disabled={revokeSessionsMutation.isPending}
                              onClick={() =>
                                revokeSessionsMutation.mutate({ id: detailQuery.data!.id })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-50"
                            >
                              <LogOut className="h-3.5 w-3.5" />
                              {revokeSessionsMutation.isPending
                                ? 'Đang đăng xuất…'
                                : 'Đăng xuất mọi thiết bị'}
                            </button>
                            {!detailQuery.data.isVerified ||
                            detailQuery.data.status === UserStatus.Created ? (
                              <button
                                type="button"
                                disabled={verifyMutation.isPending}
                                onClick={() => verifyMutation.mutate({ id: detailQuery.data!.id })}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                              >
                                <BadgeCheck className="h-3.5 w-3.5" />
                                {verifyMutation.isPending ? 'Đang xác minh…' : 'Xác minh nhanh'}
                              </button>
                            ) : null}
                            {detailQuery.data.mfaEnabled ? (
                              <button
                                type="button"
                                onClick={() => requestDisableMfa(detailQuery.data!)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100"
                              >
                                <ShieldOff className="h-3.5 w-3.5" /> Tắt MFA khẩn cấp
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {detailQuery.data.company ? (
                        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-xs">
                          <div className="flex items-center gap-2 font-bold text-[#072348]">
                            <Building2 className="h-4 w-4 text-[#E8872A]" />
                            <span>Doanh nghiệp trực thuộc</span>
                          </div>
                          <p className="mt-2 text-sm font-semibold text-slate-900">
                            {detailQuery.data.company.name}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Mã: <span className="font-mono">{detailQuery.data.company.code}</span> · Tín nhiệm{' '}
                            {detailQuery.data.company.trustScore}
                          </p>
                          <div className="mt-3 grid grid-cols-2 gap-2.5">
                            <div className="rounded-xl bg-slate-50 px-3 py-2">
                              <p className="flex items-center gap-1 text-[11px] text-slate-400">
                                <Briefcase className="h-3 w-3" /> Tin tuyển dụng
                              </p>
                              <p className="mt-0.5 text-base font-bold text-[#072348]">
                                {detailQuery.data.company.jobCount}
                              </p>
                            </div>
                            <div className="rounded-xl bg-[#FFF8F1] px-3 py-2">
                              <p className="flex items-center gap-1 text-[11px] text-[#B85D0B]">
                                <Coins className="h-3 w-3" /> Số dư Credit
                              </p>
                              <p className="mt-0.5 text-base font-bold text-[#E8872A]">
                                {detailQuery.data.company.creditBalance.toLocaleString('vi-VN')}
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {detailQuery.data.candidate ? (
                        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-xs">
                          <div className="flex items-center gap-2 font-bold text-[#072348]">
                            <Users className="h-4 w-4 text-[#0B468C]" />
                            <span>Hồ sơ ứng viên</span>
                          </div>
                          <p className="mt-2 font-semibold text-slate-800">
                            {detailQuery.data.candidate.currentPosition || 'Chưa cập nhật vị trí'}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Mã: <span className="font-mono">{detailQuery.data.candidate.code}</span>
                            {detailQuery.data.candidate.currentCity
                              ? ` · ${detailQuery.data.candidate.currentCity}`
                              : ''}
                          </p>
                          <div className="mt-3 grid grid-cols-2 gap-2.5">
                            <div className="rounded-xl bg-slate-50 px-3 py-2">
                              <p className="text-[11px] text-slate-400">Hoàn thiện hồ sơ</p>
                              <p className="mt-0.5 text-base font-bold text-[#072348]">
                                {detailQuery.data.candidate.profileCompletion}%
                              </p>
                            </div>
                            <div className="rounded-xl bg-slate-50 px-3 py-2">
                              <p className="text-[11px] text-slate-400">Lượt ứng tuyển</p>
                              <p className="mt-0.5 text-base font-bold text-[#072348]">
                                {detailQuery.data.candidate.applicationCount}
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </>
                  )}
                </>
              ) : (
                <p className="text-sm text-rose-600">Không tải được thông tin người dùng.</p>
              )}
            </div>

            {detailQuery.data ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
                <Button
                  type="button"
                  variant="outline"
                  className="px-3 py-1.5 text-xs"
                  onClick={() => {
                    setPwUser(detailQuery.data!);
                    setPwValue('');
                    setPwError(null);
                  }}
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#E8872A]" /> Đổi mật khẩu
                </Button>
                {me?.id !== detailQuery.data.id ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="border-rose-200 px-3 py-1.5 text-xs text-rose-600 hover:bg-rose-50"
                    onClick={() => requestDeleteUser(detailQuery.data!)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Xoá tài khoản
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Sensitive Action Confirm Modal */}
      {pendingAction && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
          onClick={() => {
            if (
              !updateMutation.isPending &&
              !deleteMutation.isPending &&
              !disableMfaMutation.isPending &&
              !bulkMutation.isPending
            ) {
              setPendingAction(null);
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const modalBusy =
                updateMutation.isPending ||
                deleteMutation.isPending ||
                disableMfaMutation.isPending ||
                bulkMutation.isPending;
              return (
                <>
                  <h3 className="text-base font-bold text-[#072348]">{pendingAction.title}</h3>
                  <p className="mt-1 text-xs font-semibold text-slate-700">
                    {pendingAction.kind === 'bulk'
                      ? `Áp dụng cho ${pendingAction.userIds.length} tài khoản đã chọn`
                      : `${pendingAction.user.displayName} · ${pendingAction.user.email}`}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                    {pendingAction.description}
                  </p>

                  <label className="mt-4 block text-xs font-semibold text-[#072348]">
                    Lý do / ghi chú nội bộ (tuỳ chọn — lưu Audit Log)
                    <textarea
                      rows={3}
                      value={actionNote}
                      onChange={(e) => setActionNote(e.target.value)}
                      placeholder="VD: Tài khoản test nội bộ, vi phạm quy định, hỗ trợ mất thiết bị MFA..."
                      className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#0B468C]"
                    />
                  </label>

                  {modalError ? (
                    <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                      {modalError}
                    </p>
                  ) : null}

                  <div className="mt-4 flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={modalBusy}
                      onClick={() => setPendingAction(null)}
                    >
                      Huỷ
                    </Button>
                    <button
                      type="button"
                      disabled={modalBusy}
                      onClick={() => {
                        const note = actionNote.trim() || undefined;
                        if (pendingAction.kind === 'role') {
                          updateMutation.mutate({
                            id: pendingAction.user.id,
                            body: { role: pendingAction.nextRole, note },
                          });
                        } else if (pendingAction.kind === 'status') {
                          updateMutation.mutate({
                            id: pendingAction.user.id,
                            body: { status: pendingAction.nextStatus, note },
                          });
                        } else if (pendingAction.kind === 'disable_mfa') {
                          disableMfaMutation.mutate({ id: pendingAction.user.id, note });
                        } else if (pendingAction.kind === 'bulk') {
                          bulkMutation.mutate({
                            userIds: pendingAction.userIds,
                            action: pendingAction.action,
                            note,
                          });
                        } else {
                          deleteMutation.mutate({ id: pendingAction.user.id, note });
                        }
                      }}
                      className={clsx(
                        'rounded-xl px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50',
                        pendingAction.tone === 'danger'
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-[#072348] hover:bg-[#0B468C]',
                      )}
                    >
                      {modalBusy ? 'Đang xử lý…' : pendingAction.confirmLabel}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Password modal */}
      {pwUser && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
          <button
            type="button"
            className="absolute inset-0 bg-slate-900/40"
            aria-label="Đóng"
            onClick={() => setPwUser(null)}
          />
          <div className="admin-dash-card relative z-10 w-full max-w-md p-5 animate-soft-rise">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#072348]">Đổi mật khẩu</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {pwUser.displayName} · {pwUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPwUser(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              className="mt-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (pwValue.length < 8) {
                  setPwError('Mật khẩu tối thiểu 8 ký tự');
                  return;
                }
                updateMutation.mutate({ id: pwUser.id, body: { password: pwValue } });
              }}
            >
              <Field label="Mật khẩu mới">
                <Input
                  type="password"
                  value={pwValue}
                  onChange={(e) => setPwValue(e.target.value)}
                  required
                  minLength={8}
                  autoFocus
                />
              </Field>
              {pwError && <p className="text-sm text-rose-600">{pwError}</p>}
              <div className="flex gap-2 pt-1">
                <Button type="button" variant="ghost" className="flex-1" onClick={() => setPwUser(null)}>
                  Huỷ
                </Button>
                <Button type="submit" className="flex-1 !rounded-xl !bg-[#072348] hover:!bg-[#0c3a72]" disabled={updateMutation.isPending}>
                  {updateMutation.isPending ? 'Đang lưu...' : 'Cập nhật'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminShell>
  );
}

const STAFF_ROLES = [
  { value: UserRole.Sales, label: 'Nhân viên kinh doanh' },
  { value: UserRole.SalesManager, label: 'Trưởng phòng kinh doanh' },
] as const;

function staffIsOn(status: string): boolean {
  return status === UserStatus.Active || status === UserStatus.Verified;
}

function StaffTable({
  rows,
  onRole,
  onStatus,
  onDepartment,
}: {
  rows: AdminUserView[];
  onRole: (id: string, role: UserRole) => void;
  onStatus: (id: string, status: UserStatus) => void;
  onDepartment: (id: string, department: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const pageSize = 20;
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((user) =>
      [user.displayName, user.email, user.code, user.department ?? ''].some((part) => part.toLowerCase().includes(needle)),
    );
  }, [query, rows]);
  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const current = Math.min(page, pages - 1);
  const slice = shown.slice(current * pageSize, current * pageSize + pageSize);
  const from = shown.length === 0 ? 0 : current * pageSize + 1;
  const to = Math.min(shown.length, (current + 1) * pageSize);

  return (
    <div className="admin-dash-card admin-dash-rise mt-6 overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div>
          <h2 className="text-base font-semibold text-[#072348]">Nhân sự Inlink</h2>
          <p className="mt-1 text-xs text-slate-500">Đội kinh doanh. Không gồm nhà tuyển dụng, ứng viên hay SuperAdmin.</p>
        </div>
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
            placeholder="Tìm tên, email, mã"
            className="pl-9"
            aria-label="Tìm nhân sự"
          />
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-slate-500">Chưa có nhân sự. Ở bảng người dùng, chọn Nhân viên kinh doanh hoặc Trưởng phòng kinh doanh.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-[#f8fafc] text-[11px] uppercase tracking-wide text-slate-400">
                <th className="px-5 py-3 font-semibold">Mã</th>
                <th className="px-3 py-3 font-semibold">Tên</th>
                <th className="px-3 py-3 font-semibold">Phòng ban</th>
                <th className="px-3 py-3 font-semibold">Vai trò</th>
                <th className="px-5 py-3 font-semibold">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {slice.map((user) => {
                const on = staffIsOn(String(user.status));
                return (
                  <tr key={user.id} className="admin-dash-row">
                    <td className="px-5 py-3.5 font-medium text-slate-500">{user.code}</td>
                    <td className="px-3 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#072348] text-[11px] font-bold text-white">
                          {initials(user.displayName)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#072348]">{user.displayName}</p>
                          <p className="truncate text-xs text-slate-500">{user.email}</p>
                          <button
                            type="button"
                            className="text-xs font-semibold text-[#4c3ec9]"
                            onClick={() => goToCrmApp(`/crm/settings/profile?user=${user.id}`)}
                          >
                            Hồ sơ
                          </button>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3.5">
                      <Input
                        key={`${user.id}-${user.department ?? ''}`}
                        aria-label={`Phòng ban của ${user.displayName}`}
                        defaultValue={user.department ?? ''}
                        placeholder="Kinh doanh"
                        className="h-9 min-w-[160px] text-xs"
                        onBlur={(event) => {
                          const next = event.target.value.trim();
                          if (next !== (user.department ?? '')) onDepartment(user.id, next);
                        }}
                      />
                    </td>
                    <td className="px-3 py-3.5">
                      <Select
                        className="h-9 min-w-[190px] text-xs"
                        aria-label={`Vai trò của ${user.displayName}`}
                        value={user.role}
                        onChange={(event) => onRole(user.id, event.target.value as UserRole)}
                      >
                        {STAFF_ROLES.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={on}
                        aria-label={on ? `Khóa ${user.displayName}` : `Mở ${user.displayName}`}
                        className={clsx('relative h-6 w-11 rounded-full transition', on ? 'bg-emerald-500' : 'bg-slate-300')}
                        onClick={() => onStatus(user.id, on ? UserStatus.Locked : UserStatus.Active)}
                      >
                        <span className={clsx('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition', on ? 'left-5' : 'left-0.5')} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-400 sm:px-5">
        <span>Tổng số {shown.length}</span>
        <span className="inline-flex items-center gap-2">
          {from}-{to}
          <button type="button" className="rounded-lg px-2 py-1 hover:bg-slate-100 disabled:opacity-40" disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="Trang trước">
            ‹
          </button>
          <button type="button" className="rounded-lg px-2 py-1 hover:bg-slate-100 disabled:opacity-40" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} aria-label="Trang sau">
            ›
          </button>
        </span>
      </div>
    </div>
  );
}
