'use client';

import {
  ApplicationStatus,
  type AdminApplicationCompanySummary,
  type AdminApplicationListItem,
  type AdminApplicationListQuery,
  type AdminApplicationSlaFilter,
} from '@industriallink/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  Building2,
  Check,
  Clock,
  Copy,
  Download,
  FileText,
  Mail,
  MessageSquarePlus,
  Phone,
  Search,
  Send,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Button, Input } from '@/components/ui';
import {
  addAdminApplicationCskhNote,
  fetchAdminApplicationDetail,
  fetchAdminApplications,
  fetchAdminApplicationsSlaReport,
  remindAdminApplicationRecruiter,
  remindAdminCompanyBacklog,
  runAdminAutoSlaReminders,
  type ApplicationsPortalScope,
} from '@/lib/admin-applications';
import { ApiError } from '@/lib/api';

const STATUS_LABEL: Record<ApplicationStatus, string> = {
  [ApplicationStatus.Applied]: 'Mới nộp',
  [ApplicationStatus.Screening]: 'Đang lọc',
  [ApplicationStatus.Interview]: 'Phỏng vấn',
  [ApplicationStatus.Offer]: 'Đề nghị (Offer)',
  [ApplicationStatus.Hired]: 'Đã tuyển',
  [ApplicationStatus.Rejected]: 'Từ chối',
  [ApplicationStatus.Withdrawn]: 'UV rút hồ sơ',
};

function statusBadgeClass(status: ApplicationStatus): string {
  switch (status) {
    case ApplicationStatus.Applied:
      return 'bg-amber-50 text-amber-800 ring-amber-200';
    case ApplicationStatus.Screening:
      return 'bg-sky-50 text-sky-700 ring-sky-200';
    case ApplicationStatus.Interview:
      return 'bg-indigo-50 text-indigo-700 ring-indigo-200';
    case ApplicationStatus.Offer:
      return 'bg-violet-50 text-violet-700 ring-violet-200';
    case ApplicationStatus.Hired:
      return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
    case ApplicationStatus.Rejected:
      return 'bg-rose-50 text-rose-700 ring-rose-200';
    default:
      return 'bg-slate-100 text-slate-600 ring-slate-200';
  }
}

function formatAgeHours(hours: number): string {
  if (hours < 1) return 'Vừa nộp';
  if (hours < 24) return `${Math.floor(hours)} giờ trước`;
  const days = Math.floor(hours / 24);
  const remH = Math.floor(hours % 24);
  return remH > 0 ? `${days} ngày ${remH}g trước` : `${days} ngày trước`;
}

