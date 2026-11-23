'use client';
import { TabsContent } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/states';
import { SearchPanel } from '@/components/search/search-panel';
import type { Hub } from '@/app/courses/[offeringId]/page';
import { ExamPrepTab } from './exam-prep-tab';
import { TutorTab } from '@/components/tutor/tutor-tab';

/** Course hub tabs beyond Materials/Teacher. */
export function CourseTabs({ hub }: { hub: Hub }) {
  const scope = { offeringId: hub.offering._id, courseId: hub.course._id, teacherId: hub.teacher._id };
  return (
    <>
      <TabsContent value="search"><SearchPanel offering={scope} /></TabsContent>
      <TabsContent value="tutor"><TutorTab offeringId={hub.offering._id} /></TabsContent>
      <TabsContent value="exam"><ExamPrepTab offeringId={hub.offering._id} /></TabsContent>
      {['lesson', 'resources'].map((t) => (
        <TabsContent key={t} value={t}><EmptyState title="Coming soon" /></TabsContent>
      ))}
    </>
  );
}
