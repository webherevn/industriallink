import { Suspense } from 'react';
import { AdminApplicationsClient } from '@/components/admin-applications';
import { AdminShell } from '@/components/admin-shell';

export default function AdminApplicationsPage() {
  return (
    <AdminShell fullWidth>
      <Suspense fallback={<div className="py-10 text-center text-sm text-slate-400">Đang tải…</div>}>
        <AdminApplicationsClient />
      </Suspense>
    </AdminShell>
  );
}
