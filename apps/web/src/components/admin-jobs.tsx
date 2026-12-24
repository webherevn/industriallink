'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Package,
  Pencil,
  Rocket,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  AdminJobAction,
  JobModerationStatus,
  JobStatus,
  jobPublicPath,
  type AdminJobDetailView,
  type AdminJobListItem,
  type AdminJobListQuery,
} from '@industriallink/contracts';
import { AdminShell } from '@/components/admin-shell';
import { SafeHtml, looksLikeHtml } from '@/components/render-safe-html';
import { Button, Card, Input, Select } from '@/components/ui';
import { ApiError } from '@/lib/api';
import {
  actAdminJob,
  boostAdminJob,
  bulkActAdminJobs,
  fetchAdminJobDetail,
  fetchAdminJobs,
  updateAdminJob,
} from '@/lib/admin-jobs';
import { siteUrl } from '@/lib/public-paths';

const STATUS_TABS: Array<{ value: JobStatus | ''; label: string }> = [
  { value: '', label: 'Tất cả' },
  { value: JobStatus.Published, label: 'Đang đăng' },
  { value: JobStatus.Paused, label: 'Đang ẩn' },
  { value: JobStatus.Draft, label: 'Nháp' },
  { value: JobStatus.Closed, label: 'Đã đóng' },
];

const STATUS_LABEL: Record<JobStatus, string> = {
  [JobStatus.Draft]: 'Nháp',
  [JobStatus.Published]: 'Đang đăng',
  [JobStatus.Paused]: 'Đang ẩn',
  [JobStatus.Closed]: 'Đã đóng',
};

const MOD_LABEL: Record<JobModerationStatus, string> = {
  [JobModerationStatus.Draft]: 'Chưa gửi duyệt',
  [JobModerationStatus.Pending]: 'Đang chờ AI',
  [JobModerationStatus.ApprovedAuto]: 'AI duyệt',
  [JobModerationStatus.NeedsManualReview]: 'Cần duyệt tay',
  [JobModerationStatus.RejectedAuto]: 'AI chặn',
  [JobModerationStatus.ApprovedManual]: 'Duyệt tay',
  [JobModerationStatus.RejectedManual]: 'Từ chối tay',
};

const ACTION_META: Record<
  AdminJobAction,
  { title: string; description: string; confirmLabel: string; tone: 'navy' | 'danger' }
> = {
  [AdminJobAction.Hide]: {
    title: 'Ẩn tin tuyển dụng',
    description: 'Tin sẽ tạm ẩn khỏi trang công khai. Có thể hiện lại bất kỳ lúc nào.',
    confirmLabel: 'Xác nhận ẩn tin',
    tone: 'navy',
  },
  [AdminJobAction.Unhide]: {
    title: 'Hiện lại tin tuyển dụng',
    description: 'Tin sẽ hiển thị trở lại trên trang tìm việc công khai.',
    confirmLabel: 'Xác nhận hiện lại',
    tone: 'navy',
  },
  [AdminJobAction.Close]: {
    title: 'Đóng tin tuyển dụng',
    description: 'Tin sẽ đóng và ngừng nhận hồ sơ ứng viên mới.',
    confirmLabel: 'Xác nhận đóng tin',
    tone: 'navy',
  },
  [AdminJobAction.Requeue]: {
    title: 'Đẩy lại hàng đợi kiểm duyệt',
    description: 'Tin sẽ tạm gỡ khỏi trang công khai và đưa lại hàng đợi AI / duyệt tay.',
    confirmLabel: 'Đẩy kiểm duyệt',
    tone: 'navy',
  },
  [AdminJobAction.Delete]: {
    title: 'Xoá tin tuyển dụng (Soft Delete)',
    description:
      'Tin sẽ bị xoá khỏi danh sách công khai và trang quản lý. Thao tác được ghi lại trong Audit Log.',
    confirmLabel: 'Xoá tin này',
    tone: 'danger',
  },
};

function statusBadge(status: JobStatus): string {
  switch (status) {
    case JobStatus.Published:
      return 'bg-emerald-50 text-emerald-700 ring-emerald-100';
    case JobStatus.Paused:
      return 'bg-amber-50 text-amber-700 ring-amber-100';
    case JobStatus.Closed:
      return 'bg-slate-100 text-slate-600 ring-slate-200';
    default:
      return 'bg-sky-50 text-sky-700 ring-sky-100';
  }
}

function modBadge(status: JobModerationStatus): string {
  switch (status) {
    case JobModerationStatus.ApprovedAuto:
    case JobModerationStatus.ApprovedManual:
      return 'bg-emerald-50 text-emerald-700 ring-emerald-100';
    case JobModerationStatus.NeedsManualReview:
      return 'bg-amber-50 text-amber-800 ring-amber-100';
    case JobModerationStatus.RejectedAuto:
    case JobModerationStatus.RejectedManual:
      return 'bg-rose-50 text-rose-700 ring-rose-100';
    case JobModerationStatus.Pending:
      return 'bg-violet-50 text-violet-700 ring-violet-100';
    default:
      return 'bg-slate-50 text-slate-600 ring-slate-200';
  }
}

