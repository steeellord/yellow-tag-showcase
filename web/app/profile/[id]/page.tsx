import PublicProfile from '@/components/yt/PublicProfile';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return <PublicProfile id={id} />;
}
