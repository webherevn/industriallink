'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Package,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  AdminJobAction,
  JobModerationStatus,
  JobStatus,
  jobPublicPath,
  type AdminJobListItem,
  type AdminJobListQuery,
} from '@industriallink/contracts';
import { AdminShell } from '@/components/admin-shell';
import { SafeHtml, looksLikeHtml } from '@/components/render-safe-html';
import { Button, Card, Input, Select } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { actAdminJob, fetchAdminJobDetail, fetchAdminJobs } from '@/lib/admin-jobs';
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

  // Quick-view Drawer & Action Confirm Modal
  const [detailJobId, setDetailJobId] = useState<string | null>(null);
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
      setPendingAction(null);
      setActionNote('');
      if (vars.action === AdminJobAction.Delete && detailJobId === vars.jobId) {
        setDetailJobId(null);
      }
      await qc.invalidateQueries({ queryKey: ['admin-jobs'] });
      if (detailJobId === vars.jobId && vars.action !== AdminJobAction.Delete) {
        await qc.invalidateQueries({ queryKey: ['admin-job-detail', detailJobId] });
      }
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Thao tác thất bại');
    },
  });

  const counts = data?.counts;
  const items = data?.items ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const pendingId = actMutation.isPending ? actMutation.variables?.jobId : undefined;

  function openConfirm(item: AdminJobListItem, action: AdminJobAction) {
    setActionNote('');
    setPendingAction({ item, action });
  }

  function applySearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setQ(qInput.trim());
  }

  return (
    <AdminShell>
      <div className="admin-dash-rise">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#E8872A]">Nền tảng</p>
        <h1 className="cms-page-title mt-1.5">Tất cả tin tuyển dụng</h1>
        <div className="brand-accent-bar mt-2" />
        <p className="cms-page-subtitle max-w-2xl">
          Quản trị toàn bộ tin trên nền tảng — xem nhanh JD, theo dõi gói &amp; số ứng viên, ẩn / đóng / đẩy duyệt / xoá tin rác. Hàng duyệt tay nằm ở{' '}
          <Link href="/admin/moderation" className="font-semibold text-[#E8872A] hover:underline">
            Duyệt tin
          </Link>
          .
        </p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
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

      <form onSubmit={applySearch} className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            className="pl-9"
            placeholder="Tìm tiêu đề, mã tin, công ty…"
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
          />
        </div>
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
        <div className="flex gap-2">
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
          <Button type="submit" variant="outline" className="shrink-0 !rounded-xl hover:!border-[#FFD0A3] hover:!bg-[#FFF8F1]">
            Lọc
          </Button>
        </div>
      </form>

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
                <th className="px-3 py-2.5">Tin tuyển dụng</th>
                <th className="px-3 py-2.5">Công ty</th>
                <th className="px-3 py-2.5">Gói &amp; Hiệu quả</th>
                <th className="px-3 py-2.5">Trạng thái</th>
                <th className="px-3 py-2.5">Kiểm duyệt</th>
                <th className="px-3 py-2.5">Risk</th>
                <th className="px-3 py-2.5 text-right">Thao tác</th>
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
                    <td className="px-3 py-3">
                      <div className="flex items-start gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailJobId(item.id)}
                          className="text-left font-semibold text-[#072348] transition hover:text-[#E8872A]"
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
                        <p className="mt-0.5 max-w-[300px] truncate text-[11px] text-slate-400">
                          {item.location}
                        </p>
                      ) : null}
                    </td>

                    <td className="px-3 py-3">
                      <p className="font-medium text-slate-800">{item.companyName}</p>
                      <p className="text-[11px] text-slate-400">
                        Tín nhiệm {item.companyTrustScore}
                        {item.submittedByEmail ? ` · ${item.submittedByEmail}` : ''}
                      </p>
                    </td>

                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1 text-xs font-semibold text-[#072348]">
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
                        <span
                          className={clsx(
                            'inline-flex items-center gap-1 font-semibold',
                            zeroAppPublished ? 'text-amber-700' : 'text-slate-700',
                          )}
                        >
                          <Users className="h-3 w-3" />
                          {item.applicantCount} UV
                        </span>
                        <span>· {item.viewCount} lượt xem</span>
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <span
                        className={clsx(
                          'inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1',
                          statusBadge(item.status),
                        )}
                      >
                        {STATUS_LABEL[item.status]}
                      </span>
                    </td>

                    <td className="px-3 py-3">
                      <span
                        className={clsx(
                          'inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1',
                          modBadge(item.moderationStatus),
                        )}
                      >
                        {MOD_LABEL[item.moderationStatus]}
                      </span>
                      {item.aiReason ? (
                        <p className="mt-1 max-w-[200px] text-[11px] text-slate-500 line-clamp-2">
                          {item.aiReason}
                        </p>
                      ) : null}
                    </td>

                    <td className="px-3 py-3 font-mono text-[13px] text-slate-600">
                      {item.aiRiskScore ?? '—'}
                    </td>

                    <td className="px-3 py-3">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          className="px-2.5 py-1.5 text-xs"
                          onClick={() => setDetailJobId(item.id)}
                        >
                          <FileText className="h-3.5 w-3.5" /> Xem JD
                        </Button>
                        {item.status === JobStatus.Published ? (
                          <Button
                            type="button"
                            variant="outline"
                            className="px-2.5 py-1.5 text-xs"
                            disabled={busy}
                            onClick={() => openConfirm(item, AdminJobAction.Hide)}
                          >
                            <EyeOff className="h-3.5 w-3.5" /> Ẩn
                          </Button>
                        ) : null}
                        {item.status === JobStatus.Paused ? (
                          <Button
                            type="button"
                            variant="outline"
                            className="px-2.5 py-1.5 text-xs"
                            disabled={busy}
                            onClick={() => openConfirm(item, AdminJobAction.Unhide)}
                          >
                            <Eye className="h-3.5 w-3.5" /> Hiện
                          </Button>
                        ) : null}
                        {item.status !== JobStatus.Closed ? (
                          <Button
                            type="button"
                            variant="outline"
                            className="px-2.5 py-1.5 text-xs"
                            disabled={busy}
                            onClick={() => openConfirm(item, AdminJobAction.Close)}
                          >
                            <XCircle className="h-3.5 w-3.5" /> Đóng
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="outline"
                          className="px-2.5 py-1.5 text-xs"
                          disabled={busy}
                          onClick={() => openConfirm(item, AdminJobAction.Requeue)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Đẩy duyệt
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="border-rose-200 px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50"
                          disabled={busy}
                          onClick={() => openConfirm(item, AdminJobAction.Delete)}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Xoá
                        </Button>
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
                      <p className="text-slate-400">Hiệu quả</p>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {detailQuery.data.applicantCount} ứng viên · {detailQuery.data.viewCount} lượt xem
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Hạn nộp</p>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {formatDateShort(detailQuery.data.deadline)}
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

      {/* Modal xác nhận thao tác kèm lý do / ghi chú */}
      {pendingAction ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
          onClick={() => {
            if (!actMutation.isPending) setPendingAction(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-[#072348]">
              {ACTION_META[pendingAction.action].title}
            </h3>
            <p className="mt-1 text-xs font-semibold text-slate-700">
              {pendingAction.item.code} · {pendingAction.item.title}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              {ACTION_META[pendingAction.action].description}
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

            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={actMutation.isPending}
                onClick={() => setPendingAction(null)}
              >
                Huỷ
              </Button>
              <button
                type="button"
                disabled={actMutation.isPending}
                onClick={() =>
                  actMutation.mutate({
                    jobId: pendingAction.item.id,
                    action: pendingAction.action,
                    note: actionNote.trim() || undefined,
                  })
                }
                className={clsx(
                  'rounded-xl px-4 py-2 text-xs font-semibold text-white transition disabled:opacity-50',
                  ACTION_META[pendingAction.action].tone === 'danger'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#072348] hover:bg-[#0B468C]',
                )}
              >
                {actMutation.isPending ? 'Đang xử lý…' : ACTION_META[pendingAction.action].confirmLabel}
              </button>
            </div>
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
