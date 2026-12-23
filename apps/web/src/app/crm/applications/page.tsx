import { Suspense } from 'react';
import { AdminApplicationsClient } from '@/components/admin-applications';
import { CrmShell } from '@/components/crm-shell';

export default function CrmApplicationsPage() {
  return (
    <CrmShell>
      <Suspense fallback={<div className="py-10 text-center text-sm text-slate-400">Đang tải…</div>}>
        <AdminApplicationsClient scope="crm" />
      </Suspense>
    </CrmShell>
  );
}
