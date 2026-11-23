'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AvatarSetup } from '@/components/avatar/avatar-setup';
import { AppShell, PageHeader } from '@/components/layout/app-shell';

export default function AdminTeacherAvatarPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <AppShell roles={['admin']} wide>
      <PageHeader title="Teacher AI avatar" subtitle="Upload on the teacher’s behalf only with their explicit permission." actions={<Link className="text-sm text-brand underline" href="/admin">Back to admin</Link>} />
      <AvatarSetup endpoint={`/admin/teachers/${id}/avatar`} onBehalf />
    </AppShell>
  );
}