function formatDateTime(iso: string | null): string {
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

function isRemindedRecently(iso: string | null, withinHours = 12): boolean {
  if (!iso) return false;
  return Date.now() - new Date(iso).getTime() < withinHours * 3_600_000;
}

type RemindModalState =
  | { kind: 'application'; item: AdminApplicationListItem }
  | { kind: 'company'; company: AdminApplicationCompanySummary };

export function AdminApplicationsClient({
  scope = 'admin',
}: {
  scope?: ApplicationsPortalScope;
} = {}) {
  const qc = useQueryClient();
  const searchParams = useSearchParams();

  const [viewTab, setViewTab] = useState<'applications' | 'companies' | 'sla'>('applications');
  const [slaDays, setSlaDays] = useState<7 | 30 | 90>(30);
  const [sla, setSla] = useState<AdminApplicationSlaFilter>('all');
  const [status, setStatus] = useState<ApplicationStatus | ''>('');
  const [companyId, setCompanyId] = useState(() => searchParams.get('companyId') ?? '');
  const [jobId, setJobId] = useState(() => searchParams.get('jobId') ?? '');
  const [days, setDays] = useState<string>('');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Drawer chi tiết
  const [detailAppId, setDetailAppId] = useState<string | null>(null);
  const [drawerNotice, setDrawerNotice] = useState<string | null>(null);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('');

  // Modal gửi nhắc NTD
  const [remindTarget, setRemindTarget] = useState<RemindModalState | null>(null);
  const [remindMessage, setRemindMessage] = useState('');
  const [remindEmail, setRemindEmail] = useState(true);
  const [remindInApp, setRemindInApp] = useState(true);
  const [remindError, setRemindError] = useState<string | null>(null);

  useEffect(() => {
    const cid = searchParams.get('companyId');
    const jid = searchParams.get('jobId');
    if (cid !== null) setCompanyId(cid);
    if (jid !== null) setJobId(jid);
  }, [searchParams]);

  const query = useMemo<AdminApplicationListQuery>(
    () => ({
      status: status || undefined,
      sla: sla !== 'all' ? sla : undefined,
      companyId: companyId || undefined,
      jobId: jobId || undefined,
      days: days ? Number(days) : undefined,
      q: q || undefined,
      page,
      limit: 50,
    }),
    [status, sla, companyId, jobId, days, q, page],
  );

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['admin-applications', scope, query],
    queryFn: () => fetchAdminApplications(query, scope),
  });

  const slaReportQuery = useQuery({
    queryKey: ['admin-applications-sla', scope, slaDays],
    queryFn: () => fetchAdminApplicationsSlaReport(slaDays, scope),
    enabled: viewTab === 'sla',
  });

  const detailQuery = useQuery({
    queryKey: ['admin-application-detail', scope, detailAppId],
    queryFn: () => fetchAdminApplicationDetail(detailAppId!, scope),
    enabled: Boolean(detailAppId),
  });

  const autoSlaMutation = useMutation({
    mutationFn: () => runAdminAutoSlaReminders(),
    onSuccess: async (res) => {
      setError(null);
      setNotice(
        res.remindedCompanies > 0
          ? `Quét SLA hoàn tất: đã gửi nhắc ${res.remindedCompanies}/${res.scannedCompanies} công ty (${res.emailsSent} email, ${res.notifiedUsers} thông báo in-app; bỏ qua ${res.skippedRecentlyReminded} công ty vừa nhắc < 24h).`
          : `Quét SLA hoàn tất: ${res.scannedCompanies} công ty có CV quá 24h, trong đó ${res.skippedRecentlyReminded} công ty đã được nhắc trong 24h qua (không gửi trùng).`,
      );
      await qc.invalidateQueries({ queryKey: ['admin-applications'] });
      await qc.invalidateQueries({ queryKey: ['admin-applications-sla'] });
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Không chạy được quét nhắc SLA tự động');
    },
  });

  const remindAppMutation = useMutation({
    mutationFn: (vars: {
      applicationId: string;
      message?: string;
      sendEmail: boolean;
      sendInApp: boolean;
    }) =>
      remindAdminApplicationRecruiter(
        vars.applicationId,
        {
          message: vars.message,
          sendEmail: vars.sendEmail,
          sendInApp: vars.sendInApp,
        },
        scope,
      ),
    onSuccess: async (res) => {
      setRemindTarget(null);
      setRemindMessage('');
      setRemindError(null);
      const msg = `Đã gửi nhắc NTD (${res.emailsSent} email, ${res.notifiedUsers} thông báo in-app).`;
      setNotice(msg);
      if (detailAppId) setDrawerNotice(msg);
      await qc.invalidateQueries({ queryKey: ['admin-applications'] });
      await qc.invalidateQueries({ queryKey: ['admin-applications-sla'] });
      if (detailAppId) {
        await qc.invalidateQueries({ queryKey: ['admin-application-detail', scope, detailAppId] });
      }
    },
    onError: (err) => {
      setRemindError(err instanceof ApiError ? err.message : 'Không gửi được nhắc nhở tới NTD');
    },
  });

  const remindCompanyMutation = useMutation({
    mutationFn: (vars: {
      companyId: string;
      message?: string;
      sendEmail: boolean;
      sendInApp: boolean;
    }) =>
      remindAdminCompanyBacklog(
        vars.companyId,
        {
          message: vars.message,
          sendEmail: vars.sendEmail,
          sendInApp: vars.sendInApp,
        },
        scope,
      ),
    onSuccess: async (res) => {
      setRemindTarget(null);
      setRemindMessage('');
      setRemindError(null);
      setNotice(
        `Đã gửi nhắc tổng hợp tới NTD (${res.emailsSent} email, ${res.notifiedUsers} thông báo in-app).`,
      );
      await qc.invalidateQueries({ queryKey: ['admin-applications'] });
      await qc.invalidateQueries({ queryKey: ['admin-applications-sla'] });
    },
    onError: (err) => {
      setRemindError(err instanceof ApiError ? err.message : 'Không gửi được nhắc nhở tới công ty');
    },
  });

  const noteMutation = useMutation({
    mutationFn: (vars: { applicationId: string; note: string }) =>
      addAdminApplicationCskhNote(vars.applicationId, { note: vars.note }, scope),
    onSuccess: async (updated) => {
      setNoteInput('');
      setDrawerError(null);
      setDrawerNotice('Đã lưu ghi chú CSKH nội bộ.');
      qc.setQueryData(['admin-application-detail', scope, updated.id], updated);
      await qc.invalidateQueries({ queryKey: ['admin-applications'] });
    },
    onError: (err) => {
      setDrawerError(err instanceof ApiError ? err.message : 'Không lưu được ghi chú');
    },
  });

  const counts = data?.counts;
  const items = data?.items ?? [];
  const companyBacklog = data?.companyBacklog ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  function copyText(text: string, key: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    }
  }

  function openRemindModal(target: RemindModalState) {
    setRemindError(null);
    setRemindMessage('');
    setRemindEmail(true);
    setRemindInApp(true);
    setRemindTarget(target);
  }

  function submitRemind() {
    if (!remindTarget) return;
    if (!remindEmail && !remindInApp) {
      setRemindError('Cần chọn ít nhất 1 kênh gửi (Email hoặc Thông báo trên web).');
      return;
    }
    const cleanMsg = remindMessage.trim() || undefined;
    if (remindTarget.kind === 'application') {
      remindAppMutation.mutate({
        applicationId: remindTarget.item.id,
        message: cleanMsg,
        sendEmail: remindEmail,
        sendInApp: remindInApp,
      });
    } else {
      remindCompanyMutation.mutate({
        companyId: remindTarget.company.companyId,
        message: cleanMsg,
        sendEmail: remindEmail,
        sendInApp: remindInApp,
      });
    }
  }

  function exportCsv() {
    if (items.length === 0) return;
    const esc = (v: string | number | null | undefined) =>
      `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = [
      'Mã hồ sơ',
      'Ứng viên',
      'SĐT ứng viên',
      'Email ứng viên',
      'AI Match (%)',
      'Tin tuyển dụng',
      'Công ty nhận',
      'SĐT NTD',
      'Email NTD',
      'Trạng thái',
      'Thời gian nộp',
      'Tuổi hồ sơ (giờ)',
      'Số lần CSKH nhắc',
      'Nhắc gần nhất',
    ];
    const rows = items.map((it) => [
      it.code,
      it.candidateName,
      it.candidatePhone ?? '',
      it.candidateEmail ?? '',
      it.matchScore != null ? Math.round(it.matchScore) : '',
      `${it.jobTitle} (${it.jobCode})`,
      it.companyName,
      it.companyContactPhone ?? '',
      it.companyContactEmail ?? '',
      STATUS_LABEL[it.status] ?? it.status,
      formatDateTime(it.createdAt),
      it.ageHours,
      it.reminderCount,
      formatDateTime(it.lastRemindedAt),
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inlink-ho-so-ung-tuyen-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const remindPending = remindAppMutation.isPending || remindCompanyMutation.isPending;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#E8872A]">
            {scope === 'crm'
              ? 'CRM Chăm sóc khách hàng · Theo dõi ứng viên'
              : 'Nền tảng · CSKH & Điều phối tuyển dụng'}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#072348]">
            Hồ sơ ứng tuyển
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {scope === 'crm'
              ? 'Theo dõi ứng viên nộp vào các doanh nghiệp bạn phụ trách để kịp thời nhắc NTD duyệt hồ sơ.'
              : 'Theo dõi ứng viên nộp vào các công ty, phát hiện NTD bỏ quên CV và tự động nhắc SLA lúc 09:30 hằng ngày.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {scope === 'admin' ? (
            <button
              type="button"
              onClick={() => autoSlaMutation.mutate()}
              disabled={autoSlaMutation.isPending}
              title="Quét toàn bộ công ty có CV quá 24h chưa duyệt và gửi 1 email tổng hợp/công ty (tự bỏ qua nếu đã nhắc < 24h)"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#E8872A] px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#d6781f] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {autoSlaMutation.isPending ? 'Đang quét SLA…' : 'Chạy nhắc SLA tự động'}
            </button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              void refetch();
              if (viewTab === 'sla') void slaReportQuery.refetch();
            }}
            disabled={isFetching || slaReportQuery.isFetching}
          >
            Làm mới
          </Button>
          <Button type="button" variant="outline" onClick={exportCsv} disabled={items.length === 0}>
            <Download className="mr-1.5 h-3.5 w-3.5" /> Xuất CSV
          </Button>
        </div>
      </div>

      {/* KPI SLA Radar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <button
          type="button"
          onClick={() => {
            setViewTab('applications');
            setSla('all');
            setStatus('');
            setPage(1);
          }}
          className={clsx(
            'rounded-2xl border bg-white p-3.5 text-left transition hover:border-[#072348]/40',
            sla === 'all' && !status ? 'border-[#072348] ring-1 ring-[#072348]/15' : 'border-slate-200/80',
          )}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Tổng hồ sơ
          </p>
          <p className="mt-1 text-2xl font-bold text-[#072348]">{counts?.total ?? '—'}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Phản hồi NTD: <strong>{counts?.responseRatePct ?? 0}%</strong>
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewTab('applications');
            setSla('pending');
            setStatus('');
            setPage(1);
          }}
          className={clsx(
            'rounded-2xl border bg-white p-3.5 text-left transition hover:border-amber-400',
            sla === 'pending' ? 'border-amber-500 ring-1 ring-amber-200' : 'border-slate-200/80',
          )}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-600">
            Mới nộp · Chưa duyệt
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{counts?.applied ?? '—'}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {companyBacklog.length} công ty có CV tồn
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewTab('applications');
            setSla('overdue_24h');
            setStatus('');
            setPage(1);
          }}
          className={clsx(
            'rounded-2xl border bg-white p-3.5 text-left transition hover:border-orange-400',
            sla === 'overdue_24h' ? 'border-orange-500 ring-1 ring-orange-200' : 'border-slate-200/80',
          )}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-orange-600">
            Quá 24h chưa xem
          </p>
          <p className="mt-1 text-2xl font-bold text-orange-600">{counts?.overdue24h ?? '—'}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Nên nhắc NTD qua mail</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewTab('applications');
            setSla('overdue_72h');
            setStatus('');
            setPage(1);
          }}
          className={clsx(
            'rounded-2xl border bg-white p-3.5 text-left transition hover:border-rose-400',
            sla === 'overdue_72h' ? 'border-rose-500 ring-1 ring-rose-200' : 'border-slate-200/80',
          )}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-600">
            Quá 72h · Báo động
          </p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{counts?.overdue72h ?? '—'}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">CSKH ưu tiên gọi ngay</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewTab('applications');
            setSla('all');
            setStatus(ApplicationStatus.Interview);
            setPage(1);
          }}
          className={clsx(
            'rounded-2xl border bg-white p-3.5 text-left transition hover:border-indigo-400',
            status === ApplicationStatus.Interview
              ? 'border-indigo-500 ring-1 ring-indigo-200'
              : 'border-slate-200/80',
          )}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600">
            Đang phỏng vấn
          </p>
          <p className="mt-1 text-2xl font-bold text-indigo-700">{counts?.interview ?? '—'}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Offer: {counts?.offer ?? 0}</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setViewTab('applications');
            setSla('all');
            setStatus(ApplicationStatus.Hired);
            setPage(1);
          }}
          className={clsx(
            'rounded-2xl border bg-white p-3.5 text-left transition hover:border-emerald-400',
            status === ApplicationStatus.Hired
              ? 'border-emerald-500 ring-1 ring-emerald-200'
              : 'border-slate-200/80',
          )}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600">
            Đã tuyển thành công
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{counts?.hired ?? '—'}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Đang lọc: {counts?.screening ?? 0}</p>
        </button>
      </div>

      {/* Mode Switch Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setViewTab('applications')}
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition',
              viewTab === 'applications'
                ? 'bg-[#072348] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#072348]',
            )}
          >
            <Users className="h-3.5 w-3.5" />
            Theo từng hồ sơ ({data?.total ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('companies')}
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition',
              viewTab === 'companies'
                ? 'bg-[#E8872A] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#072348]',
            )}
          >
            <Building2 className="h-3.5 w-3.5" />
            NTD cần thúc giục ({companyBacklog.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('sla')}
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition',
              viewTab === 'sla'
                ? 'bg-[#0B468C] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#072348]',
            )}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Báo cáo SLA phản hồi NTD
          </button>
        </div>

        {jobId ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-medium text-sky-800">
            <span>Đang lọc theo 1 tin tuyển dụng</span>
            <button
              type="button"
              onClick={() => {
                setJobId('');
                setPage(1);
              }}
              className="font-semibold text-sky-700 hover:underline"
            >
              Bỏ lọc tin
            </button>
          </div>
        ) : null}
      </div>

      {notice ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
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

      {error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      {/* TAB 1: DANH SÁCH HỒ SƠ */}
      {viewTab === 'applications' ? (
        <>
          <form
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/80 bg-white p-3"
            onSubmit={(e) => {
              e.preventDefault();
              setQ(qInput.trim());
              setPage(1);
            }}
          >
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
                placeholder="Tìm tên/SĐT/email ứng viên, tên công ty, mã tin..."
                className="pl-9"
              />
            </div>

            <select
              value={companyId}
              onChange={(e) => {
                setCompanyId(e.target.value);
                setPage(1);
              }}
              className="h-10 max-w-[230px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-[#072348]"
            >
              <option value="">Mọi công ty</option>
              {(data?.companies ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as ApplicationStatus | '');
                if (e.target.value) setSla('all');
                setPage(1);
              }}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-[#072348]"
            >
              <option value="">Mọi trạng thái</option>
              {Object.values(ApplicationStatus).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABEL[st]}
                </option>
              ))}
            </select>

            <select
              value={days}
              onChange={(e) => {
                setDays(e.target.value);
                setPage(1);
              }}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-[#072348]"
            >
              <option value="">Mọi thời gian</option>
              <option value="1">24 giờ qua</option>
              <option value="7">7 ngày qua</option>
              <option value="30">30 ngày qua</option>
            </select>

            <Button type="submit">Lọc</Button>
          </form>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Ứng viên</th>
                    <th className="px-4 py-3">Tin tuyển dụng &amp; Công ty nhận</th>
                    <th className="px-4 py-3">Trạng thái &amp; SLA</th>
                    <th className="px-4 py-3">CSKH theo dõi</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {isLoading ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                        Đang tải danh sách hồ sơ ứng tuyển…
                      </td>
                    </tr>
                  ) : items.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-12 text-center text-slate-400">
                        Không có hồ sơ ứng tuyển nào khớp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => (
                      <tr key={item.id} className="transition hover:bg-slate-50/70">
                        <td className="px-4 py-3.5 align-top">
                          <div className="flex items-start gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-[#072348]">{item.candidateName}</p>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                {item.candidateCode}
                                {item.candidatePosition ? ` · ${item.candidatePosition}` : ''}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                                {item.candidatePhone ? (
                                  <span className="inline-flex items-center gap-1 font-medium">
                                    <Phone className="h-3 w-3 text-slate-400" />
                                    {item.candidatePhone}
                                  </span>
                                ) : null}
                                {item.candidateEmail ? (
                                  <span className="inline-flex items-center gap-1">
                                    <Mail className="h-3 w-3 text-slate-400" />
                                    {item.candidateEmail}
                                  </span>
                                ) : null}
                              </div>
                              <div className="mt-1 flex items-center gap-1.5">
                                {item.matchScore != null ? (
                                  <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                                    AI Match {Math.round(item.matchScore)}%
                                  </span>
                                ) : null}
                                {item.hasResume ? (
                                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                    Có CV
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <p className="font-semibold text-slate-800">{item.jobTitle}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {item.jobCode}
                            {item.jobPackageName ? ` · Gói ${item.jobPackageName}` : ''}
                          </p>
                          <p className="mt-1.5 font-semibold text-[#0B468C]">{item.companyName}</p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                            {item.companyContactPhone ? (
                              <button
                                type="button"
                                onClick={() => copyText(item.companyContactPhone!, `p-${item.id}`)}
                                className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-[#E8872A]"
                                title="Bấm để copy SĐT NTD"
                              >
                                <Phone className="h-3 w-3" />
                                {item.companyContactPhone}
                                {copiedKey === `p-${item.id}` ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-2.5 w-2.5 text-slate-400" />
                                )}
                              </button>
                            ) : null}
                            {item.companyContactEmail ? (
                              <span className="truncate">{item.companyContactEmail}</span>
                            ) : null}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <span
                            className={clsx(
                              'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1',
                              statusBadgeClass(item.status),
                            )}
                          >
                            {STATUS_LABEL[item.status] ?? item.status}
                          </span>
                          <p className="mt-1.5 text-[11px] text-slate-500">
                            Nộp: {formatDateTime(item.createdAt)}
                          </p>
                          {item.slaLevel === 'critical_72h' ? (
                            <p className="mt-1 inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                              <AlertTriangle className="h-3 w-3" />
                              Chưa duyệt · {formatAgeHours(item.ageHours)}
                            </p>
                          ) : item.slaLevel === 'warn_24h' ? (
                            <p className="mt-1 inline-flex items-center gap-1 rounded bg-orange-50 px-1.5 py-0.5 text-[11px] font-semibold text-orange-700">
                              <Clock className="h-3 w-3" />
                              Chưa duyệt · {formatAgeHours(item.ageHours)}
                            </p>
                          ) : item.status === ApplicationStatus.Applied ? (
                            <p className="mt-1 text-[11px] text-slate-500">
                              {formatAgeHours(item.ageHours)}
                            </p>
                          ) : (
                            <p className="mt-1 text-[11px] text-emerald-700">NTD đã xử lý</p>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          {item.reminderCount > 0 ? (
                            <div>
                              <p className="font-semibold text-[#072348]">
                                Đã nhắc {item.reminderCount} lần
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                Gần nhất: {formatDateTime(item.lastRemindedAt)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Chưa nhắc NTD</span>
                          )}
                          {item.cskhNoteCount > 0 ? (
                            <p className="mt-1 inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                              <MessageSquarePlus className="h-3 w-3" /> {item.cskhNoteCount} ghi chú
                            </p>
                          ) : null}
                        </td>

                        <td className="px-4 py-3.5 text-right align-top">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setDrawerError(null);
                                setDrawerNotice(null);
                                setDetailAppId(item.id);
                              }}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:border-[#072348] hover:text-[#072348]"
                            >
                              <FileText className="h-3.5 w-3.5 text-[#0B468C]" /> Chi tiết
                            </button>
                            <button
                              type="button"
                              onClick={() => openRemindModal({ kind: 'application', item })}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#FFD0A3] bg-[#FFF8F1] px-2.5 text-xs font-semibold text-[#B85D0B] transition hover:bg-[#FFEAD4]"
                            >
                              <BellRing className="h-3.5 w-3.5" /> Nhắc NTD
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {totalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
                <span>
                  Trang {page} / {totalPages} · Tổng {data?.total ?? 0} hồ sơ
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
          </div>
        </>
      ) : viewTab === 'companies' ? (
        /* TAB 2: GOM NHÓM THEO CÔNG TY CÓ CV TỒN */
        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Công ty &amp; Tin có CV tồn</th>
                  <th className="px-4 py-3">Tình trạng tồn đọng</th>
                  <th className="px-4 py-3">Liên hệ NTD (CSKH gọi / nhắn)</th>
                  <th className="px-4 py-3">Lịch sử nhắc</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                      Đang tổng hợp danh sách công ty…
                    </td>
                  </tr>
                ) : companyBacklog.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-emerald-700">
                      <UserCheck className="mx-auto mb-2 h-6 w-6" />
                      Tuyệt vời! Hiện không có công ty nào bị tồn hồ sơ chưa xử lý.
                    </td>
                  </tr>
                ) : (
                  companyBacklog.map((comp) => (
                    <tr key={comp.companyId} className="transition hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 align-top">
                        <p className="font-bold text-[#072348]">{comp.companyName}</p>
                        <p className="text-[11px] text-slate-400">{comp.companyCode}</p>
                        <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-600">
                          {comp.sampleJobs.map((j) => (
                            <li key={j.jobId}>
                              • {j.jobTitle}{' '}
                              <span className="font-semibold text-amber-700">
                                ({j.pendingCount} CV)
                              </span>
                            </li>
                          ))}
                        </ul>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        <p className="text-sm font-bold text-amber-700">
                          {comp.pendingCount} CV chưa xử lý
                        </p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {comp.overdue72hCount > 0 ? (
                            <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                              {comp.overdue72hCount} quá 72h
                            </span>
                          ) : null}
                          {comp.overdue24hCount > 0 ? (
                            <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700">
                              {comp.overdue24hCount} quá 24h
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Lâu nhất: {formatAgeHours(comp.oldestPendingHours)}
                        </p>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        {comp.contactPhone ? (
                          <button
                            type="button"
                            onClick={() => copyText(comp.contactPhone!, `cp-${comp.companyId}`)}
                            className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-800 hover:bg-slate-200"
                          >
                            <Phone className="h-3 w-3 text-[#E8872A]" />
                            {comp.contactPhone}
                            {copiedKey === `cp-${comp.companyId}` ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3 text-slate-400" />
                            )}
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Chưa có SĐT công ty</span>
                        )}
                        <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-600">
                          {comp.contacts.slice(0, 3).map((m) => (
                            <p key={m.userId}>
                              <span className="font-medium text-slate-800">{m.displayName}</span> ·{' '}
                              {m.email}
                            </p>
                          ))}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top">
                        {comp.lastRemindedAt ? (
                          <div>
                            <p className="font-semibold text-[#072348]">
                              Đã nhắc ({formatDateTime(comp.lastRemindedAt)})
                            </p>
                            {isRemindedRecently(comp.lastRemindedAt) ? (
                              <span className="mt-1 inline-block rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                Vừa nhắc &lt; 12h
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Chưa nhắc lần nào</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-right align-top">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCompanyId(comp.companyId);
                              setSla('pending');
                              setStatus('');
                              setPage(1);
                              setViewTab('applications');
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-[#072348] hover:text-[#072348]"
                          >
                            Xem {comp.pendingCount} CV
                          </button>
                          <button
                            type="button"
                            onClick={() => openRemindModal({ kind: 'company', company: comp })}
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#E8872A] px-3 text-xs font-semibold text-white transition hover:bg-[#d6781f]"
                          >
                            <BellRing className="h-3.5 w-3.5" /> Nhắc tất cả CV tồn
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* TAB 3: BÁO CÁO TỐC ĐỘ PHẢN HỒI NTD (SLA) */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5">
            <div>
              <p className="text-xs font-bold text-[#072348]">
                Đo tốc độ phản hồi NTD &amp; cảnh báo công ty trả phí bỏ quên CV
              </p>
              <p className="text-[11px] text-slate-500">
                Ưu tiên xếp lên đầu các công ty đang dùng gói trả phí nhưng có hồ sơ quá 24h chưa xử lý.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSlaDays(d)}
                  className={clsx(
                    'rounded-md px-3 py-1.5 font-semibold transition',
                    slaDays === d ? 'bg-[#072348] text-white' : 'text-slate-600 hover:text-[#072348]',
                  )}
                >
                  {d} ngày
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-400">
                Tốc độ phản hồi TB
              </p>
              <p className="mt-1 text-2xl font-bold text-[#072348]">
                {slaReportQuery.data?.avgResponseHours != null
                  ? `${slaReportQuery.data.avgResponseHours} giờ`
                  : '—'}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Mục tiêu chuẩn: &lt; 24 giờ</p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-400">
                Tỷ lệ phản hồi NTD
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {slaReportQuery.data?.responseRatePct ?? 0}%
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {slaReportQuery.data?.respondedApplications ?? 0} /{' '}
                {slaReportQuery.data?.totalApplications ?? 0} hồ sơ
              </p>
            </div>
            <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4">
              <p className="text-[11px] font-semibold uppercase text-rose-600">
                Khách trả phí bỏ quên CV
              </p>
              <p className="mt-1 text-2xl font-bold text-rose-700">
                {slaReportQuery.data?.paidCompaniesAtRisk ?? 0}
              </p>
              <p className="mt-0.5 text-[11px] text-rose-700/80">
                Cần CSKH gọi chăm sóc ưu tiên
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
              <p className="text-[11px] font-semibold uppercase text-slate-400">
                Công ty có ứng viên
              </p>
              <p className="mt-1 text-2xl font-bold text-[#0B468C]">
                {slaReportQuery.data?.companies.length ?? 0}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">Trong {slaDays} ngày qua</p>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Công ty &amp; Gói dịch vụ</th>
                    <th className="px-4 py-3">Tỷ lệ phản hồi</th>
                    <th className="px-4 py-3">Tốc độ TB</th>
                    <th className="px-4 py-3">CV tồn đọng</th>
                    <th className="px-4 py-3">Liên hệ NTD</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {slaReportQuery.isLoading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                        Đang tổng hợp báo cáo SLA phản hồi NTD…
                      </td>
                    </tr>
                  ) : (slaReportQuery.data?.companies.length ?? 0) === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                        Chưa có dữ liệu hồ sơ trong {slaDays} ngày qua.
                      </td>
                    </tr>
                  ) : (
                    slaReportQuery.data!.companies.map((c) => (
                      <tr
                        key={c.companyId}
                        className={clsx(
                          'transition hover:bg-slate-50/70',
                          c.paidChurnRisk && 'bg-rose-50/30',
                        )}
                      >
                        <td className="px-4 py-3.5 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-bold text-[#072348]">{c.companyName}</p>
                            <span
                              className={clsx(
                                'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                c.isPaidPlan
                                  ? 'bg-[#072348] text-white'
                                  : 'bg-slate-100 text-slate-600',
                              )}
                            >
                              {c.planName}
                            </span>
                            {c.paidChurnRisk ? (
                              <span className="inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                <AlertTriangle className="h-3 w-3" /> Rủi ro mất khách trả phí
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400">{c.companyCode}</p>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <p className="font-bold text-slate-800">
                            {c.responseRatePct}%{' '}
                            <span className="font-normal text-slate-500">
                              ({c.respondedCount}/{c.totalApplications})
                            </span>
                          </p>
                          <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={clsx(
                                'h-full rounded-full',
                                c.responseRatePct >= 80
                                  ? 'bg-emerald-500'
                                  : c.responseRatePct >= 40
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500',
                              )}
                              style={{ width: `${c.responseRatePct}%` }}
                            />
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          {c.avgResponseHours != null ? (
                            <span
                              className={clsx(
                                'inline-flex rounded px-2 py-0.5 font-semibold',
                                c.avgResponseHours <= 24
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : c.avgResponseHours <= 72
                                    ? 'bg-amber-50 text-amber-800'
                                    : 'bg-rose-50 text-rose-700',
                              )}
                            >
                              {c.avgResponseHours} giờ
                            </span>
                          ) : (
                            <span className="text-slate-400">Chưa phản hồi</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <p className="font-semibold text-slate-800">{c.pendingCount} chờ duyệt</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {c.overdue72hCount > 0 ? (
                              <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                                {c.overdue72hCount} quá 72h
                              </span>
                            ) : null}
                            {c.overdue24hCount > 0 ? (
                              <span className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-700">
                                {c.overdue24hCount} quá 24h
                              </span>
                            ) : null}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          {c.contactPhone ? (
                            <button
                              type="button"
                              onClick={() => copyText(c.contactPhone!, `sla-p-${c.companyId}`)}
                              className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-[#E8872A]"
                            >
                              <Phone className="h-3 w-3" /> {c.contactPhone}
                              {copiedKey === `sla-p-${c.companyId}` ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-2.5 w-2.5 text-slate-400" />
                              )}
                            </button>
                          ) : null}
                          {c.contactEmail ? (
                            <p className="mt-0.5 text-[11px] text-slate-500">{c.contactEmail}</p>
                          ) : null}
                        </td>

                        <td className="px-4 py-3.5 text-right align-top">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setCompanyId(c.companyId);
                                setSla('all');
                                setStatus('');
                                setPage(1);
                                setViewTab('applications');
                              }}
                              className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:border-[#072348]"
                            >
                              Xem CV
                            </button>
                            {c.pendingCount > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openRemindModal({
                                    kind: 'company',
                                    company: {
                                      companyId: c.companyId,
                                      companyCode: c.companyCode,
                                      companyName: c.companyName,
                                      contactPhone: c.contactPhone,
                                      contactEmail: c.contactEmail,
                                      contacts: [],
                                      pendingCount: c.pendingCount,
                                      overdue24hCount: c.overdue24hCount,
                                      overdue72hCount: c.overdue72hCount,
                                      totalApplications: c.totalApplications,
                                      oldestPendingAt: null,
                                      oldestPendingHours: 0,
                                      lastRemindedAt: c.lastRemindedAt,
                                      reminderCount: 0,
                                      sampleJobs: [],
                                    },
                                  })
                                }
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#E8872A] px-2.5 text-xs font-semibold text-white hover:bg-[#d6781f]"
                              >
                                <BellRing className="h-3.5 w-3.5" /> Nhắc NTD
                              </button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* DRAWER CHI TIẾT HỒ SƠ & CÔNG CỤ CSKH */}
      {detailAppId ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
          onClick={() => setDetailAppId(null)}
        >
          <div
            className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E8872A]">
                  Chi tiết hồ sơ ứng tuyển · CSKH
                </p>
                <h2 className="mt-0.5 text-base font-bold text-[#072348]">
                  {detailQuery.data
                    ? `${detailQuery.data.candidateName} → ${detailQuery.data.companyName}`
                    : 'Đang tải…'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setDetailAppId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 text-sm">
              {drawerNotice ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                  <span>{drawerNotice}</span>
                  <button
                    type="button"
                    onClick={() => setDrawerNotice(null)}
                    className="font-semibold hover:underline"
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

              {detailQuery.isLoading ? (
                <div className="space-y-3">
                  <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
                  <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
                </div>
              ) : detailQuery.data ? (
                <>
                  {/* Thông tin ứng viên & tin */}
                  <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-4 text-xs sm:grid-cols-3">
                    <div>
                      <p className="text-slate-400">Mã hồ sơ</p>
                      <p className="mt-0.5 font-mono font-semibold text-[#072348]">
                        {detailQuery.data.code}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Trạng thái</p>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {STATUS_LABEL[detailQuery.data.status]}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Thời gian nộp</p>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {formatDateTime(detailQuery.data.createdAt)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">SĐT ứng viên</p>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {detailQuery.data.candidatePhone ?? 'Chưa cập nhật'}
                      </p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-slate-400">Email ứng viên</p>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {detailQuery.data.candidateEmail ?? '—'}
                      </p>
                    </div>
                    <div className="col-span-2 sm:col-span-3">
                      <p className="text-slate-400">Vị trí ứng tuyển</p>
                      <p className="mt-0.5 font-semibold text-[#072348]">
                        {detailQuery.data.jobTitle} ({detailQuery.data.jobCode})
                      </p>
                    </div>
                  </div>

                  {/* Khối liên hệ NTD để CSKH gọi điện / nhắc */}
                  <div className="rounded-2xl border border-[#FFD0A3] bg-[#FFF8F1]/60 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-[#072348]">
                        Thông tin liên hệ NTD — {detailQuery.data.companyName}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          openRemindModal({ kind: 'application', item: detailQuery.data! })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#E8872A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#d6781f]"
                      >
                        <BellRing className="h-3.5 w-3.5" /> Gửi nhắc NTD ngay
                      </button>
                    </div>
                    <div className="mt-2.5 space-y-1.5 text-slate-700">
                      {detailQuery.data.companyContactPhone ? (
                        <p className="flex items-center gap-2">
                          <Phone className="h-3.5 w-3.5 text-[#E8872A]" />
                          <span className="font-semibold">
                            {detailQuery.data.companyContactPhone}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(detailQuery.data!.companyContactPhone!, 'drawer-phone')
                            }
                            className="text-[11px] font-semibold text-[#0B468C] hover:underline"
                          >
                            {copiedKey === 'drawer-phone' ? 'Đã copy' : 'Copy SĐT'}
                          </button>
                        </p>
                      ) : null}
                      {detailQuery.data.recruiterContacts.map((m) => (
                        <div
                          key={m.userId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-2.5 py-1.5"
                        >
                          <span>
                            <strong>{m.displayName}</strong> ({m.roleInCompany})
                          </span>
                          <span className="text-slate-600">{m.email}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Thư ứng tuyển & CV */}
                  {detailQuery.data.coverLetter ? (
                    <div className="rounded-xl border border-slate-200 p-3.5 text-xs">
                      <p className="font-semibold text-[#072348]">Thư ứng tuyển</p>
                      <p className="mt-1.5 whitespace-pre-wrap text-slate-600">
                        {detailQuery.data.coverLetter}
                      </p>
                    </div>
                  ) : null}

                  {detailQuery.data.resumes.length > 0 ? (
                    <div className="rounded-xl border border-slate-200 p-3.5 text-xs">
                      <p className="font-semibold text-[#072348]">
                        CV đính kèm ({detailQuery.data.resumes.length})
                      </p>
                      <ul className="mt-1.5 space-y-1 text-slate-600">
                        {detailQuery.data.resumes.map((r) => (
                          <li key={r.id} className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium">{r.fileName}</span>
                            <span className="shrink-0 text-[11px] text-slate-400">
                              {formatDateTime(r.createdAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {/* Ghi chú CSKH nội bộ */}
                  <div className="space-y-2.5 rounded-2xl border border-slate-200 p-4 text-xs">
                    <p className="font-bold text-[#072348]">
                      Nhật ký chăm sóc CSKH nội bộ (chỉ SuperAdmin thấy)
                    </p>
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!noteInput.trim()) return;
                        noteMutation.mutate({
                          applicationId: detailQuery.data!.id,
                          note: noteInput.trim(),
                        });
                      }}
                    >
                      <Input
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder="VD: Đã gọi chị Lan HR 14h30, hẹn tối nay vào xem CV..."
                      />
                      <Button type="submit" disabled={noteMutation.isPending || !noteInput.trim()}>
                        <Send className="mr-1 h-3.5 w-3.5" /> Lưu
                      </Button>
                    </form>

                    {detailQuery.data.cskhLogs.length === 0 ? (
                      <p className="text-slate-400">Chưa có ghi chú hay lịch sử nhắc NTD.</p>
                    ) : (
                      <ul className="space-y-2 pt-1">
                        {detailQuery.data.cskhLogs.map((log) => (
                          <li
                            key={log.id}
                            className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={clsx(
                                  'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                                  log.action === 'remind'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-sky-100 text-sky-800',
                                )}
                              >
                                {log.action === 'remind' ? 'Nhắc NTD' : 'Ghi chú CSKH'}
                              </span>
                              <span className="text-[11px] text-slate-400">
                                {log.actorName} · {formatDateTime(log.createdAt)}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-700">{log.message}</p>
                            {log.recipients?.length ? (
                              <p className="mt-0.5 text-[11px] text-slate-400">
                                Gửi tới: {log.recipients.join(', ')}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Timeline ứng tuyển */}
                  {detailQuery.data.timeline.length > 0 ? (
                    <div className="rounded-2xl border border-slate-200 p-4 text-xs">
                      <p className="font-bold text-[#072348]">Lịch sử trạng thái hồ sơ</p>
                      <ul className="mt-2 space-y-2">
                        {detailQuery.data.timeline.map((t) => (
                          <li
                            key={t.id}
                            className="flex items-start justify-between gap-3 border-l-2 border-slate-200 pl-3"
                          >
                            <div>
                              <p className="font-semibold text-slate-800">{t.title}</p>
                              {t.description ? (
                                <p className="text-slate-500">{t.description}</p>
                              ) : null}
                            </div>
                            <span className="shrink-0 text-[11px] text-slate-400">
                              {formatDateTime(t.occurredAt)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="text-sm text-rose-600">Không tải được chi tiết hồ sơ.</p>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* MODAL GỬI NHẮC NTD */}
      {remindTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          onClick={() => !remindPending && setRemindTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#E8872A]">
                  Thúc giục NTD duyệt hồ sơ
                </p>
                <h3 className="mt-0.5 text-base font-bold text-[#072348]">
                  {remindTarget.kind === 'application'
                    ? `Nhắc ${remindTarget.item.companyName}`
                    : `Nhắc tổng hợp ${remindTarget.company.companyName}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRemindTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-3 text-xs">
              <p className="rounded-xl bg-slate-50 p-3 text-slate-600">
                {remindTarget.kind === 'application' ? (
                  <>
                    Gửi nhắc tới NTD về hồ sơ của ứng viên{' '}
                    <strong>{remindTarget.item.candidateName}</strong> cho vị trí{' '}
                    <strong>{remindTarget.item.jobTitle}</strong>.
                  </>
                ) : (
                  <>
                    Gửi 1 email &amp; thông báo tổng hợp nhắc{' '}
                    <strong>{remindTarget.company.companyName}</strong> duyệt toàn bộ{' '}
                    <strong>{remindTarget.company.pendingCount} hồ sơ</strong> đang chờ xử lý.
                  </>
                )}
              </p>

              {(remindTarget.kind === 'application' &&
                isRemindedRecently(remindTarget.item.lastRemindedAt)) ||
              (remindTarget.kind === 'company' &&
                isRemindedRecently(remindTarget.company.lastRemindedAt)) ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 font-medium text-amber-800">
                  Lưu ý: Công ty/hồ sơ này vừa được nhắc trong vòng 12 giờ qua. Bạn vẫn có thể gửi
                  nếu thực sự cần thiết.
                </p>
              ) : null}

              <div className="space-y-1.5">
                <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={remindEmail}
                    onChange={(e) => setRemindEmail(e.target.checked)}
                    className="h-4 w-4 accent-[#E8872A]"
                  />
                  Gửi Email nhắc kèm link mở thẳng trang duyệt CV
                </label>
                <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={remindInApp}
                    onChange={(e) => setRemindInApp(e.target.checked)}
                    className="h-4 w-4 accent-[#E8872A]"
                  />
                  Gửi thông báo chuông trong cổng NTD (tuyendung.inlink.vn)
                </label>
              </div>

              <label className="block font-semibold text-[#072348]">
                Lời nhắn thêm từ CSKH (tuỳ chọn)
                <textarea
                  rows={3}
                  value={remindMessage}
                  onChange={(e) => setRemindMessage(e.target.value)}
                  placeholder="VD: Ứng viên này có 5 năm kinh nghiệm Sales B2B thiết bị công nghiệp rất sát JD, anh/chị xem sớm nhé!"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-normal outline-none focus:border-[#072348]"
                />
              </label>

              {remindError ? (
                <p className="rounded-lg bg-rose-50 px-3 py-2 font-medium text-rose-700">
                  {remindError}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={remindPending}
                  onClick={() => setRemindTarget(null)}
                >
                  Huỷ
                </Button>
                <button
                  type="button"
                  disabled={remindPending}
                  onClick={submitRemind}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#E8872A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#d6781f] disabled:opacity-50"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  {remindPending ? 'Đang gửi…' : 'Gửi nhắc NTD ngay'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
