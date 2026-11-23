'use client';
import { AppShell, PageHeader } from '@/components/layout/app-shell';
import { SearchPanel } from '@/components/search/search-panel';

export default function SearchPage() {
  return (
    <AppShell>
      <PageHeader title="Search" subtitle="Semantic search across every approved paper and note from your teachers." />
      <SearchPanel />
    </AppShell>
  );
}