function formatDateShort(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatDateTimeShort(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatSalaryBrief(min: number | null, max: number | null): string {
  if (min && max) return `${min}–${max} triệu`;
  if (min) return `Từ ${min} triệu`;
  if (max) return `Đến ${max} triệu`;
  return 'Thỏa thuận';
}

function daysLeftText(iso: string | null): { label: string; warn: boolean } | null {
  if (!iso) return null;
  const diff = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  if (diff < 0) return { label: `Hết hạn ${Math.abs(diff)}n`, warn: true };
  if (diff === 0) return { label: 'Hết hạn hôm nay', warn: true };
  return { label: `Còn ${diff} ngày`, warn: diff <= 5 };
}

export function AdminJobsPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<JobStatus | ''>('');
  const [moderationStatus, setModerationStatus] = useState<JobModerationStatus | ''>('');
  const [companyId, setCompanyId] = useState('');
  const [jobTrack, setJobTrack] = useState<'' | 'sales' | 'technical'>('');
  const [sort, setSort] = useState<NonNullable<AdminJobListQuery['sort']>>('newest');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [drawerNotice, setDrawerNotice] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Selection for Bulk Actions
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pendingBulkAction, setPendingBulkAction] = useState<AdminJobAction | null>(null);

  // Quick-view Drawer, Quick Edit, Boost/Extend & Action Confirm Modal
  const [detailJobId, setDetailJobId] = useState<string | null>(null);
  const [drawerMode, setDrawerMode] = useState<'view' | 'edit' | 'boost'>('view');
  const [editDraft, setEditDraft] = useState<{
    title: string;
    location: string;
    salaryMin: string;
    salaryMax: string;
    deadline: string;
    description: string;
    requirements: string;
    benefits: string;
    note: string;
  } | null>(null);
  const [boostTop, setBoostTop] = useState(true);
  const [extendDays, setExtendDays] = useState('');
  const [boostNote, setBoostNote] = useState('');
  const [pendingAction, setPendingAction] = useState<{
    item: AdminJobListItem;
    action: AdminJobAction;
  } | null>(null);
  const [actionNote, setActionNote] = useState('');

  const query = useMemo<AdminJobListQuery>(
    () => ({
      status: status || undefined,
      moderationStatus: moderationStatus || undefined,
      companyId: companyId || undefined,
      jobTrack: jobTrack || undefined,
      sort,
      q: q || undefined,
      page,
      limit: 50,
    }),
    [status, moderationStatus, companyId, jobTrack, sort, q, page],
  );

  const { data, isLoading } = useQuery({
    queryKey: ['admin-jobs', query],
    queryFn: () => fetchAdminJobs(query),
    refetchInterval: 30_000,
  });

  const detailQuery = useQuery({
    queryKey: ['admin-job-detail', detailJobId],
    queryFn: () => fetchAdminJobDetail(detailJobId!),
    enabled: Boolean(detailJobId),
  });

  const actMutation = useMutation({
    mutationFn: (vars: { jobId: string; action: AdminJobAction; note?: string }) =>
      actAdminJob(vars.jobId, { action: vars.action, note: vars.note }),
    onSuccess: async (_res, vars) => {
      setError(null);
      setModalError(null);
      setPendingAction(null);
      setActionNote('');
      if (vars.action === AdminJobAction.Delete) {
        setSelectedIds((prev) => prev.filter((id) => id !== vars.jobId));
        if (detailJobId === vars.jobId) {
          setDetailJobId(null);
        }
      }
      await qc.invalidateQueries({ queryKey: ['admin-jobs'] });
      if (detailJobId === vars.jobId && vars.action !== AdminJobAction.Delete) {
        await qc.invalidateQueries({ queryKey: ['admin-job-detail', detailJobId] });
      }
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Thao tác thất bại';
      setModalError(msg);
      setError(msg);
    },
  });

  const bulkMutation = useMutation({
    mutationFn: (vars: { jobIds: string[]; action: AdminJobAction; note?: string }) =>
      bulkActAdminJobs(vars),
    onSuccess: async (res) => {
      setError(null);
      setModalError(null);
      setPendingBulkAction(null);
      setActionNote('');
      setSelectedIds([]);
      setNotice(
        `Đã xử lý hàng loạt ${res.succeeded}/${res.total} tin${res.failed > 0 ? ` (${res.failed} tin lỗi)` : ''}.`,
      );
      await qc.invalidateQueries({ queryKey: ['admin-jobs'] });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Thao tác hàng loạt thất bại';
      setModalError(msg);
      setError(msg);
    },
  });

  const editMutation = useMutation({
    mutationFn: (vars: { jobId: string; draft: NonNullable<typeof editDraft> }) =>
      updateAdminJob(vars.jobId, {
        title: vars.draft.title.trim(),
        location: vars.draft.location.trim() || null,
        salaryMin: vars.draft.salaryMin.trim() ? Number(vars.draft.salaryMin) : null,
        salaryMax: vars.draft.salaryMax.trim() ? Number(vars.draft.salaryMax) : null,
        deadline: vars.draft.deadline.trim() || null,
        description: vars.draft.description.trim(),
        requirements: vars.draft.requirements.trim() || null,
        benefits: vars.draft.benefits.trim() || null,
        note: vars.draft.note.trim() || undefined,
      }),
    onSuccess: async () => {
      setError(null);
      setDrawerError(null);
      setDrawerMode('view');
      setNotice('Đã lưu chỉnh sửa nhanh JD và ghi Audit Log.');
      await qc.invalidateQueries({ queryKey: ['admin-jobs'] });
      if (detailJobId) await qc.invalidateQueries({ queryKey: ['admin-job-detail', detailJobId] });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Không lưu được chỉnh sửa JD';
      setDrawerError(msg);
    },
  });

  const rawExtendTrim = extendDays.trim();
  const parsedExtendDays = rawExtendTrim ? Number(rawExtendTrim) : 0;
  const extendDaysInvalid =
    rawExtendTrim !== '' &&
    (!Number.isInteger(parsedExtendDays) || parsedExtendDays < 0 || parsedExtendDays > 90);
  const validExtendDays =
    !extendDaysInvalid && parsedExtendDays >= 1 && parsedExtendDays <= 90
      ? parsedExtendDays
      : undefined;

  const boostMutation = useMutation({
    mutationFn: (vars: {
      jobId: string;
      boostTop: boolean;
      extendDays?: number;
      note?: string;
    }) =>
      boostAdminJob(vars.jobId, {
        boostTop: vars.boostTop,
        ...(vars.extendDays ? { extendDays: vars.extendDays } : {}),
        ...(vars.note ? { note: vars.note } : {}),
      }),
    onSuccess: async (updated, vars) => {
      setError(null);
      setDrawerError(null);
      setDrawerMode('view');
      setBoostNote('');
      setExtendDays('');
      const parts: string[] = [];
      if (vars.boostTop) parts.push('Đẩy Top lên đầu danh sách');
      if (vars.extendDays) parts.push(`gia hạn thêm ${vars.extendDays} ngày`);
      const msg = `Đã áp dụng ${parts.join(' & ')} cho tin ${updated.code}.`;
      setDrawerNotice(msg);
      setNotice(msg);
      qc.setQueryData(['admin-job-detail', updated.id], updated);
      await qc.invalidateQueries({ queryKey: ['admin-jobs'] });
    },
    onError: (err) => {
      setDrawerNotice(null);
      const msg = err instanceof ApiError ? err.message : 'Không thể Đẩy Top / Gia hạn tin';
      setDrawerError(msg);
    },
  });

  const counts = data?.counts;
  const items = data?.items ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const pendingId = actMutation.isPending ? actMutation.variables?.jobId : undefined;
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

  function openDetail(jobId: string, mode: 'view' | 'edit' | 'boost' = 'view') {
    setDrawerError(null);
    setDrawerNotice(null);
    setDetailJobId(jobId);
    setDrawerMode(mode);
    setEditDraft(null);
    if (mode === 'boost') {
      setBoostTop(true);
      setExtendDays('');
      setBoostNote('');
    }
  }

  function startQuickEdit(detail: AdminJobDetailView) {
    setDrawerError(null);
    setEditDraft({
      title: detail.title,
      location: detail.location ?? '',
      salaryMin: detail.salaryMin != null ? String(detail.salaryMin) : '',
      salaryMax: detail.salaryMax != null ? String(detail.salaryMax) : '',
      deadline: detail.deadline ? detail.deadline.slice(0, 10) : '',
      description: detail.description ?? '',
      requirements: detail.requirements ?? '',
      benefits: detail.benefits ?? '',
      note: '',
    });
    setDrawerMode('edit');
  }

  useEffect(() => {
    if (drawerMode === 'edit' && !editDraft && detailQuery.data && detailQuery.data.id === detailJobId) {
      startQuickEdit(detailQuery.data);
    }
  }, [drawerMode, editDraft, detailQuery.data, detailJobId]);

  function exportCsv() {
    if (items.length === 0) return;
    const esc = (v: string | number | null | undefined) => {
      const s = String(v ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const header = [
      'Mã tin',
      'Tiêu đề',
      'Công ty',
      'Lĩnh vực',
      'Địa điểm',
      'Gói',
      'Số ứng viên',
      'Lượt xem',
      'Trạng thái',
      'Kiểm duyệt',
      'Risk',
      'Ngày đăng',
    ];
    const rows = items.map((it) =>
      [
        it.code,
        it.title,
        it.companyName,
        it.jobTrack === 'technical' ? 'Kỹ thuật' : it.jobTrack === 'sales' ? 'Kinh doanh' : '',
        it.location ?? '',
        it.packageName ?? 'Chưa gắn gói',
        it.applicantCount,
        it.viewCount,
        STATUS_LABEL[it.status],
        MOD_LABEL[it.moderationStatus],
        it.aiRiskScore ?? '',
        formatDateShort(it.publishedAt ?? it.createdAt),
      ]
        .map(esc)
        .join(','),
    );
    const csv = `\uFEFF${[header.map(esc).join(','), ...rows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inlink-jobs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function openConfirm(item: AdminJobListItem, action: AdminJobAction) {
    setModalError(null);
    setActionNote('');
    setPendingAction({ item, action });
  }

  function applySearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setQ(qInput.trim());
  }

  return (
    <AdminShell fullWidth>
      <div className="admin-dash-rise flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#E8872A]">Nền tảng</p>
          <h1 className="cms-page-title mt-1.5">Tất cả tin tuyển dụng</h1>
          <div className="brand-accent-bar mt-2" />
          <p className="cms-page-subtitle max-w-3xl">
            Quản trị toàn bộ tin trên nền tảng — xem nhanh JD, theo dõi gói &amp; số ứng viên, ẩn / đóng / đẩy duyệt / xoá tin rác. Hàng duyệt tay nằm ở{' '}
            <Link href="/admin/moderation" className="font-semibold text-[#E8872A] hover:underline">
              Duyệt tin
            </Link>
            .
          </p>
        </div>
        <Link
          href="/admin/jobs/quick-post"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#E8872A] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#d6781f]"
        >
          <Rocket className="h-4 w-4" /> Đăng tin hộ nhanh (Facebook)
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Tổng" value={counts?.total} />
        <Stat label="Đang đăng" value={counts?.published} tone="emerald" />
        <Stat label="Đang ẩn" value={counts?.paused} tone="amber" />
        <Stat label="Nháp" value={counts?.draft} />
        <Stat label="Đã đóng" value={counts?.closed} />
        <Stat label="Cần duyệt tay" value={counts?.needsManualReview} tone="rose" />
      </div>

      <div className="mt-5 flex flex-wrap gap-1.5">
        {STATUS_TABS.map((t) => (
          <button
            key={t.label}
            type="button"
            onClick={() => {
              setStatus(t.value);
              setPage(1);
            }}
            className={clsx(
              'rounded-full px-3 py-1.5 text-[13px] font-semibold transition-colors',
              status === t.value
                ? 'bg-[#072348] text-white shadow-[0_10px_20px_-12px_rgba(7,35,72,0.9)]'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-[#FFF8F1] hover:text-[#072348]',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <form onSubmit={applySearch} className="mt-4 flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[240px] flex-[2_1_260px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            className="pl-9"
            placeholder="Tìm tiêu đề, mã tin, công ty…"
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
          />
        </div>
        <div className="min-w-[155px] flex-[1_1_155px]">
          <Select
            value={moderationStatus}
            onChange={(e) => {
              setModerationStatus(e.target.value as JobModerationStatus | '');
              setPage(1);
            }}
          >
            <option value="">Mọi kiểm duyệt</option>
            {Object.values(JobModerationStatus).map((s) => (
              <option key={s} value={s}>
                {MOD_LABEL[s]}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-[155px] flex-[1_1_155px]">
          <Select
            value={jobTrack}
            onChange={(e) => {
              setJobTrack(e.target.value as '' | 'sales' | 'technical');
              setPage(1);
            }}
          >
            <option value="">Mọi lĩnh vực</option>
            <option value="sales">Kinh doanh (Sales B2B)</option>
            <option value="technical">Kỹ thuật</option>
          </Select>
        </div>
        <div className="min-w-[180px] flex-[1.2_1_180px]">
          <Select
            value={companyId}
            onChange={(e) => {
              setCompanyId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Mọi công ty</option>
            {(data?.companies ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-[155px] flex-[1_1_155px]">
          <Select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as NonNullable<AdminJobListQuery['sort']>);
              setPage(1);
            }}
          >
            <option value="newest">Mới nhất</option>
            <option value="risk_desc">Risk cao nhất</option>
            <option value="applicants_desc">Nhiều UV nhất</option>
            <option value="applicants_asc">Ít UV nhất</option>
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

      {selectedIds.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#072348] px-4 py-3 text-sm text-white shadow-sm">
          <span className="font-semibold">Đã chọn {selectedIds.length} tin tuyển dụng</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setActionNote('');
                setPendingBulkAction(AdminJobAction.Hide);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <EyeOff className="h-3.5 w-3.5" /> Ẩn hàng loạt
            </button>
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setActionNote('');
                setPendingBulkAction(AdminJobAction.Unhide);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <Eye className="h-3.5 w-3.5" /> Hiện hàng loạt
            </button>
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setActionNote('');
                setPendingBulkAction(AdminJobAction.Close);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <XCircle className="h-3.5 w-3.5" /> Đóng hàng loạt
            </button>
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setActionNote('');
                setPendingBulkAction(AdminJobAction.Requeue);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Đẩy duyệt
            </button>
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setActionNote('');
                setPendingBulkAction(AdminJobAction.Delete);
              }}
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

      {error ? (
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
          Không có tin khớp bộ lọc.
        </div>
      ) : (
        <div className="admin-dash-card mt-5 overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
            <thead className="bg-[#f8fafc] text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-10 px-3 py-3">
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả tin trên trang"
                    checked={allVisibleSelected}
                    onChange={toggleAllVisible}
                    className="h-4 w-4 rounded border-slate-300 accent-[#072348]"
                  />
                </th>
                <th className="min-w-[270px] whitespace-nowrap px-3 py-3">Tin tuyển dụng</th>
                <th className="min-w-[210px] whitespace-nowrap px-3 py-3">Công ty</th>
                <th className="min-w-[175px] whitespace-nowrap px-3 py-3">Gói &amp; Hiệu quả</th>
                <th className="whitespace-nowrap px-3 py-3">Trạng thái</th>
                <th className="min-w-[185px] whitespace-nowrap px-3 py-3">Kiểm duyệt</th>
                <th className="whitespace-nowrap px-3 py-3 text-center">Risk</th>
                <th className="whitespace-nowrap px-3 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {items.map((item) => {
                const busy = pendingId === item.id;
                const publicHref =
                  item.status === JobStatus.Published && item.slug
                    ? `${siteUrl()}${jobPublicPath(item)}`
                    : null;
                const expiry = daysLeftText(item.packageExpiresAt);
                const zeroAppPublished =
                  item.status === JobStatus.Published &&
                  item.applicantCount === 0 &&
                  item.publishedAt &&
                  Date.now() - new Date(item.publishedAt).getTime() > 3 * 86_400_000;

                return (
                  <tr key={item.id} className="admin-dash-row align-top">
                    <td className="px-3 py-3.5">
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${item.title}`}
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggleRow(item.id)}
                        className="mt-1 h-4 w-4 rounded border-slate-300 accent-[#072348]"
                      />
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="flex items-start gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDetail(item.id)}
                          className="text-left font-semibold leading-snug text-[#072348] transition hover:text-[#E8872A]"
                        >
                          {item.title}
                        </button>
                        {publicHref ? (
                          <a
                            href={publicHref}
                            target="_blank"
                            rel="noreferrer"
                            title="Mở trang tin công khai"
                            className="mt-0.5 shrink-0 text-slate-400 hover:text-[#E8872A]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : null}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                        <span className="font-mono">{item.code}</span>
                        {item.jobTrack ? (
                          <span
                            className={clsx(
                              'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                              item.jobTrack === 'technical'
                                ? 'bg-teal-50 text-teal-700'
                                : 'bg-sky-50 text-sky-700',
                            )}
                          >
                            {item.jobTrack === 'technical' ? 'Kỹ thuật' : 'Kinh doanh'}
                          </span>
                        ) : null}
                        <span>· Đăng {formatDateShort(item.publishedAt ?? item.createdAt)}</span>
                      </div>
                      {item.location ? (
                        <p className="mt-0.5 max-w-[340px] truncate text-[11px] text-slate-400">
                          {item.location}
                        </p>
                      ) : null}
                    </td>

                    <td className="px-3 py-3.5">
                      <p className="font-medium leading-snug text-slate-800">{item.companyName}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Tín nhiệm {item.companyTrustScore}
                        {item.submittedByEmail ? ` · ${item.submittedByEmail}` : ''}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-3 py-3.5">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#072348]">
                        <Package className="h-3.5 w-3.5 shrink-0 text-[#E8872A]" />
                        <span>{item.packageName ?? 'Chưa gắn gói'}</span>
                      </div>
                      {expiry ? (
                        <p
                          className={clsx(
                            'mt-0.5 text-[11px]',
                            expiry.warn ? 'font-semibold text-rose-600' : 'text-slate-400',
                          )}
                        >
                          {expiry.label}
                        </p>
                      ) : null}
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                        <Link
                          href={`/admin/applications?jobId=${item.id}`}
                          title="Xem danh sách ứng viên đã nộp vào tin này"
                          className={clsx(
                            'inline-flex items-center gap-1 font-semibold hover:underline',
                            zeroAppPublished
                              ? 'text-amber-700'
                              : item.applicantCount > 0
                                ? 'text-[#0B468C]'
                                : 'text-slate-700',
                          )}
                        >
                          <Users className="h-3 w-3 shrink-0" />
                          {item.applicantCount} UV
                        </Link>
                        <span>· {item.viewCount} lượt xem</span>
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

                    <td className="px-3 py-3.5">
                      <span
                        className={clsx(
                          'inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1',
                          modBadge(item.moderationStatus),
                        )}
                      >
                        {MOD_LABEL[item.moderationStatus]}
                      </span>
                      {item.aiReason ? (
                        <p className="mt-1 max-w-[230px] text-[11px] leading-snug text-slate-500 line-clamp-2">
                          {item.aiReason}
                        </p>
                      ) : null}
                    </td>

                    <td className="whitespace-nowrap px-3 py-3.5 text-center font-mono text-[13px] text-slate-600">
                      {item.aiRiskScore ?? '—'}
                    </td>

                    <td className="whitespace-nowrap px-3 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDetail(item.id, 'view')}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-[#072348] transition hover:border-[#0B468C] hover:bg-slate-50"
                        >
                          <FileText className="h-3.5 w-3.5 text-[#0B468C]" /> Xem JD
                        </button>
                        {item.status === JobStatus.Published ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openConfirm(item, AdminJobAction.Hide)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-50"
                          >
                            <EyeOff className="h-3.5 w-3.5" /> Ẩn
                          </button>
                        ) : null}
                        {item.status === JobStatus.Paused ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openConfirm(item, AdminJobAction.Unhide)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
                          >
                            <Eye className="h-3.5 w-3.5" /> Hiện
                          </button>
                        ) : null}
                        <div className="flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white divide-x divide-slate-200">
                          <button
                            type="button"
                            title="Sửa nhanh JD"
                            aria-label="Sửa nhanh JD"
                            onClick={() => openDetail(item.id, 'edit')}
                            className="inline-flex h-8 w-8 items-center justify-center text-slate-600 transition hover:bg-slate-50 hover:text-[#072348]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Đẩy Top / Gia hạn hiển thị"
                            aria-label="Đẩy Top / Gia hạn hiển thị"
                            onClick={() => openDetail(item.id, 'boost')}
                            className="inline-flex h-8 w-8 items-center justify-center text-[#E8872A] transition hover:bg-[#FFF8F1] hover:text-[#B85D0B]"
                          >
                            <Rocket className="h-3.5 w-3.5" />
                          </button>
                          {item.status !== JobStatus.Closed ? (
                            <button
                              type="button"
                              title="Đóng tin"
                              aria-label="Đóng tin"
                              disabled={busy}
                              onClick={() => openConfirm(item, AdminJobAction.Close)}
                              className="inline-flex h-8 w-8 items-center justify-center text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            title="Đẩy lại hàng đợi kiểm duyệt"
                            aria-label="Đẩy lại hàng đợi kiểm duyệt"
                            disabled={busy}
                            onClick={() => openConfirm(item, AdminJobAction.Requeue)}
                            className="inline-flex h-8 w-8 items-center justify-center text-slate-500 transition hover:bg-slate-100 hover:text-[#072348] disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Xoá tin (Soft Delete)"
                            aria-label="Xoá tin (Soft Delete)"
                            disabled={busy}
                            onClick={() => openConfirm(item, AdminJobAction.Delete)}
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
            {data.total} tin · trang {data.page}/{totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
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

      {/* Drawer xem nhanh chi tiết JD */}
      {detailJobId ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
          onClick={() => setDetailJobId(null)}
        >
          <div
            className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E8872A]">
                  Xem nhanh tin tuyển dụng
                </p>
                <h2 className="mt-0.5 text-base font-bold text-[#072348]">
                  {detailQuery.data?.title ?? 'Đang tải…'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setDetailJobId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 text-sm">
              {detailQuery.isLoading ? (
                <div className="space-y-2">
                  <div className="admin-dash-skel h-16 rounded-xl" />
                  <div className="admin-dash-skel h-40 rounded-xl" />
                </div>
              ) : detailQuery.data ? (
                <>
                  {/* Thanh chuyển chế độ Xem / Sửa nhanh JD / Đẩy Top & Gia hạn */}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerError(null);
                        setDrawerMode('view');
                      }}
                      className={clsx(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                        drawerMode === 'view'
                          ? 'bg-[#072348] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                      )}
                    >
                      <FileText className="h-3.5 w-3.5" /> Nội dung JD
                    </button>
                    <button
                      type="button"
                      onClick={() => startQuickEdit(detailQuery.data!)}
                      className={clsx(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                        drawerMode === 'edit'
                          ? 'bg-[#072348] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                      )}
                    >
                      <Pencil className="h-3.5 w-3.5" /> Sửa nhanh JD
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerError(null);
                        setDrawerNotice(null);
                        setBoostTop(true);
                        setExtendDays('');
                        setBoostNote('');
                        setDrawerMode('boost');
                      }}
                      className={clsx(
                        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition',
                        drawerMode === 'boost'
                          ? 'bg-[#E8872A] text-white'
                          : 'bg-[#FFF8F1] text-[#B85D0B] ring-1 ring-[#FFD0A3] hover:bg-[#FFEAD4]',
                      )}
                    >
                      <Rocket className="h-3.5 w-3.5" /> Đẩy Top / Gia hạn
                    </button>
                  </div>

                  {drawerNotice ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                      <span>{drawerNotice}</span>
                      <button
                        type="button"
                        onClick={() => setDrawerNotice(null)}
                        className="shrink-0 font-semibold text-emerald-700 hover:underline"
                      >
                        Đóng
                      </button>
                    </div>
                  ) : null}

                  {drawerError ? (
                    <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                      {drawerError}
                    </p>
                  ) : null}

                  {drawerMode === 'edit' && editDraft ? (
                    <form
                      className="space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        editMutation.mutate({ jobId: detailQuery.data!.id, draft: editDraft });
                      }}
                    >
                      <label className="block text-xs font-semibold text-[#072348]">
                        Tiêu đề tin tuyển dụng
                        <Input
                          className="mt-1"
                          value={editDraft.title}
                          onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                          required
                        />
                      </label>
                      <label className="block text-xs font-semibold text-[#072348]">
                        Địa điểm làm việc
                        <Input
                          className="mt-1"
                          value={editDraft.location}
                          onChange={(e) => setEditDraft({ ...editDraft, location: e.target.value })}
                        />
                      </label>
                      <div className="grid grid-cols-3 gap-2.5">
                        <label className="block text-xs font-semibold text-[#072348]">
                          Lương từ (triệu)
                          <Input
                            type="number"
                            min={0}
                            className="mt-1"
                            value={editDraft.salaryMin}
                            onChange={(e) => setEditDraft({ ...editDraft, salaryMin: e.target.value })}
                          />
                        </label>
                        <label className="block text-xs font-semibold text-[#072348]">
                          Đến (triệu)
                          <Input
                            type="number"
                            min={0}
                            className="mt-1"
                            value={editDraft.salaryMax}
                            onChange={(e) => setEditDraft({ ...editDraft, salaryMax: e.target.value })}
                          />
                        </label>
                        <label className="block text-xs font-semibold text-[#072348]">
                          Hạn nộp
                          <Input
                            type="date"
                            className="mt-1"
                            value={editDraft.deadline}
                            onChange={(e) => setEditDraft({ ...editDraft, deadline: e.target.value })}
                          />
                        </label>
                      </div>
                      <label className="block text-xs font-semibold text-[#072348]">
                        Mô tả công việc
                        <textarea
                          rows={5}
                          required
                          value={editDraft.description}
                          onChange={(e) => setEditDraft({ ...editDraft, description: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#0B468C]"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-[#072348]">
                        Yêu cầu ứng viên
                        <textarea
                          rows={4}
                          value={editDraft.requirements}
                          onChange={(e) => setEditDraft({ ...editDraft, requirements: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#0B468C]"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-[#072348]">
                        Quyền lợi
                        <textarea
                          rows={3}
                          value={editDraft.benefits}
                          onChange={(e) => setEditDraft({ ...editDraft, benefits: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#0B468C]"
                        />
                      </label>
                      <label className="block text-xs font-semibold text-[#072348]">
                        Ghi chú Audit (tuỳ chọn)
                        <Input
                          className="mt-1"
                          placeholder="VD: Hỗ trợ chuẩn hoá tiêu đề SEO cho NTD..."
                          value={editDraft.note}
                          onChange={(e) => setEditDraft({ ...editDraft, note: e.target.value })}
                        />
                      </label>
                      <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => setDrawerMode('view')}>
                          Huỷ
                        </Button>
                        <button
                          type="submit"
                          disabled={editMutation.isPending}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#072348] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0B468C] disabled:opacity-50"
                        >
                          <Save className="h-3.5 w-3.5" />
                          {editMutation.isPending ? 'Đang lưu…' : 'Lưu chỉnh sửa JD'}
                        </button>
                      </div>
                    </form>
                  ) : drawerMode === 'boost' ? (
                    <form
                      noValidate
                      className="space-y-4 rounded-2xl border border-[#FFD0A3] bg-[#FFF8F1]/60 p-4"
                      onSubmit={(e) => {
                        e.preventDefault();
                        setDrawerError(null);
                        setDrawerNotice(null);
                        if (extendDaysInvalid) {
                          setDrawerError('Số ngày gia hạn phải là số nguyên từ 1 đến 90 (hoặc để trống).');
                          return;
                        }
                        if (!boostTop && !validExtendDays) {
                          setDrawerError('Cần chọn Đẩy Top hoặc nhập số ngày gia hạn thêm (1–90 ngày).');
                          return;
                        }
                        boostMutation.mutate({
                          jobId: detailQuery.data!.id,
                          boostTop,
                          extendDays: validExtendDays,
                          note: boostNote.trim() || undefined,
                        });
                      }}
                    >
                      <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-[#FFD0A3]/70 bg-white/90 p-3 text-xs sm:grid-cols-3">
                        <div>
                          <p className="text-[11px] text-slate-400">Đăng / Đẩy Top gần nhất</p>
                          <p className="mt-0.5 font-semibold text-[#072348]">
                            {formatDateTimeShort(detailQuery.data.publishedAt)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-400">Hạn nộp hồ sơ</p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {formatDateShort(detailQuery.data.deadline)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-400">Hạn gói tin</p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {detailQuery.data.packageExpiresAt
                              ? formatDateShort(detailQuery.data.packageExpiresAt)
                              : 'Không giới hạn'}
                          </p>
                        </div>
                      </div>

                      <label className="flex cursor-pointer items-start gap-2.5 text-xs font-semibold text-[#072348]">
                        <input
                          type="checkbox"
                          checked={boostTop}
                          onChange={(e) => setBoostTop(e.target.checked)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#E8872A]"
                        />
                        <span>
                          Đẩy tin lên đầu trang (Boost Top)
                          <span className="mt-0.5 block font-normal text-slate-500">
                            Làm mới thời điểm đăng tin lên hiện tại để tin nổi lên đầu danh sách việc làm.
                          </span>
                        </span>
                      </label>

                      <div className="space-y-2">
                        <label className="block text-xs font-semibold text-[#072348]">
                          Cộng thêm ngày hiển thị &amp; hạn nộp (1–90 ngày, bỏ trống nếu chỉ Đẩy Top)
                          <Input
                            type="number"
                            min={0}
                            max={90}
                            step={1}
                            className="mt-1 bg-white"
                            value={extendDays}
                            onChange={(e) => {
                              setDrawerError(null);
                              setExtendDays(e.target.value);
                            }}
                            placeholder="Để trống nếu chỉ Đẩy Top, hoặc nhập 7, 14, 30..."
                          />
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            { label: 'Không gia hạn', value: '' },
                            { label: '+7 ngày', value: '7' },
                            { label: '+14 ngày', value: '14' },
                            { label: '+30 ngày', value: '30' },
                          ].map((opt) => (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => {
                                setDrawerError(null);
                                setExtendDays(opt.value);
                              }}
                              className={clsx(
                                'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                                extendDays === opt.value
                                  ? 'border-[#E8872A] bg-[#E8872A] text-white'
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-[#FFD0A3] hover:text-[#B85D0B]',
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <label className="block text-xs font-semibold text-[#072348]">
                        Ghi chú Audit (tuỳ chọn)
                        <Input
                          className="mt-1 bg-white"
                          value={boostNote}
                          onChange={(e) => setBoostNote(e.target.value)}
                          placeholder="VD: Bù 7 ngày hiển thị cho khách VIP..."
                        />
                      </label>
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="outline" onClick={() => setDrawerMode('view')}>
                          Huỷ
                        </Button>
                        <button
                          type="submit"
                          disabled={
                            boostMutation.isPending ||
                            extendDaysInvalid ||
                            (!boostTop && !validExtendDays)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#E8872A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#d6781f] disabled:opacity-50"
                        >
                          <Rocket className="h-3.5 w-3.5" />
                          {boostMutation.isPending ? 'Đang áp dụng…' : 'Áp dụng ngay'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-4 text-xs sm:grid-cols-3">
                        <div>
                          <p className="text-slate-400">Mã tin</p>
                          <p className="mt-0.5 font-mono font-semibold text-[#072348]">
                            {detailQuery.data.code}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Công ty</p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {detailQuery.data.companyName}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Mức lương</p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {formatSalaryBrief(detailQuery.data.salaryMin, detailQuery.data.salaryMax)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Gói gắn tin</p>
                          <p className="mt-0.5 font-semibold text-[#072348]">
                            {detailQuery.data.packageName ?? 'Chưa gắn gói'}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Đăng / Đẩy Top</p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {formatDateTimeShort(detailQuery.data.publishedAt)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Hạn nộp</p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {formatDateShort(detailQuery.data.deadline)}
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-400">Hiệu quả</p>
                          <p className="mt-0.5 font-semibold text-slate-800">
                            {detailQuery.data.applicantCount} ứng viên · {detailQuery.data.viewCount} lượt xem
                          </p>
                        </div>
                      </div>

                      {detailQuery.data.aiReason || detailQuery.data.moderationNote ? (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950">
                          <p className="font-semibold">
                            Kiểm duyệt: {MOD_LABEL[detailQuery.data.moderationStatus]} (Risk:{' '}
                            {detailQuery.data.aiRiskScore ?? '—'})
                          </p>
                          {detailQuery.data.aiReason ? (
                            <p className="mt-1 text-slate-700">AI: {detailQuery.data.aiReason}</p>
                          ) : null}
                          {detailQuery.data.moderationNote ? (
                            <p className="mt-1 font-medium text-[#072348]">
                              Ghi chú Admin: {detailQuery.data.moderationNote}
                            </p>
                          ) : null}
                        </div>
                      ) : null}

                      <DetailSection title="Mô tả công việc" content={detailQuery.data.description} />
                      {detailQuery.data.requirements ? (
                        <DetailSection title="Yêu cầu ứng viên" content={detailQuery.data.requirements} />
                      ) : null}
                      {detailQuery.data.benefits ? (
                        <DetailSection title="Quyền lợi" content={detailQuery.data.benefits} />
                      ) : null}
                    </>
                  )}
                </>
              ) : (
                <p className="text-sm text-rose-600">Không tải được chi tiết tin tuyển dụng.</p>
              )}
            </div>

            {detailQuery.data ? (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
                {detailQuery.data.status === JobStatus.Published && detailQuery.data.slug ? (
                  <a
                    href={`${siteUrl()}${jobPublicPath(detailQuery.data)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B468C] hover:underline"
                  >
                    Mở trang tin công khai <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <span className="text-xs text-slate-400">Tin chưa hiển thị công khai</span>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {detailQuery.data.status === JobStatus.Published ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="px-3 py-1.5 text-xs"
                      onClick={() => openConfirm(detailQuery.data!, AdminJobAction.Hide)}
                    >
                      <EyeOff className="h-3.5 w-3.5" /> Ẩn tin
                    </Button>
                  ) : null}
                  {detailQuery.data.status === JobStatus.Paused ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="px-3 py-1.5 text-xs"
                      onClick={() => openConfirm(detailQuery.data!, AdminJobAction.Unhide)}
                    >
                      <Eye className="h-3.5 w-3.5" /> Hiện lại
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    className="border-rose-200 px-3 py-1.5 text-xs text-rose-600 hover:bg-rose-50"
                    onClick={() => openConfirm(detailQuery.data!, AdminJobAction.Delete)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Xoá tin
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Modal xác nhận thao tác (đơn lẻ hoặc hàng loạt) kèm lý do / ghi chú */}
      {pendingAction || pendingBulkAction ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
          onClick={() => {
            if (!actMutation.isPending && !bulkMutation.isPending) {
              setPendingAction(null);
              setPendingBulkAction(null);
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {(() => {
              const currentAct = pendingAction ? pendingAction.action : pendingBulkAction!;
              const meta = ACTION_META[currentAct];
              const isBusy = actMutation.isPending || bulkMutation.isPending;
              return (
                <>
                  <h3 className="text-base font-bold text-[#072348]">
                    {meta.title}
                    {pendingBulkAction ? ` (${selectedIds.length} tin)` : ''}
                  </h3>
                  <p className="mt-1 text-xs font-semibold text-slate-700">
                    {pendingAction
                      ? `${pendingAction.item.code} · ${pendingAction.item.title}`
                      : `Áp dụng cho ${selectedIds.length} tin tuyển dụng đã chọn`}
                  </p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                    {meta.description}
                  </p>

                  <label className="mt-4 block text-xs font-semibold text-[#072348]">
                    Lý do / ghi chú nội bộ (tuỳ chọn)
                    <textarea
                      rows={3}
                      value={actionNote}
                      onChange={(e) => setActionNote(e.target.value)}
                      placeholder="VD: Tin test nội bộ, nội dung chưa rõ mức lương, vi phạm quy định..."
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
                      disabled={isBusy}
                      onClick={() => {
                        setPendingAction(null);
                        setPendingBulkAction(null);
                      }}
                    >
                      Huỷ
                    </Button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        if (pendingAction) {
                          actMutation.mutate({
                            jobId: pendingAction.item.id,
                            action: pendingAction.action,
                            note: actionNote.trim() || undefined,
                          });
                        } else if (pendingBulkAction) {
                          bulkMutation.mutate({
                            jobIds: selectedIds,
                            action: pendingBulkAction,
                            note: actionNote.trim() || undefined,
                          });
                        }
                      }}
                      className={clsx(
                        'rounded-xl px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50',
                        meta.tone === 'danger'
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-[#072348] hover:bg-[#0B468C]',
                      )}
                    >
                      {isBusy ? 'Đang xử lý…' : meta.confirmLabel}
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      ) : null}
    </AdminShell>
  );
}

function DetailSection({ title, content }: { title: string; content: string }) {
  return (
    <div>
      <h3 className="text-xs font-bold uppercase tracking-wider text-[#072348]">{title}</h3>
      <div className="mt-2 rounded-xl border border-slate-100 bg-white p-3.5 text-xs leading-relaxed text-slate-700">
        {looksLikeHtml(content) ? (
          <SafeHtml html={content} className="prose prose-sm max-w-none" />
        ) : (
          <p className="whitespace-pre-line">{content}</p>
        )}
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
