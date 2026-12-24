'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Ban,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Download,
  ExternalLink,
  Eye,
  KeyRound,
  Package,
  PauseCircle,
  Pencil,
  Save,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  CompanyStatus,
  JobStatus,
  type AdminBulkCompanyAction,
  type AdminCompanyDetail,
  type AdminCompanyListItem,
  type AdminCompanyListQuery,
  type AdminHandoverCompanyResponse,
} from '@industriallink/contracts';
import { AdminShell } from '@/components/admin-shell';
import { Button, Card, Input, Select } from '@/components/ui';
import {
  adjustAdminCredit,
  assignAdminCompanyPlan,
  assignAdminCompanySourcingPlan,
  fetchAdminCompanyPlan,
  fetchAdminPlatformPlans,
  fetchAdminSourcingPlans,
  unassignAdminCompanySourcingPlan,
} from '@/lib/admin-billing';
import { ApiError } from '@/lib/api';
import {
  bulkActAdminCompanies,
  deleteAdminCompany,
  fetchAdminCompanies,
  handoverAdminCompany,
  fetchAdminCompany,
  updateAdminCompany,
} from '@/lib/admin-companies';
import { siteUrl } from '@/lib/public-paths';

const TABS: Array<{ value: CompanyStatus | ''; label: string }> = [
  { value: '', label: 'Tất cả' },
  { value: CompanyStatus.Active, label: 'Hoạt động' },
  { value: CompanyStatus.Suspended, label: 'Đang treo' },
  { value: CompanyStatus.Banned, label: 'Đã cấm' },
];

const STATUS_LABEL: Record<CompanyStatus, string> = {
  [CompanyStatus.Active]: 'Hoạt động',
  [CompanyStatus.Suspended]: 'Đang treo',
  [CompanyStatus.Banned]: 'Đã cấm',
};

function statusBadge(status: CompanyStatus): string {
  switch (status) {
    case CompanyStatus.Active:
      return 'bg-emerald-50 text-emerald-700 ring-emerald-100';
    case CompanyStatus.Suspended:
      return 'bg-amber-50 text-amber-800 ring-amber-100';
    case CompanyStatus.Banned:
      return 'bg-rose-50 text-rose-700 ring-rose-100';
    default:
      return 'bg-slate-50 text-slate-600 ring-slate-200';
  }
}

function trustTone(score: number): string {
  if (score >= 70) return 'text-emerald-600';
  if (score >= 40) return 'text-amber-600';
  return 'text-rose-600';
}

function formatDateShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function daysLeftBadge(iso?: string | null): { label: string; warn: boolean } | null {
  if (!iso) return null;
  const diff = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  if (diff < 0) return { label: `Hết hạn ${Math.abs(diff)}n`, warn: true };
  if (diff === 0) return { label: 'Hết hạn hôm nay', warn: true };
  return { label: `Còn ${diff} ngày`, warn: diff <= 5 };
}

type PendingCompanyAction =
  | {
      kind: 'status';
      company: AdminCompanyListItem;
      nextStatus: CompanyStatus;
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'navy' | 'danger';
    }
  | {
      kind: 'delete';
      company: AdminCompanyListItem;
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'danger';
    }
  | {
      kind: 'bulk';
      action: AdminBulkCompanyAction;
      companyIds: string[];
      title: string;
      description: string;
      confirmLabel: string;
      tone: 'navy' | 'danger';
    };

