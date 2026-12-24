'use client';

import {
  type AdminQuickPostJobResponse,
  type JdSalesFieldKey,
  type JdTechnicalFieldKey,
  type ParsedSalesJobDraft,
  type ParsedTechnicalJobDraft,
} from '@industriallink/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Phone,
  Plus,
  Rocket,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { JdSalesForm } from '@/components/jd-sales-form';
import { JdTechnicalForm } from '@/components/jd-technical-form';
import { Button, Input } from '@/components/ui';
import {
  createAdminQuickPost,
  fetchAdminJobs,
  parseAdminQuickPost,
} from '@/lib/admin-jobs';
import { ApiError } from '@/lib/api';
import {
  emptyJdSalesForm,
  formToCreateJobRequest,
  parsedJobToForm,
  type JdSalesFormState,
} from '@/lib/jd-sales-form';
import {
  emptyJdTechnicalForm,
  formToCreateTechnicalJobRequest,
  parsedJobToTechnicalForm,
  type JdTechnicalFormState,
} from '@/lib/jd-technical-form';
import { siteUrl } from '@/lib/public-paths';

export function AdminQuickPostClient() {
  const [track, setTrack] = useState<'sales' | 'technical'>('sales');
  const [rawPost, setRawPost] = useState('');
  const [extractedInfo, setExtractedInfo] = useState<{
    phones: string[];
    emails: string[];
    companyNameHint: string | null;
  } | null>(null);

  // Doanh nghiệp: tạo nhanh mới hoặc chọn có sẵn
  const [companyMode, setCompanyMode] = useState<'new' | 'existing'>('new');
  const [companyId, setCompanyId] = useState('');
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newCompanyPhone, setNewCompanyPhone] = useState('');
  const [newCompanyEmail, setNewCompanyEmail] = useState('');
  const [newCompanyHrName, setNewCompanyHrName] = useState('');
  const [newCompanyAddress, setNewCompanyAddress] = useState('');
  const [sourceNote, setSourceNote] = useState('Group Facebook tuyển dụng công nghiệp');

  // Cài đặt đăng tin
  const [deadlineDays, setDeadlineDays] = useState<number>(20);
  const [publishImmediately, setPublishImmediately] = useState(true);

  // Form JD chuẩn
  const [salesForm, setSalesForm] = useState<JdSalesFormState>(() => emptyJdSalesForm());
  const [techForm, setTechForm] = useState<JdTechnicalFormState>(() => emptyJdTechnicalForm());
  const [salesUncertain, setSalesUncertain] = useState<JdSalesFieldKey[]>([]);
  const [techUncertain, setTechUncertain] = useState<JdTechnicalFieldKey[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<AdminQuickPostJobResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Danh sách công ty có sẵn để chọn khi cần
  const { data: jobsMeta } = useQuery({
    queryKey: ['admin-jobs-companies-meta'],
    queryFn: () => fetchAdminJobs({ limit: 1 }),
  });

  const parseMutation = useMutation({
    mutationFn: () => parseAdminQuickPost({ text: rawPost, track }),
    onSuccess: (res) => {
      setError(null);
      setExtractedInfo(res.extractedContact);

      if (res.track === 'sales') {
        const draft = res.draft as ParsedSalesJobDraft;
        setSalesForm(parsedJobToForm(draft));
        setSalesUncertain(draft.uncertainKeys ?? []);
      } else {
        const draft = res.draft as ParsedTechnicalJobDraft;
        setTechForm(parsedJobToTechnicalForm(draft));
        setTechUncertain(draft.uncertainKeys ?? []);
      }

      if (companyMode === 'new') {
        if (!newCompanyName.trim() && res.extractedContact.companyNameHint) {
          setNewCompanyName(res.extractedContact.companyNameHint);
        }
        if (!newCompanyPhone.trim() && res.extractedContact.phones[0]) {
          setNewCompanyPhone(res.extractedContact.phones[0]);
        }
        if (!newCompanyEmail.trim() && res.extractedContact.emails[0]) {
          setNewCompanyEmail(res.extractedContact.emails[0]);
        }
      }
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'AI không phân tích được nội dung bài viết');
    },
  });

  const submitMutation = useMutation({
    mutationFn: () => {
      const payload =
        track === 'sales'
          ? formToCreateJobRequest(salesForm, publishImmediately)
          : formToCreateTechnicalJobRequest(techForm, publishImmediately);
      return createAdminQuickPost({
        ...(companyMode === 'existing'
          ? { companyId }
          : {
              newCompany: {
                name: newCompanyName.trim(),
                address: newCompanyAddress.trim() || undefined,
                contactPhone: newCompanyPhone.trim() || undefined,
                contactEmail: newCompanyEmail.trim() || undefined,
                hrName: newCompanyHrName.trim() || undefined,
                sourceNote: sourceNote.trim() || undefined,
              },
            }),
        jobTrack: track,
        job: payload,
        publishImmediately,
        deadlineDays,
        sourceNote: sourceNote.trim() || undefined,
      });
    },
    onSuccess: (res) => {
      setError(null);
      setCreatedResult(res);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    onError: (err) => {
      setError(err instanceof ApiError ? err.message : 'Không đăng được tin tuyển dụng hộ');
    },
  });

  function copyText(text: string, key: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((c) => (c === key ? null : c)), 1800);
    }
  }

  function resetForNextPost() {
    setCreatedResult(null);
    setRawPost('');
    setExtractedInfo(null);
    setNewCompanyName('');
    setNewCompanyPhone('');
    setNewCompanyEmail('');
    setNewCompanyHrName('');
    setNewCompanyAddress('');
    setSalesForm(emptyJdSalesForm());
    setTechForm(emptyJdTechnicalForm());
    setSalesUncertain([]);
    setTechUncertain([]);
    setError(null);
  }

  function handleSubmit() {
    setError(null);
    if (companyMode === 'existing' && !companyId) {
      setError('Vui lòng chọn công ty có sẵn hoặc chuyển sang Tạo nhanh công ty mới.');
      return;
    }
    if (companyMode === 'new' && newCompanyName.trim().length < 2) {
      setError('Vui lòng nhập tên công ty (tối thiểu 2 ký tự).');
      return;
    }
    const title = track === 'sales' ? salesForm.title.trim() : techForm.title.trim();
    const desc = track === 'sales' ? salesForm.description.trim() : techForm.description.trim();
    if (!title) {
      setError('Vui lòng nhập tiêu đề tin tuyển dụng.');
      return;
    }
    if (!desc) {
      setError('Vui lòng nhập mô tả công việc.');
      return;
    }
    submitMutation.mutate();
  }

  const publicUrl = createdResult ? `${siteUrl()}${createdResult.publicPath}` : '';
  const zaloTemplate = createdResult
    ? `Chào anh/chị${newCompanyHrName.trim() ? ` ${newCompanyHrName.trim()}` : ''}, em thấy bên ${createdResult.company.name} đang tuyển vị trí "${createdResult.job.title}" trên group. Em bên inlink.vn (nền tảng tuyển dụng chuyên khối Sales B2B & Kỹ thuật công nghiệp) đã đăng hỗ trợ miễn phí tin này lên sàn để giúp mình tiếp cận thêm ứng viên đúng ngành:\n${publicUrl}\n\nKhi có ứng viên phù hợp nộp hồ sơ, em sẽ gửi ngay qua Zalo này để anh/chị xem và phỏng vấn nhé!`
    : '';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin/jobs"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#072348]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Quay lại danh sách tin tuyển dụng
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#072348]">
            Đăng tin hộ nhanh (Facebook / NTD)
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Dán bài tuyển dụng từ group Facebook → AI tự tách JD, tự chọn ngành, tự lọc SĐT/Email và đăng ngay trong 1 tài khoản SuperAdmin.
          </p>
        </div>
      </div>

      {/* Kết quả sau khi đăng thành công */}
      {createdResult ? (
        <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
              <div>
                <h2 className="text-base font-bold text-emerald-900">
                  Đã đăng tin hộ thành công — {createdResult.job.code}
                </h2>
                <p className="mt-0.5 text-xs text-emerald-800">
                  <strong>{createdResult.job.title}</strong> · Công ty:{' '}
                  <strong>{createdResult.company.name}</strong> ({createdResult.company.code})
                  {createdResult.company.unclaimed ? ' · Đang chờ bàn giao cho NTD' : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                Xem tin công khai <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                onClick={resetForNextPost}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#072348] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0B468C]"
              >
                <Plus className="h-3.5 w-3.5" /> Đăng tiếp tin khác
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200/80 bg-white p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-[#072348]">
                Mẫu tin nhắn Zalo gửi HR xác nhận (1 click copy)
              </p>
              <div className="flex flex-wrap gap-2">
                {createdResult.company.contactPhone ? (
                  <button
                    type="button"
                    onClick={() => copyText(createdResult.company.contactPhone!, 'hr-phone')}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Phone className="h-3 w-3 text-[#E8872A]" />
                    {createdResult.company.contactPhone}
                    {copiedKey === 'hr-phone' ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-slate-400" />
                    )}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => copyText(zaloTemplate, 'zalo-msg')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#E8872A] px-3 py-1.5 font-semibold text-white hover:bg-[#d6781f]"
                >
                  {copiedKey === 'zalo-msg' ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Đã copy tin nhắn!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy tin nhắn Zalo
                    </>
                  )}
                </button>
              </div>
            </div>
            <pre className="mt-2.5 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700">
              {zaloTemplate}
            </pre>
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      {/* Bước 1: Dán bài Facebook & AI Parse */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#072348]">
              Bước 1 · Chọn khối vị trí &amp; Dán bài tuyển dụng Facebook
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              AI sẽ tự tách JD, tự chọn đúng nhóm ngành theo sản phẩm và tự xoá SĐT/Email khỏi nội dung công khai.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
            <button
              type="button"
              onClick={() => setTrack('sales')}
              className={clsx(
                'rounded-lg px-3.5 py-1.5 font-semibold transition',
                track === 'sales' ? 'bg-[#072348] text-white' : 'text-slate-600 hover:text-[#072348]',
              )}
            >
              Khối Kinh doanh (Sales B2B)
            </button>
            <button
              type="button"
              onClick={() => setTrack('technical')}
              className={clsx(
                'rounded-lg px-3.5 py-1.5 font-semibold transition',
                track === 'technical'
                  ? 'bg-[#072348] text-white'
                  : 'text-slate-600 hover:text-[#072348]',
              )}
            >
              Khối Kỹ thuật
            </button>
          </div>
        </div>

        <textarea
          rows={6}
          value={rawPost}
          onChange={(e) => setRawPost(e.target.value)}
          placeholder="Dán nguyên bài đăng tuyển dụng từ group Facebook vào đây (gồm cả tên công ty, lương, mô tả, SĐT/Zalo HR)..."
          className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50/40 p-3 text-sm text-slate-800 outline-none focus:border-[#072348] focus:bg-white"
        />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            {extractedInfo ? (
              <span>
                Đã trích xuất liên hệ nội bộ:{' '}
                <strong>
                  {extractedInfo.phones.length > 0 ? extractedInfo.phones.join(', ') : 'Không thấy SĐT'}
                </strong>
                {extractedInfo.emails.length > 0 ? ` · ${extractedInfo.emails.join(', ')}` : ''}
              </span>
            ) : (
              <span>SĐT/Email trong bài sẽ được tự động gỡ khỏi JD và chuyển xuống mục liên hệ nội bộ.</span>
            )}
          </div>
          <button
            type="button"
            disabled={parseMutation.isPending || rawPost.trim().length < 20}
            onClick={() => parseMutation.mutate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E8872A] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#d6781f] disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {parseMutation.isPending ? 'AI đang phân tích…' : 'AI phân tích & điền form JD'}
          </button>
        </div>
      </div>

      {/* Bước 2: Thông tin Doanh nghiệp */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#0B468C]" />
            <h2 className="text-sm font-bold text-[#072348]">
              Bước 2 · Doanh nghiệp nhận tin (lưu nội bộ liên hệ HR)
            </h2>
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
            <button
              type="button"
              onClick={() => setCompanyMode('new')}
              className={clsx(
                'rounded-lg px-3 py-1.5 font-semibold transition',
                companyMode === 'new' ? 'bg-[#072348] text-white' : 'text-slate-600',
              )}
            >
              + Tạo nhanh công ty mới
            </button>
            <button
              type="button"
              onClick={() => setCompanyMode('existing')}
              className={clsx(
                'rounded-lg px-3 py-1.5 font-semibold transition',
                companyMode === 'existing' ? 'bg-[#072348] text-white' : 'text-slate-600',
              )}
            >
              Chọn công ty đã có
            </button>
          </div>
        </div>

        {companyMode === 'new' ? (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-xs font-semibold text-slate-700 sm:col-span-2 lg:col-span-1">
              Tên công ty *
              <Input
                className="mt-1"
                value={newCompanyName}
                onChange={(e) => setNewCompanyName(e.target.value)}
                placeholder="VD: Công ty TNHH Thiết bị Khí nén ABC"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              SĐT / Zalo HR (nội bộ CSKH)
              <Input
                className="mt-1"
                value={newCompanyPhone}
                onChange={(e) => setNewCompanyPhone(e.target.value)}
                placeholder="VD: 0912345678"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Email HR (nếu có)
              <Input
                className="mt-1"
                value={newCompanyEmail}
                onChange={(e) => setNewCompanyEmail(e.target.value)}
                placeholder="hr@congty.vn"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Tên người đăng / HR
              <Input
                className="mt-1"
                value={newCompanyHrName}
                onChange={(e) => setNewCompanyHrName(e.target.value)}
                placeholder="VD: Chị Lan HR"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Địa chỉ / Tỉnh thành
              <Input
                className="mt-1"
                value={newCompanyAddress}
                onChange={(e) => setNewCompanyAddress(e.target.value)}
                placeholder="VD: KCN VSIP, Bắc Ninh"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Nguồn tin (ghi chú nội bộ)
              <Input
                className="mt-1"
                value={sourceNote}
                onChange={(e) => setSourceNote(e.target.value)}
                placeholder="Group Facebook / Link bài đăng..."
              />
            </label>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold text-slate-700">
              Chọn công ty đã có trên sàn *
              <select
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-[#072348]"
              >
                <option value="">— Chọn công ty —</option>
                {(jobsMeta?.companies ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              Nguồn tin (ghi chú nội bộ)
              <Input
                className="mt-1"
                value={sourceNote}
                onChange={(e) => setSourceNote(e.target.value)}
                placeholder="Group Facebook / Link bài đăng..."
              />
            </label>
          </div>
        )}
      </div>

      {/* Bước 3: Rà soát JD chuẩn & Đăng ngay */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm font-bold text-[#072348]">
              Bước 3 · Rà soát nội dung JD chuẩn AI Matching &amp; Đăng tin
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Kiểm tra nhanh tiêu đề, ngành, sản phẩm, lương, địa điểm trước khi công khai.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 font-medium text-slate-700">
              Hạn nộp:
              <select
                value={deadlineDays}
                onChange={(e) => setDeadlineDays(Number(e.target.value))}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-[#072348]"
              >
                <option value={15}>15 ngày</option>
                <option value={20}>20 ngày (Khuyên dùng)</option>
                <option value={30}>30 ngày</option>
              </select>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
              <input
                type="checkbox"
                checked={publishImmediately}
                onChange={(e) => setPublishImmediately(e.target.checked)}
                className="h-4 w-4 accent-[#E8872A]"
              />
              Công khai ngay (tự duyệt)
            </label>
          </div>
        </div>

        {track === 'sales' ? (
          <JdSalesForm
            form={salesForm}
            onChange={(patch) => setSalesForm((prev) => ({ ...prev, ...patch }))}
            uncertainKeys={salesUncertain}
          />
        ) : (
          <JdTechnicalForm
            form={techForm}
            onChange={(patch) => setTechForm((prev) => ({ ...prev, ...patch }))}
            uncertainKeys={techUncertain}
          />
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <Link href="/admin/jobs">
            <Button type="button" variant="outline">
              Huỷ
            </Button>
          </Link>
          <button
            type="button"
            disabled={submitMutation.isPending}
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#072348] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0B468C] disabled:opacity-50"
          >
            <Rocket className="h-4 w-4" />
            {submitMutation.isPending
              ? 'Đang đăng tin hộ…'
              : publishImmediately
                ? 'Đăng tin công khai ngay'
                : 'Lưu bản nháp'}
          </button>
        </div>
      </div>
    </div>
  );
}
