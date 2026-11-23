'use client';
import { TabsContent } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/states';
import type { Hub } from '@/app/courses/[offeringId]/page';

/** Tabs filled in by later phases (search, tutor, live lesson, resources, exam prep). */
export function CourseTabs({ hub: _hub }: { hub: Hub }) {
  return (
    <>
      {['search', 'tutor', 'lesson', 'resources', 'exam'].map((t) => (
        <TabsContent key={t} value={t}>
          <EmptyState title="Coming soon" />
        </TabsContent>
      ))}
    </>
  );
}
