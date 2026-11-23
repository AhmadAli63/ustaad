'use client';
import { AvatarSetup } from '@/components/avatar/avatar-setup';
import { AppShell, PageHeader } from '@/components/layout/app-shell';

export default function TeacherAvatarPage() {
  return (
    <AppShell roles={['teacher']} wide>
      <PageHeader title="My AI Teacher avatar" subtitle="Your photo and voice, used only for labelled AI revision lessons. You can withdraw at any time." />
      <AvatarSetup endpoint="/teacher/avatar" onBehalf={false} />
    </AppShell>
  );
}
