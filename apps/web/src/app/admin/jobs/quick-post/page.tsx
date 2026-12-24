import { AdminQuickPostClient } from '@/components/admin-quick-post';
import { AdminShell } from '@/components/admin-shell';

export default function AdminQuickPostPage() {
  return (
    <AdminShell fullWidth>
      <AdminQuickPostClient />
    </AdminShell>
  );
}
