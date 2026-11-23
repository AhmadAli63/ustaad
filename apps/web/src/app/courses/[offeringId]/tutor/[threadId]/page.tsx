'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { AppShell, PageHeader } from '@/components/layout/app-shell';
import { TutorTab } from '@/components/tutor/tutor-tab';
import { LoadingBlock } from '@/components/ui/states';

export default function TutorThreadPage() {
  const { offeringId, threadId } = useParams<{ offeringId: string; threadId: string }>();
  return (
    <AppShell wide>
      <PageHeader title="AI tutor" actions={<Link className="text-sm text-brand underline" href={`/courses/${offeringId}`}>Back to course</Link>} />
      <Suspense fallback={<LoadingBlock />}>
        <TutorTab offeringId={offeringId} initialThreadId={threadId} />
      </Suspense>
    </AppShell>
  );
}
