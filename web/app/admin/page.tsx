import { notFound } from 'next/navigation';
import { requireAdmin, isMasterAdmin } from '@/lib/admin';
import AdminConsole from '@/components/yt/AdminConsole';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin console', robots: { index: false } };

// Server-side gate: non-admins get a 404, so the console's code and
// existence are never revealed. Every admin API checks the role again.
export default async function Page() {
    const admin = await requireAdmin();
    if (!admin) notFound();
    return <AdminConsole master={isMasterAdmin(admin)} />;
}