export function AdminCompaniesPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<CompanyStatus | ''>('');
  const [verification, setVerification] = useState<
    NonNullable<AdminCompanyListQuery['verification']> | ''
  >('');
  const [planFilter, setPlanFilter] = useState<
    NonNullable<AdminCompanyListQuery['planFilter']> | ''
  >('');
  const [ownership, setOwnership] = useState<
    NonNullable<AdminCompanyListQuery['ownership']> | ''
  >('');
  const [handoverTarget, setHandoverTarget] = useState<AdminCompanyListItem | null>(null);
  const [sort, setSort] = useState<NonNullable<AdminCompanyListQuery['sort']>>('newest');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [picking, setPicking] = useState<AdminCompanyListItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Quick Detail, Quick Edit & Credit Adjust Drawer
  const [detailId, setDetailId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'overview' | 'edit' | 'credit'>('overview');
  const [editDraft, setEditDraft] = useState<{
    name: string;
    taxCode: string;
    industry: string;
    website: string;
    address: string;
    trustScore: string;
    verified: boolean;
    trustedEmployer: boolean;
    note: string;
  } | null>(null);
  const [creditMode, setCreditMode] = useState<'add' | 'deduct'>('add');
  const [creditAmount, setCreditAmount] = useState('10');
  const [creditReason, setCreditReason] = useState('');
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerNotice, setDrawerNotice] = useState<string | null>(null);

  // Confirm Modal with Audit Note
  const [pendingAction, setPendingAction] = useState<PendingCompanyAction | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const query = useMemo<AdminCompanyListQuery>(
    () => ({
      status: status || undefined,
      verification: verification || undefined,
      planFilter: planFilter || undefined,
      ownership: ownership || undefined,
      sort,
      q: q || undefined,
      page,
      limit: 50,
    }),
    [status, verification, planFilter, ownership, sort, q, page],
  );

  const { data, isLoading } = useQuery({
    queryKey: ['admin-companies', query],
    queryFn: () => fetchAdminCompanies(query),
  });

  const detailQuery = useQuery({
    queryKey: ['admin-company', detailId],
    queryFn: () => fetchAdminCompany(detailId!),
    enabled: Boolean(detailId),
  });

  function openDetail(id: string, tab: 'overview' | 'edit' | 'credit' = 'overview') {
    setDrawerError(null);
    setDrawerNotice(null);
    setDetailId(id);
    setDrawerTab(tab);
    setEditDraft(null);
  }

  function startEditDraft(detail: AdminCompanyDetail) {
    setDrawerError(null);
    setEditDraft({
      name: detail.name,
      taxCode: detail.taxCode ?? '',
      industry: detail.industry ?? '',
      website: detail.website ?? '',
      address: detail.address ?? '',
      trustScore: String(detail.trustScore),
      verified: detail.verified,
      trustedEmployer: detail.trustedEmployer,
      note: '',
    });
    setDrawerTab('edit');
  }

  useEffect(() => {
    if (drawerTab === 'edit' && !editDraft && detailQuery.data && detailQuery.data.id === detailId) {
      startEditDraft(detailQuery.data);
    }
  }, [drawerTab, editDraft, detailQuery.data, detailId]);

  const patchMutation = useMutation({
    mutationFn: (vars: { id: string; body: Parameters<typeof updateAdminCompany>[1] }) =>
      updateAdminCompany(vars.id, vars.body),
    onSuccess: async (_res, vars) => {
      setError(null);
      setDrawerError(null);
      setModalError(null);
      setPendingAction(null);
      setActionNote('');
      if (drawerTab === 'edit') {
        setDrawerTab('overview');
        setNotice('Đã lưu chỉnh sửa thông tin công ty và ghi Audit Log.');
      } else {
        setNotice('Đã cập nhật trạng thái công ty.');
      }
      await qc.invalidateQueries({ queryKey: ['admin-companies'] });
      if (detailId === vars.id) {
        await qc.invalidateQueries({ queryKey: ['admin-company', detailId] });
      }
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Thao tác thất bại';
      setError(msg);
      setDrawerError(msg);
      setModalError(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (vars: { id: string; note?: string }) => deleteAdminCompany(vars.id, vars.note),
    onSuccess: async (_res, vars) => {
      setError(null);
      setModalError(null);
      setPendingAction(null);
      setActionNote('');
      setSelectedIds((prev) => prev.filter((id) => id !== vars.id));
      if (detailId === vars.id) setDetailId(null);
      setNotice('Đã xoá mềm công ty, đóng các tin đang đăng và ghi Audit Log.');
      await qc.invalidateQueries({ queryKey: ['admin-companies'] });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Xoá công ty thất bại';
      setModalError(msg);
      setError(msg);
    },
  });

  const creditMutation = useMutation({
    mutationFn: (vars: { companyId: string; creditDelta: number; reason: string }) =>
      adjustAdminCredit(vars),
    onSuccess: async (res, vars) => {
      setDrawerError(null);
      setError(null);
      setCreditReason('');
      const msg = res.message || 'Đã điều chỉnh số dư Credit cho công ty.';
      setDrawerNotice(msg);
      setNotice(msg);
      await qc.invalidateQueries({ queryKey: ['admin-companies'] });
      if (detailId === vars.companyId) {
        await qc.invalidateQueries({ queryKey: ['admin-company', detailId] });
      }
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Không điều chỉnh được Credit';
      setDrawerError(msg);
    },
  });

  const bulkMutation = useMutation({
    mutationFn: (vars: { companyIds: string[]; action: AdminBulkCompanyAction; note?: string }) =>
      bulkActAdminCompanies(vars),
    onSuccess: async (res, vars) => {
      setError(null);
      setModalError(null);
      setPendingAction(null);
      setActionNote('');
      setSelectedIds([]);
      if (vars.action === 'delete' && detailId && vars.companyIds.includes(detailId)) {
        setDetailId(null);
      }
      setNotice(
        `Đã xử lý hàng loạt ${res.succeeded}/${res.total} công ty${res.failed > 0 ? ` (${res.failed} lỗi)` : ''}.`,
      );
      await qc.invalidateQueries({ queryKey: ['admin-companies'] });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Thao tác hàng loạt thất bại';
      setModalError(msg);
      setError(msg);
    },
  });

  const counts = data?.counts;
  const items = data?.items ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const visibleIds = items.map((i) => i.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  function toggleRow(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...visibleIds])]);
    }
  }

  function exportCsv() {
    if (items.length === 0) return;
    const esc = (v: string | number | null | undefined) => {
      const s = String(v ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const header = [
      'Mã công ty',
      'Tên công ty',
      'Mã số thuế',
      'Ngành nghề',
      'Trust',
      'Trạng thái',
      'Verified',
      'Trusted',
      'Thành viên',
      'Tin đang đăng',
      'Tổng tin',
      'Số dư Credit',
      'Gói Tin đăng',
      'Gói Săn',
      'CTV giới thiệu',
      'Ngày đăng ký',
    ];
    const rows = items.map((it) =>
      [
        it.code,
        it.name,
        it.taxCode ?? '',
        it.industry ?? '',
        it.trustScore,
        STATUS_LABEL[it.status],
        it.verified ? 'Có' : 'Không',
        it.trustedEmployer ? 'Có' : 'Không',
        it.memberCount,
        it.publishedJobCount,
        it.jobCount,
        it.creditBalance ?? 0,
        it.platformPlanName ?? 'Chưa gán',
        it.sourcingPlanName ?? 'Chưa gán',
        it.referredByCtvName || it.referredByCtvCode || '',
        formatDateShort(it.createdAt),
      ]
        .map(esc)
        .join(','),
    );
    const csv = `\uFEFF${[header.map(esc).join(','), ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inlink-companies-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function requestBulkAction(action: AdminBulkCompanyAction) {
    if (selectedIds.length === 0) return;
    setModalError(null);
    setActionNote('');
    const meta: Record<
      AdminBulkCompanyAction,
      { title: string; description: string; confirmLabel: string; tone: 'navy' | 'danger' }
    > = {
      suspend: {
        title: `Treo hàng loạt (${selectedIds.length} công ty)`,
        description: 'Mọi tin đang đăng của các công ty được chọn sẽ bị tạm ẩn.',
        confirmLabel: 'Treo hàng loạt',
        tone: 'navy',
      },
      activate: {
        title: `Kích hoạt lại (${selectedIds.length} công ty)`,
        description: 'Các công ty được chọn sẽ chuyển về trạng thái Hoạt động.',
        confirmLabel: 'Kích hoạt lại',
        tone: 'navy',
      },
      ban: {
        title: `Cấm hàng loạt (${selectedIds.length} công ty)`,
        description: 'Mọi tin đang đăng của các công ty được chọn sẽ bị đóng ngay lập tức.',
        confirmLabel: 'Cấm hàng loạt',
        tone: 'danger',
      },
      delete: {
        title: `Xoá mềm hàng loạt (${selectedIds.length} công ty)`,
        description:
          'Các công ty được chọn sẽ bị xoá mềm (Soft Delete), đóng mọi tin đang đăng và ghi Audit Log.',
        confirmLabel: 'Xoá hàng loạt',
        tone: 'danger',
      },
    };
    setPendingAction({
      kind: 'bulk',
      action,
      companyIds: [...selectedIds],
      ...meta[action],
    });
  }
  const pendingId = patchMutation.isPending
    ? patchMutation.variables?.id
    : deleteMutation.isPending
      ? deleteMutation.variables?.id
      : undefined;

  function requestStatusChange(item: AdminCompanyListItem, next: CompanyStatus) {
    setModalError(null);
    setActionNote('');
    if (next === CompanyStatus.Suspended) {
      setPendingAction({
        kind: 'status',
        company: item,
        nextStatus: next,
        title: 'Treo công ty tuyển dụng',
        description:
          'Mọi tin tuyển dụng đang đăng của công ty này sẽ bị tạm ẩn khỏi trang công khai.',
        confirmLabel: 'Xác nhận treo công ty',
        tone: 'navy',
      });
    } else if (next === CompanyStatus.Banned) {
      setPendingAction({
        kind: 'status',
        company: item,
        nextStatus: next,
        title: 'Cấm công ty trên nền tảng',
        description:
          'Mọi tin tuyển dụng đang đăng sẽ bị đóng ngay lập tức và gỡ khỏi chỉ mục tìm kiếm.',
        confirmLabel: 'Xác nhận cấm công ty',
        tone: 'danger',
      });
    } else {
      setPendingAction({
        kind: 'status',
        company: item,
        nextStatus: next,
        title: 'Kích hoạt lại công ty',
        description:
          'Công ty sẽ hoạt động trở lại. Các tin đã ẩn/đóng trước đó không tự mở lại — bạn có thể mở lại ở trang Tin tuyển dụng nếu cần.',
        confirmLabel: 'Kích hoạt lại',
        tone: 'navy',
      });
    }
  }

  function requestDeleteCompany(item: AdminCompanyListItem) {
    setModalError(null);
    setActionNote('');
    setPendingAction({
      kind: 'delete',
      company: item,
      title: 'Xoá mềm công ty (Soft Delete)',
      description:
        'Công ty sẽ bị ẩn khỏi danh sách quản lý, toàn bộ tin đang đăng sẽ bị đóng và thao tác được lưu vào Audit Log.',
      confirmLabel: 'Xoá công ty này',
      tone: 'danger',
    });
  }

  return (
    <AdminShell fullWidth>
      <div className="admin-dash-rise">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#E8872A]">Nền tảng</p>
        <h1 className="cms-page-title mt-1.5">Công ty</h1>
        <div className="brand-accent-bar mt-2" />
        <p className="cms-page-subtitle max-w-3xl">
          Quản trị toàn bộ doanh nghiệp NTD — theo dõi gói &amp; số dư Credit, sửa nhanh thông tin, treo / cấm / xoá công ty test. Đơn xin huy hiệu nằm ở{' '}
          <Link href="/admin/verification" className="font-semibold text-[#E8872A] hover:underline">
            Xác minh NTD
          </Link>
          .
        </p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <Stat label="Tổng" value={counts?.total} />
        <Stat label="Hoạt động" value={counts?.active} tone="emerald" />
        <Stat label="Chờ bàn giao" value={counts?.unclaimed} tone="amber" />
        <Stat label="Đang treo" value={counts?.suspended} tone="amber" />
        <Stat label="Đã cấm" value={counts?.banned} tone="rose" />
      </div>

      <div className="mt-5 flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.label}
            type="button"
            onClick={() => {
              setStatus(t.value);
              setOwnership('');
              setPage(1);
            }}
            className={clsx(
              'rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors',
              status === t.value && !ownership
                ? 'bg-[#072348] text-white shadow-[0_10px_20px_-12px_rgba(7,35,72,0.9)]'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-[#FFF8F1] hover:text-[#072348]',
            )}
          >
            {t.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            setStatus('');
            setOwnership((prev) => (prev === 'unclaimed' ? '' : 'unclaimed'));
            setPage(1);
          }}
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors',
            ownership === 'unclaimed'
              ? 'bg-[#E8872A] text-white shadow-sm'
              : 'bg-[#FFF8F1] text-[#B85D0B] ring-1 ring-[#FFD0A3] hover:bg-[#FFEAD4]',
          )}
        >
          <KeyRound className="h-3.5 w-3.5" />
          Chờ bàn giao ({counts?.unclaimed ?? 0})
        </button>
      </div>

      <form
        className="mt-4 flex flex-wrap items-center gap-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQ(qInput.trim());
        }}
      >
        <div className="relative min-w-[240px] flex-[2_1_260px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            className="pl-9"
            placeholder="Tìm tên công ty, mã COM, mã số thuế, ngành…"
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
          />
        </div>
        <div className="min-w-[165px] flex-[1_1_165px]">
          <Select
            value={verification}
            onChange={(e) => {
              setVerification(
                e.target.value as NonNullable<AdminCompanyListQuery['verification']> | '',
              );
              setPage(1);
            }}
          >
            <option value="">Mọi xác minh</option>
            <option value="verified">Đã xác minh (Verified)</option>
            <option value="unverified">Chưa xác minh</option>
            <option value="missing_tax">Thiếu mã số thuế</option>
          </Select>
        </div>
        <div className="min-w-[175px] flex-[1_1_175px]">
          <Select
            value={planFilter}
            onChange={(e) => {
              setPlanFilter(
                e.target.value as NonNullable<AdminCompanyListQuery['planFilter']> | '',
              );
              setPage(1);
            }}
          >
            <option value="">Mọi gói dịch vụ</option>
            <option value="paid">Có gói trả phí</option>
            <option value="free">Chỉ dùng Khám phá / Free</option>
            <option value="sourcing">Đang dùng gói Săn</option>
          </Select>
        </div>
        <div className="min-w-[175px] flex-[1_1_175px]">
          <Select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as NonNullable<AdminCompanyListQuery['sort']>);
              setPage(1);
            }}
          >
            <option value="newest">Mới đăng ký nhất</option>
            <option value="trust_desc">Trust cao → thấp</option>
            <option value="trust_asc">Trust thấp → cao</option>
            <option value="jobs_desc">Nhiều tin nhất</option>
          </Select>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="submit"
            variant="outline"
            className="shrink-0 !rounded-xl px-4 hover:!border-[#FFD0A3] hover:!bg-[#FFF8F1]"
          >
            Lọc
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={items.length === 0}
            onClick={exportCsv}
            title="Xuất danh sách đang hiển thị ra file CSV (Excel)"
            className="shrink-0 !rounded-xl px-3.5 hover:!border-[#FFD0A3] hover:!bg-[#FFF8F1]"
          >
            <Download className="h-4 w-4" /> Xuất CSV
          </Button>
        </div>
      </form>

      {selectedIds.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#072348] px-4 py-3 text-sm text-white shadow-sm">
          <span className="font-semibold">Đã chọn {selectedIds.length} công ty</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => requestBulkAction('suspend')}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <PauseCircle className="h-3.5 w-3.5" /> Treo hàng loạt
            </button>
            <button
              type="button"
              onClick={() => requestBulkAction('activate')}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <CheckCircle2 className="h-3.5 w-3.5" /> Kích hoạt
            </button>
            <button
              type="button"
              onClick={() => requestBulkAction('ban')}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <Ban className="h-3.5 w-3.5" /> Cấm hàng loạt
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

      {notice ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold text-emerald-700 hover:underline"
          >
            Đóng
          </button>
        </div>
      ) : null}

      {error && !detailId && !pendingAction ? (
        <p className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      ) : null}

      {isLoading ? (
        <div className="mt-6 space-y-2">
          <div className="admin-dash-skel h-12 rounded-xl" />
          <div className="admin-dash-skel h-12 rounded-xl" />
          <div className="admin-dash-skel h-12 rounded-xl" />
        </div>
      ) : items.length === 0 ? (
        <div className="mt-5 rounded-[1.15rem] border border-dashed border-[#FFD0A3] bg-[#FFF8F1] px-3 py-10 text-center text-sm text-slate-500">
          Không có công ty khớp bộ lọc.
        </div>
      ) : (
        <div className="admin-dash-card mt-5 overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
            <thead className="bg-[#f8fafc] text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-10 px-3 py-3">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả công ty trên trang"
                    checked={allVisibleSelected}
                    onChange={toggleAllVisible}
                    className="h-4 w-4 rounded border-slate-300 accent-[#072348]"
                  />
                </th>
                <th className="min-w-[270px] whitespace-nowrap px-3 py-3">Công ty</th>
                <th className="whitespace-nowrap px-3 py-3 text-center">Trust &amp; Huy hiệu</th>
                <th className="whitespace-nowrap px-3 py-3">Trạng thái</th>
                <th className="whitespace-nowrap px-3 py-3">TV / Tin / Credit</th>
                <th className="min-w-[210px] whitespace-nowrap px-3 py-3">Gói đăng ký</th>
                <th className="whitespace-nowrap px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {items.map((item) => {
                const busy = pendingId === item.id;
                const publicHref =
                  item.status === CompanyStatus.Active
                    ? `${siteUrl()}/cong-ty/${item.slug || item.id}`
                    : null;
                const platformExpiry = daysLeftBadge(item.platformPlanEndsAt);
                const sourcingExpiry = daysLeftBadge(item.sourcingPlanEndsAt);
                return (
                  <tr key={item.id} className="admin-dash-row align-top">
                    <td className="px-3 py-3.5">
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${item.name}`}
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggleRow(item.id)}
                        className="mt-1 h-4 w-4 rounded border-slate-300 accent-[#072348]"
                      />
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex items-start gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDetail(item.id, 'overview')}
                          className="text-left font-semibold leading-snug text-[#072348] transition hover:text-[#E8872A]"
                        >
                          {item.name}
                        </button>
                        {publicHref ? (
                          <a
                            href={publicHref}
                            target="_blank"
                            rel="noreferrer"
                            title="Mở trang công ty công khai"
                            className="mt-0.5 shrink-0 text-slate-400 hover:text-[#E8872A]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : null}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                        <span className="font-mono">{item.code}</span>
                        {item.taxCode ? (
                          <span className="font-mono text-slate-500">· MST {item.taxCode}</span>
                        ) : (
                          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                            Chưa có MST
                          </span>
                        )}
                        <span>· ĐK {formatDateShort(item.createdAt)}</span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                        {item.industry ? <span className="truncate max-w-[300px]">{item.industry}</span> : null}
                        {item.referredByCtvCode ? (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                            CTV: {item.referredByCtvName || item.referredByCtvCode}
                          </span>
                        ) : null}
                        {item.unclaimed ? (
                          <span className="rounded bg-[#FFF8F1] px-1.5 py-0.5 text-[10px] font-bold text-[#B85D0B] ring-1 ring-[#FFD0A3]">
                            Chờ bàn giao NTD
                          </span>
                        ) : null}
                        {item.contactPhone ? (
                          <span className="text-[11px] font-medium text-slate-500">
                            · HR: {item.contactPhone}
                          </span>
                        ) : null}
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-3 py-3.5 text-center">
                      <p className={clsx('text-sm font-bold tabular-nums', trustTone(item.trustScore))}>
                        {item.trustScore}
                      </p>
                      <div className="mt-1 flex items-center justify-center gap-1 text-[10px]">
                        {item.verified ? (
                          <span className="rounded bg-sky-50 px-1.5 py-0.5 font-semibold text-sky-700">
                            Verified
                          </span>
                        ) : null}
                        {item.trustedEmployer ? (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">
                            Trusted
                          </span>
                        ) : null}
                        {!item.verified && !item.trustedEmployer ? (
                          <span className="text-slate-300">—</span>
                        ) : null}
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-3 py-3.5">
                      <span
                        className={clsx(
                          'inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1',
                          statusBadge(item.status),
                        )}
                      >
                        {STATUS_LABEL[item.status]}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-3 py-3.5 text-xs">
                      <div className="flex items-center gap-1.5 text-slate-700">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Users className="h-3.5 w-3.5 text-slate-400" />
                          {item.memberCount} TV
                        </span>
                        <span className="text-slate-300">·</span>
                        <Link
                          href="/admin/jobs"
                          title="Quản lý tin tuyển dụng"
                          className="inline-flex items-center gap-1 font-semibold text-[#0B468C] hover:underline"
                        >
                          <Briefcase className="h-3.5 w-3.5" />
                          {item.publishedJobCount}/{item.jobCount} đăng
                        </Link>
                      </div>
                      <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-[#B85D0B]">
                        <Coins className="h-3.5 w-3.5 text-[#E8872A]" />
                        {(item.creditBalance ?? 0).toLocaleString('vi-VN')} Credit
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-3 py-3.5">
                      <div className="flex flex-col items-start gap-1">
                        <div className="flex items-center gap-1.5">
                          <PlanTag label={item.platformPlanName} empty="Chưa gán gói tin" />
                          {platformExpiry ? (
                            <span
                              className={clsx(
                                'text-[10px]',
                                platformExpiry.warn ? 'font-semibold text-rose-600' : 'text-slate-400',
                              )}
                            >
                              {platformExpiry.label}
                            </span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <PlanTag label={item.sourcingPlanName} empty="Chưa gán gói Săn" muted />
                          {sourcingExpiry ? (
                            <span
                              className={clsx(
                                'text-[10px]',
                                sourcingExpiry.warn ? 'font-semibold text-rose-600' : 'text-slate-400',
                              )}
                            >
                              {sourcingExpiry.label}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {item.unclaimed ? (
                          <button
                            type="button"
                            onClick={() => setHandoverTarget(item)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#E8872A] px-2.5 text-xs font-semibold text-white transition hover:bg-[#d6781f]"
                          >
                            <KeyRound className="h-3.5 w-3.5" /> Bàn giao
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openDetail(item.id, 'overview')}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#072348] transition hover:border-[#0B468C] hover:bg-slate-50"
                        >
                          <Eye className="h-3.5 w-3.5 text-[#0B468C]" /> Xem
                        </button>
                        <div className="flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white divide-x divide-slate-200">
                          <button
                            type="button"
                            title="Sửa nhanh thông tin công ty"
                            aria-label="Sửa nhanh thông tin công ty"
                            onClick={() => openDetail(item.id, 'edit')}
                            className="inline-flex h-8 w-8 items-center justify-center text-slate-600 transition hover:bg-slate-50 hover:text-[#072348]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Chọn / đổi gói đăng ký"
                            aria-label="Chọn gói"
                            onClick={() => setPicking(item)}
                            className="inline-flex h-8 w-8 items-center justify-center text-[#E8872A] transition hover:bg-[#FFF8F1] hover:text-[#B85D0B]"
                          >
                            <Package className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Cộng / trừ Credit nhanh"
                            aria-label="Cộng / trừ Credit nhanh"
                            onClick={() => openDetail(item.id, 'credit')}
                            className="inline-flex h-8 w-8 items-center justify-center text-amber-600 transition hover:bg-amber-50 hover:text-amber-800"
                          >
                            <Coins className="h-3.5 w-3.5" />
                          </button>
                          {item.status !== CompanyStatus.Active ? (
                            <button
                              type="button"
                              title="Kích hoạt lại công ty"
                              aria-label="Kích hoạt lại"
                              disabled={busy}
                              onClick={() => requestStatusChange(item, CompanyStatus.Active)}
                              className="inline-flex h-8 w-8 items-center justify-center text-emerald-600 transition hover:bg-emerald-50 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              title="Treo công ty (tạm ẩn tin)"
                              aria-label="Treo công ty"
                              disabled={busy}
                              onClick={() => requestStatusChange(item, CompanyStatus.Suspended)}
                              className="inline-flex h-8 w-8 items-center justify-center text-amber-600 transition hover:bg-amber-50 disabled:opacity-50"
                            >
                              <PauseCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {item.status !== CompanyStatus.Banned ? (
                            <button
                              type="button"
                              title="Cấm công ty (đóng tin)"
                              aria-label="Cấm công ty"
                              disabled={busy}
                              onClick={() => requestStatusChange(item, CompanyStatus.Banned)}
                              className="inline-flex h-8 w-8 items-center justify-center text-slate-500 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            title="Xoá mềm công ty rác / test"
                            aria-label="Xoá mềm công ty"
                            disabled={busy}
                            onClick={() => requestDeleteCompany(item)}
                            className="inline-flex h-8 w-8 items-center justify-center text-rose-500 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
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
      )}

      {data && data.total > data.limit ? (
        <div className="mt-4 flex items-center justify-between text-sm text-slate-500">
          <span>
            {data.total} công ty · trang {data.page}/{totalPages}
          </span>
          <div className="flex gap-2">
            <Button type="button" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Trước
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Sau
            </Button>
          </div>
        </div>
      ) : null}

      {/* Quick Detail & Quick Edit Drawer */}
      {detailId ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
          onClick={() => setDetailId(null)}
        >
          <div
            className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E8872A]">
                  Hồ sơ doanh nghiệp
                </p>
                <h2 className="mt-0.5 truncate text-base font-bold text-[#072348]">
                  {detailQuery.data?.name ?? 'Đang tải…'}
                </h2>
                {detailQuery.data ? (
                  <p className="truncate text-xs text-slate-500">
                    <span className="font-mono">{detailQuery.data.code}</span>
                    {detailQuery.data.taxCode ? ` · MST ${detailQuery.data.taxCode}` : ' · Chưa có MST'}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setDetailId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 text-sm">
              {detailQuery.isLoading ? (
                <div className="space-y-2.5">
                  <div className="admin-dash-skel h-20 rounded-xl" />
                  <div className="admin-dash-skel h-36 rounded-xl" />
                </div>
              ) : detailQuery.data ? (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerError(null);
                        setDrawerTab('overview');
                      }}
                      className={clsx(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                        drawerTab === 'overview'
                          ? 'bg-[#072348] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                      )}
                    >
                      <Eye className="h-3.5 w-3.5" /> Tổng quan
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
                      <Pencil className="h-3.5 w-3.5" /> Sửa nhanh thông tin
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerError(null);
                        setDrawerTab('credit');
                      }}
                      className={clsx(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                        drawerTab === 'credit'
                          ? 'bg-[#E8872A] text-white'
                          : 'bg-[#FFF8F1] text-[#B85D0B] ring-1 ring-[#FFD0A3] hover:bg-[#FFEAD4]',
                      )}
                    >
                      <Coins className="h-3.5 w-3.5" /> Cộng / Trừ Credit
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

                  {drawerTab === 'credit' ? (
                    <form
                      className="space-y-4 rounded-2xl border border-[#FFD0A3] bg-[#FFF8F1]/60 p-4"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const amount = Math.floor(Number(creditAmount));
                        if (!Number.isFinite(amount) || amount <= 0) {
                          setDrawerError('Số Credit phải lớn hơn 0');
                          return;
                        }
                        if (!creditReason.trim()) {
                          setDrawerError('Vui lòng nhập lý do điều chỉnh Credit');
                          return;
                        }
                        const delta = creditMode === 'add' ? amount : -amount;
                        creditMutation.mutate({
                          companyId: detailQuery.data!.id,
                          creditDelta: delta,
                          reason: creditReason.trim(),
                        });
                      }}
                    >
                      <div className="flex items-center justify-between rounded-xl bg-white px-3.5 py-2.5 text-xs ring-1 ring-slate-200/70">
                        <span className="text-slate-500">Số dư Credit hiện tại</span>
                        <span className="text-base font-bold text-[#E8872A]">
                          {(detailQuery.data.creditBalance ?? 0).toLocaleString('vi-VN')} Credit
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setCreditMode('add')}
                          className={clsx(
                            'rounded-xl px-3 py-2 text-xs font-semibold transition',
                            creditMode === 'add'
                              ? 'bg-emerald-600 text-white shadow-sm'
                              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50',
                          )}
                        >
                          + Cộng thêm Credit
                        </button>
                        <button
                          type="button"
                          onClick={() => setCreditMode('deduct')}
                          className={clsx(
                            'rounded-xl px-3 py-2 text-xs font-semibold transition',
                            creditMode === 'deduct'
                              ? 'bg-rose-600 text-white shadow-sm'
                              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50',
                          )}
                        >
                          − Trừ bớt Credit
                        </button>
                      </div>

                      <label className="block text-xs font-semibold text-[#072348]">
                        Số lượng Credit
                        <Input
                          type="number"
                          min={1}
                          max={100000}
                          required
                          className="mt-1 bg-white"
                          value={creditAmount}
                          onChange={(e) => setCreditAmount(e.target.value)}
                        />
                      </label>

                      <label className="block text-xs font-semibold text-[#072348]">
                        Lý do điều chỉnh (bắt buộc — ghi sổ cái Credit &amp; Audit Log)
                        <Input
                          required
                          className="mt-1 bg-white"
                          value={creditReason}
                          onChange={(e) => setCreditReason(e.target.value)}
                          placeholder="VD: Tặng 20 Credit khuyến mãi khai trương / Bù Credit do lỗi..."
                        />
                      </label>

                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setDrawerTab('overview')}
                        >
                          Huỷ
                        </Button>
                        <button
                          type="submit"
                          disabled={creditMutation.isPending}
                          className={clsx(
                            'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50',
                            creditMode === 'add'
                              ? 'bg-[#E8872A] hover:bg-[#d6781f]'
                              : 'bg-rose-600 hover:bg-rose-700',
                          )}
                        >
                          <Coins className="h-3.5 w-3.5" />
                          {creditMutation.isPending
                            ? 'Đang xử lý…'
                            : creditMode === 'add'
                              ? 'Cộng Credit ngay'
                              : 'Trừ Credit ngay'}
                        </button>
                      </div>
                    </form>
                  ) : drawerTab === 'edit' && editDraft ? (
                    <form
                      className="space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const parsedTrust = Math.min(
                          100,
                          Math.max(0, Math.round(Number(editDraft.trustScore) || 0)),
                        );
                        patchMutation.mutate({
                          id: detailQuery.data!.id,
                          body: {
                            name: editDraft.name.trim(),
                            taxCode: editDraft.taxCode.trim() || null,
                            industry: editDraft.industry.trim() || null,
                            website: editDraft.website.trim() || null,
                            address: editDraft.address.trim() || null,
                            trustScore: parsedTrust,
                            verified: editDraft.verified,
                            trustedEmployer: editDraft.trustedEmployer,
                            note: editDraft.note.trim() || undefined,
                          },
                        });
                      }}
                    >
                      <label className="block text-xs font-semibold text-[#072348]">
                        Tên công ty
                        <Input
                          className="mt-1"
                          value={editDraft.name}
                          onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                          required
                          minLength={2}
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block text-xs font-semibold text-[#072348]">
                          Mã số thuế
                          <Input
                            className="mt-1"
                            value={editDraft.taxCode}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, taxCode: e.target.value })
                            }
                            placeholder="VD: 0108582106"
                          />
                        </label>
                        <label className="block text-xs font-semibold text-[#072348]">
                          Điểm tín nhiệm (0–100)
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            className="mt-1"
                            value={editDraft.trustScore}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, trustScore: e.target.value })
                            }
                          />
                        </label>
                      </div>
                      <label className="block text-xs font-semibold text-[#072348]">
                        Ngành nghề
                        <Input
                          className="mt-1"
                          value={editDraft.industry}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, industry: e.target.value })
                          }
                        />
                      </label>
                      <label className="block text-xs font-semibold text-[#072348]">
                        Website
                        <Input
                          className="mt-1"
                          value={editDraft.website}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, website: e.target.value })
                          }
                          placeholder="https://..."
                        />
                      </label>
                      <label className="block text-xs font-semibold text-[#072348]">
                        Địa chỉ
                        <Input
                          className="mt-1"
                          value={editDraft.address}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, address: e.target.value })
                          }
                        />
                      </label>
                      <div className="flex flex-wrap gap-4 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-[#072348]">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={editDraft.verified}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, verified: e.target.checked })
                            }
                            className="h-4 w-4 rounded border-slate-300 accent-[#072348]"
                          />
                          Huy hiệu Verified
                        </label>
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={editDraft.trustedEmployer}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, trustedEmployer: e.target.checked })
                            }
                            className="h-4 w-4 rounded border-slate-300 accent-[#072348]"
                          />
                          Trusted Employer
                        </label>
                      </div>
                      <label className="block text-xs font-semibold text-[#072348]">
                        Ghi chú Audit (tuỳ chọn)
                        <Input
                          className="mt-1"
                          value={editDraft.note}
                          onChange={(e) => setEditDraft({ ...editDraft, note: e.target.value })}
                          placeholder="VD: Bổ sung MST theo GPKD đã đối chiếu..."
                        />
                      </label>
                      <div className="flex justify-end gap-2 pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setDrawerTab('overview')}
                        >
                          Huỷ
                        </Button>
                        <button
                          type="submit"
                          disabled={patchMutation.isPending}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#072348] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0B468C] disabled:opacity-50"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {patchMutation.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-4 text-xs sm:grid-cols-3">
                        <div>
                          <p className="text-slate-400">Trạng thái</p>
                          <span
                            className={clsx(
                              'mt-1 inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1',
                              statusBadge(detailQuery.data.status),
                            )}
                          >
                            {STATUS_LABEL[detailQuery.data.status]}
                          </span>
                        </div>
                        <div>
                          <p className="text-slate-400">Điểm tín nhiệm</p>
                          <p
                            className={clsx(
                              'mt-0.5 text-base font-bold',
                              trustTone(detailQuery.data.trustScore),
                            )}
                          >
                            {detailQuery.data.trustScore}/100
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Số dư Credit</p>
                          <p className="mt-0.5 text-base font-bold text-[#E8872A]">
                            {(detailQuery.data.creditBalance ?? 0).toLocaleString('vi-VN')}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Gói Tin đăng</p>
                          <p className="mt-0.5 font-semibold text-[#072348]">
                            {detailQuery.data.platformPlanName ?? 'Chưa gán'}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Gói Săn nhân sự</p>
                          <p className="mt-0.5 font-semibold text-[#072348]">
                            {detailQuery.data.sourcingPlanName ?? 'Chưa gán'}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Ngày đăng ký</p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {formatDateShort(detailQuery.data.createdAt)}
                          </p>
                        </div>
                        {detailQuery.data.referredByCtvCode ? (
                          <div className="col-span-2 sm:col-span-3">
                            <p className="text-slate-400">CTV giới thiệu</p>
                            <p className="mt-0.5 font-semibold text-indigo-700">
                              {detailQuery.data.referredByCtvName} ({detailQuery.data.referredByCtvCode})
                            </p>
                          </div>
                        ) : null}
                        {detailQuery.data.address ? (
                          <div className="col-span-2 sm:col-span-3">
                            <p className="text-slate-400">Địa chỉ</p>
                            <p className="mt-0.5 text-slate-700">{detailQuery.data.address}</p>
                          </div>
                        ) : null}
                      </div>

                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#072348]">
                          Thành viên ({detailQuery.data.members.length})
                        </h3>
                        {detailQuery.data.members.length === 0 ? (
                          <p className="mt-1.5 text-xs text-slate-400">Chưa có thành viên.</p>
                        ) : (
                          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100 bg-white">
                            {detailQuery.data.members.map((m) => (
                              <li key={m.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-slate-800">{m.displayName}</p>
                                  <p className="truncate text-[11px] text-slate-400">{m.email}</p>
                                </div>
                                <span className="shrink-0 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                  {m.roleInCompany}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#072348]">
                          Tin tuyển dụng ({detailQuery.data.jobs.length})
                        </h3>
                        {detailQuery.data.jobs.length === 0 ? (
                          <p className="mt-1.5 text-xs text-slate-400">Chưa có tin tuyển dụng nào.</p>
                        ) : (
                          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100 bg-white">
                            {detailQuery.data.jobs.slice(0, 8).map((j) => (
                              <li key={j.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                                <div className="min-w-0">
                                  <p className="truncate font-semibold text-[#072348]">{j.title}</p>
                                  <p className="font-mono text-[10px] text-slate-400">
                                    {j.code} · {formatDateShort(j.publishedAt)}
                                  </p>
                                </div>
                                <span
                                  className={clsx(
                                    'shrink-0 rounded px-2 py-0.5 text-[10px] font-semibold',
                                    j.status === JobStatus.Published
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-slate-100 text-slate-600',
                                  )}
                                >
                                  {j.status}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </>
                  )}
                </>
              ) : (
                <p className="text-sm text-rose-600">Không tải được chi tiết công ty.</p>
              )}
            </div>

            {detailQuery.data ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
                <Link
                  href={`/admin/companies/${detailQuery.data.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B468C] hover:underline"
                >
                  Mở trang chi tiết đầy đủ <ExternalLink className="h-3.5 w-3.5" />
                </Link>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    className="px-3 py-1.5 text-xs"
                    onClick={() => setPicking(detailQuery.data!)}
                  >
                    <Package className="h-3.5 w-3.5 text-[#E8872A]" /> Chọn gói
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setHandoverTarget(detailQuery.data!)}
                  >
                    <KeyRound className="h-3.5 w-3.5 text-[#E8872A]" /> Bàn giao NTD
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="border-rose-200 px-3 py-1.5 text-xs text-rose-600 hover:bg-rose-50"
                    onClick={() => requestDeleteCompany(detailQuery.data!)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Xoá mềm
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Confirm Modal kèm lý do Audit Log */}
      {pendingAction ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
          onClick={() => {
            if (!patchMutation.isPending && !deleteMutation.isPending && !bulkMutation.isPending) {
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
                patchMutation.isPending || deleteMutation.isPending || bulkMutation.isPending;
              return (
                <>
                  <h3 className="text-base font-bold text-[#072348]">{pendingAction.title}</h3>
                  <p className="mt-1 text-xs font-semibold text-slate-700">
                    {pendingAction.kind === 'bulk'
                      ? `Áp dụng cho ${pendingAction.companyIds.length} công ty đã chọn`
                      : `${pendingAction.company.code} · ${pendingAction.company.name}`}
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
                      placeholder="VD: Công ty test nội bộ, tin tuyển dụng vi phạm, chưa cung cấp GPKD..."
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
                        if (pendingAction.kind === 'status') {
                          patchMutation.mutate({
                            id: pendingAction.company.id,
                            body: { status: pendingAction.nextStatus, note },
                          });
                        } else if (pendingAction.kind === 'bulk') {
                          bulkMutation.mutate({
                            companyIds: pendingAction.companyIds,
                            action: pendingAction.action,
                            note,
                          });
                        } else {
                          deleteMutation.mutate({ id: pendingAction.company.id, note });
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
      ) : null}

      {picking ? (
        <PlanPicker
          company={picking}
          onClose={() => setPicking(null)}
          onSaved={async () => {
            setPicking(null);
            setError(null);
            setNotice('Đã cập nhật gói dịch vụ cho công ty.');
            await qc.invalidateQueries({ queryKey: ['admin-companies'] });
            if (detailId) await qc.invalidateQueries({ queryKey: ['admin-company', detailId] });
          }}
          onError={(message) => setError(message)}
        />
      ) : null}

      {handoverTarget ? (
        <HandoverCompanyModal
          company={handoverTarget}
          onClose={() => setHandoverTarget(null)}
          onHandedOver={async (res) => {
            setError(null);
            setNotice(
              `Đã bàn giao công ty ${res.company.name} cho ${res.userEmail}${res.userCreated ? ' (đã tạo tài khoản NTD mới)' : ''}.`,
            );
            await qc.invalidateQueries({ queryKey: ['admin-companies'] });
            if (detailId) await qc.invalidateQueries({ queryKey: ['admin-company', detailId] });
          }}
        />
      ) : null}
    </AdminShell>
  );
}

function HandoverCompanyModal({
  company,
  onClose,
  onHandedOver,
}: {
  company: AdminCompanyListItem;
  onClose: () => void;
  onHandedOver: (res: AdminHandoverCompanyResponse) => Promise<void>;
}) {
  const [email, setEmail] = useState(company.contactEmail ?? '');
  const [displayName, setDisplayName] = useState(company.hrName ?? '');
  const [password, setPassword] = useState('');
  const [sendEmail, setSendEmail] = useState(true);
  const [note, setNote] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<AdminHandoverCompanyResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      handoverAdminCompany(company.id, {
        email: email.trim(),
        displayName: displayName.trim(),
        password: password.trim() || undefined,
        sendEmail,
        note: note.trim() || undefined,
      }),
    onSuccess: async (res) => {
      setErr(null);
      setResult(res);
      await onHandedOver(res);
    },
    onError: (e) => {
      setErr(e instanceof ApiError ? e.message : 'Không thể bàn giao quyền sở hữu công ty');
    },
  });

  const zaloHandoverMsg = result
    ? `Chào anh/chị ${result.userDisplayName}, đội ngũ inlink.vn đã bàn giao quyền quản trị hồ sơ doanh nghiệp "${result.company.name}" cho anh/chị.\n\nĐăng nhập Cổng Nhà tuyển dụng: ${result.portalLoginUrl}\nEmail: ${result.userEmail}${result.temporaryPassword ? `\nMật khẩu tạm: ${result.temporaryPassword}` : ' (dùng mật khẩu tài khoản hiện có)'}\n\nAnh/chị đăng nhập là thấy ngay toàn bộ tin tuyển dụng và hồ sơ ứng viên đã nộp nhé!`
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      onClick={() => !mutation.isPending && onClose()}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#E8872A]">
              Bàn giao quyền sở hữu công ty
            </p>
            <h3 className="mt-0.5 text-base font-bold text-[#072348]">{company.name}</h3>
            <p className="text-[11px] text-slate-400">
              {company.code}
              {company.contactPhone ? ` · SĐT HR: ${company.contactPhone}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {result ? (
          <div className="mt-4 space-y-3 text-xs">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
              <p className="font-bold">Bàn giao thành công cho {result.userEmail}!</p>
              <p className="mt-1">
                {result.userCreated
                  ? 'Hệ thống đã tự tạo tài khoản Nhà tuyển dụng mới và gắn làm Quản trị công ty.'
                  : 'Đã gắn tài khoản Nhà tuyển dụng hiện có làm Quản trị công ty.'}
                {result.emailSent ? ' Đã gửi email thông báo tới HR.' : ''}
              </p>
            </div>

            {result.temporaryPassword ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1">
                <p>
                  Email: <strong>{result.userEmail}</strong>
                </p>
                <p>
                  Mật khẩu tạm:{' '}
                  <code className="rounded bg-[#FFF8F1] px-1.5 py-0.5 font-mono font-bold text-[#B85D0B]">
                    {result.temporaryPassword}
                  </code>
                </p>
              </div>
            ) : null}

            <div className="rounded-xl border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#072348]">Tin nhắn Zalo bàn giao cho HR</span>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      void navigator.clipboard.writeText(zaloHandoverMsg);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#E8872A] px-2.5 py-1 font-semibold text-white hover:bg-[#d6781f]"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Đã copy!' : 'Copy Zalo'}
                </button>
              </div>
              <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 p-2.5 font-sans text-[11px] leading-relaxed text-slate-700">
                {zaloHandoverMsg}
              </pre>
            </div>

            <div className="flex justify-end pt-1">
              <Button type="button" onClick={onClose}>
                Đóng
              </Button>
            </div>
          </div>
        ) : (
          <form
            className="mt-4 space-y-3 text-xs"
            onSubmit={(e) => {
              e.preventDefault();
              setErr(null);
              if (!email.trim() || !displayName.trim()) {
                setErr('Vui lòng nhập đầy đủ Email và Tên HR/NTD.');
                return;
              }
              mutation.mutate();
            }}
          >
            <label className="block font-semibold text-[#072348]">
              Email thật của HR / NTD *
              <Input
                type="email"
                className="mt-1"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="hr@doanhnghiep.vn"
                autoFocus
              />
            </label>
            <label className="block font-semibold text-[#072348]">
              Tên người tiếp quản (HR / Giám đốc) *
              <Input
                className="mt-1"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="VD: Nguyễn Thị Lan"
              />
            </label>
            <label className="block font-semibold text-[#072348]">
              Mật khẩu tạm (để trống = tự sinh ngẫu nhiên nếu tạo mới)
              <Input
                className="mt-1"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="VD: Inlink@2026 (tuỳ chọn)"
              />
            </label>
            <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={sendEmail}
                onChange={(e) => setSendEmail(e.target.checked)}
                className="h-4 w-4 accent-[#E8872A]"
              />
              Gửi email bàn giao kèm link đăng nhập tới HR
            </label>
            <label className="block font-semibold text-[#072348]">
              Ghi chú Audit (tuỳ chọn)
              <Input
                className="mt-1"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Chị Lan xác nhận qua Zalo ngày 24/12..."
              />
            </label>

            {err ? (
              <p className="rounded-lg bg-rose-50 px-3 py-2 font-medium text-rose-700">{err}</p>
            ) : null}

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" disabled={mutation.isPending} onClick={onClose}>
                Huỷ
              </Button>
              <button
                type="submit"
                disabled={mutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E8872A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#d6781f] disabled:opacity-50"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {mutation.isPending ? 'Đang bàn giao…' : 'Xác nhận bàn giao'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

function PlanTag({ label, empty, muted = false }: { label: string | null; empty: string; muted?: boolean }) {
  if (!label) {
    return <span className="text-[11px] text-slate-400">{empty}</span>;
  }
  return (
    <span
      className={clsx(
        'inline-flex max-w-full truncate rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1',
        muted
          ? 'bg-violet-50 text-violet-800 ring-violet-100'
          : 'bg-sky-50 text-sky-800 ring-sky-100',
      )}
    >
      {label}
    </span>
  );
}

function addMonthsToDateInput(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

function PlanPicker({
  company,
  onClose,
  onSaved,
  onError,
}: {
  company: AdminCompanyListItem;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const { data: platforms, isLoading: loadingPlatforms } = useQuery({
    queryKey: ['admin-billing-platform-plans', 'active'],
    queryFn: () => fetchAdminPlatformPlans(false),
  });
  const { data: sourcings, isLoading: loadingSourcing } = useQuery({
    queryKey: ['admin-billing-sourcing-plans', 'active'],
    queryFn: () => fetchAdminSourcingPlans(false),
  });
  const { data: currentAssignment, isLoading: loadingAssignment } = useQuery({
    queryKey: ['admin-company-plan', company.id],
    queryFn: () => fetchAdminCompanyPlan(company.id),
  });

  const activePlatforms = (platforms ?? []).filter((p) => p.isActive);
  const activeSourcing = (sourcings ?? []).filter((p) => p.isActive);
  const [platformId, setPlatformId] = useState<string | null>(null);
  const [sourcingId, setSourcingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [customJobPostQuota, setCustomJobPostQuota] = useState<string>('');
  const [customCreditQuota, setCustomCreditQuota] = useState<string>('');
  const [customDurationDays, setCustomDurationDays] = useState<string>('90');
  const [endsAtDate, setEndsAtDate] = useState<string>(() => addMonthsToDateInput(12));
  const [contractNote, setContractNote] = useState<string>('');
  const [initializedAssignment, setInitializedAssignment] = useState(false);

  const selectedPlatform =
    platformId ??
    activePlatforms.find((p) => p.code === company.platformPlanCode)?.id ??
    activePlatforms.find((p) => p.code === 'KHAM_PHA')?.id ??
    activePlatforms[0]?.id ??
    '';
  const selectedPlatformObj = activePlatforms.find((p) => p.id === selectedPlatform) ?? null;
  const isEnterpriseSelected = selectedPlatformObj?.code === 'ENTERPRISE';

  useEffect(() => {
    if (initializedAssignment || loadingAssignment || loadingPlatforms) return;
    const enterpriseTemplate = activePlatforms.find((p) => p.code === 'ENTERPRISE');
    if (currentAssignment?.planCode === 'ENTERPRISE') {
      setCustomJobPostQuota(
        currentAssignment.customJobPostQuota != null ? String(currentAssignment.customJobPostQuota) : '',
      );
      setCustomCreditQuota(
        currentAssignment.customCreditQuota != null ? String(currentAssignment.customCreditQuota) : '',
      );
      setCustomDurationDays(
        currentAssignment.customDurationDays != null ? String(currentAssignment.customDurationDays) : '',
      );
      setEndsAtDate(currentAssignment.endsAt ? currentAssignment.endsAt.slice(0, 10) : '');
      setContractNote(currentAssignment.note ?? '');
    } else if (enterpriseTemplate) {
      if (enterpriseTemplate.creditQuota != null) {
        setCustomCreditQuota(String(enterpriseTemplate.creditQuota));
      }
      if (enterpriseTemplate.durationDays != null) {
        setCustomDurationDays(String(enterpriseTemplate.durationDays));
      }
    }
    setInitializedAssignment(true);
  }, [activePlatforms, currentAssignment, initializedAssignment, loadingAssignment, loadingPlatforms]);

  const selectedSourcing =
    sourcingId ??
    (company.sourcingPlanCode
      ? (activeSourcing.find((p) => p.code === company.sourcingPlanCode)?.id ?? '')
      : '');

  async function save() {
    if (!selectedPlatform) {
      onError('Chưa có gói nền tảng đang bật để gán.');
      return;
    }
    setSaving(true);
    try {
      const toNullableInt = (raw: string): number | null => {
        const trimmed = raw.trim();
        if (!trimmed) return null;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : null;
      };

      await assignAdminCompanyPlan(
        isEnterpriseSelected
          ? {
              companyId: company.id,
              planId: selectedPlatform,
              endsAt: endsAtDate ? new Date(`${endsAtDate}T23:59:59.999Z`).toISOString() : null,
              isActive: true,
              note: contractNote.trim() || 'SuperAdmin kích hoạt hợp đồng Enterprise',
              customJobPostQuota: toNullableInt(customJobPostQuota),
              customCreditQuota: toNullableInt(customCreditQuota),
              customDurationDays: toNullableInt(customDurationDays),
            }
          : {
              companyId: company.id,
              planId: selectedPlatform,
              isActive: true,
              note: 'SuperAdmin gán từ danh sách công ty',
            },
      );
      if (selectedSourcing) {
        await assignAdminCompanySourcingPlan({
          companyId: company.id,
          planId: selectedSourcing,
          isActive: true,
          note: 'SuperAdmin gán từ danh sách công ty',
        });
      } else if (company.sourcingPlanCode) {
        await unassignAdminCompanySourcingPlan(company.id);
      }
      await onSaved();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : 'Gán gói thất bại');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#E8872A]">Gói đăng ký</p>
            <h2 className="mt-1 text-lg font-bold text-[#072348]">{company.name}</h2>
            <p className="mt-1 text-xs text-slate-500">
              Tick một gói tin và, nếu cần, một gói Săn. Lưu là gán ngay cho NTD.
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>

        {loadingPlatforms || loadingSourcing || loadingAssignment ? (
          <div className="admin-dash-skel mt-4 h-24" />
        ) : (
          <>
            <fieldset className="mt-4">
              <legend className="text-xs font-semibold uppercase tracking-wide text-slate-500">Gói tin đăng</legend>
              <div className="mt-2 space-y-1.5">
                {activePlatforms.map((plan) => (
                  <label
                    key={plan.id}
                    className={clsx(
                      'flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 transition hover:bg-slate-50',
                      selectedPlatform === plan.id && plan.code === 'ENTERPRISE' && 'bg-amber-50/70 ring-1 ring-amber-200',
                    )}
                  >
                    <input
                      type="radio"
                      name="platform-plan"
                      checked={selectedPlatform === plan.id}
                      onChange={() => setPlatformId(plan.id)}
                    />
                    <span className="text-sm font-medium text-slate-800">{plan.name}</span>
                    <span className="text-[11px] text-slate-400">{plan.code}</span>
                    {plan.code === 'ENTERPRISE' ? (
                      <span className="ml-auto rounded-full bg-[#072348] px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        Hợp đồng riêng
                      </span>
                    ) : null}
                  </label>
                ))}
              </div>
            </fieldset>

            {isEnterpriseSelected ? (
              <div className="mt-4 rounded-xl border border-[#123d73]/20 bg-gradient-to-b from-slate-50 to-amber-50/30 p-3.5">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#072348] text-amber-300">
                    <Building2 className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-[#072348]">
                      Thông số Hợp đồng Enterprise cho {company.name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Áp dụng độc lập cho công ty này, không ảnh hưởng Bảng giá chung hay công ty khác.
                    </p>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <label className="text-xs font-semibold text-slate-700">Ngày kết thúc hợp đồng</label>
                      <div className="flex flex-wrap gap-1">
                        {[
                          { label: '3 tháng', months: 3 },
                          { label: '6 tháng', months: 6 },
                          { label: '12 tháng', months: 12 },
                        ].map((preset) => (
                          <button
                            key={preset.months}
                            type="button"
                            onClick={() => setEndsAtDate(addMonthsToDateInput(preset.months))}
                            className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#072348] hover:border-amber-300 hover:bg-amber-50"
                          >
                            +{preset.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setEndsAtDate('')}
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-100"
                        >
                          Vô thời hạn
                        </button>
                      </div>
                    </div>
                    <Input
                      type="date"
                      className="mt-1"
                      value={endsAtDate}
                      onChange={(e) => setEndsAtDate(e.target.value)}
                    />
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      Để trống nếu hợp đồng không giới hạn ngày kết thúc. Khi hết hạn hệ thống tự chuyển về gói Khám phá.
                    </p>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700">Số tin đăng đồng thời</label>
                    <Input
                      type="number"
                      min={1}
                      className="mt-1"
                      placeholder="Trống = Không giới hạn (∞)"
                      value={customJobPostQuota}
                      onChange={(e) => setCustomJobPostQuota(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700">Credit cấp theo hợp đồng</label>
                    <Input
                      type="number"
                      min={0}
                      className="mt-1"
                      placeholder="VD: 500"
                      value={customCreditQuota}
                      onChange={(e) => setCustomCreditQuota(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700">Hạn hiển thị mỗi tin (ngày)</label>
                    <Input
                      type="number"
                      min={1}
                      className="mt-1"
                      placeholder="VD: 90 (Trống = Không giới hạn)"
                      value={customDurationDays}
                      onChange={(e) => setCustomDurationDays(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700">Mã hợp đồng / Ghi chú</label>
                    <Input
                      className="mt-1"
                      placeholder="VD: HĐ 15/2026/INLINK"
                      value={contractNote}
                      onChange={(e) => setContractNote(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            ) : null}

            <fieldset className="mt-4">
              <legend className="text-xs font-semibold uppercase tracking-wide text-slate-500">Gói Săn</legend>
              <div className="mt-2 space-y-1.5">
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                  <input
                    type="radio"
                    name="sourcing-plan"
                    checked={selectedSourcing === ''}
                    onChange={() => setSourcingId('')}
                  />
                  <span className="text-sm text-slate-700">Không gán gói Săn</span>
                </label>
                {activeSourcing.map((plan) => (
                  <label key={plan.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                    <input
                      type="radio"
                      name="sourcing-plan"
                      checked={selectedSourcing === plan.id}
                      onChange={() => setSourcingId(plan.id)}
                    />
                    <span className="text-sm font-medium text-slate-800">{plan.name}</span>
                    <span className="text-[11px] text-slate-400">{plan.code}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Huỷ
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving || !selectedPlatform}>
            {saving ? 'Đang lưu…' : isEnterpriseSelected ? 'Lưu hợp đồng Enterprise' : 'Gán gói'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone = 'slate',
}: {
  label: string;
  value?: number;
  tone?: 'slate' | 'emerald' | 'amber' | 'rose';
}) {
  const num = {
    slate: 'text-[#072348]',
    emerald: 'text-emerald-600',
    amber: 'text-amber-600',
    rose: 'text-rose-600',
  }[tone];
  return (
    <Card className="admin-dash-card px-3.5 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className={clsx('mt-0.5 text-xl font-bold', num)}>{value ?? '—'}</p>
    </Card>
  );
}
