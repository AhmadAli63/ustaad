'use client';
import { TabsContent } from '@/components/ui/tabs';
import { SearchPanel } from '@/components/search/search-panel';
import type { Hub } from '@/app/courses/[offeringId]/page';
import { ExamPrepTab } from './exam-prep-tab';
import { TutorTab } from '@/components/tutor/tutor-tab';
import { LiveLessonTab } from '@/components/lesson/live-lesson-tab';
import { ResourcesTab } from './resources-tab';

/** Course hub tabs beyond Materials/Teacher. */
export function CourseTabs({ hub }: { hub: Hub }) {
  const scope = { offeringId: hub.offering._id, courseId: hub.course._id, teacherId: hub.teacher._id };
  return (
    <>
      <TabsContent value="search"><SearchPanel offering={scope} /></TabsContent>
      <TabsContent value="tutor"><TutorTab offeringId={hub.offering._id} /></TabsContent>
      <TabsContent value="lesson"><LiveLessonTab hub={hub} /></TabsContent>
      <TabsContent value="exam"><ExamPrepTab offeringId={hub.offering._id} /></TabsContent>
      <TabsContent value="resources"><ResourcesTab offeringId={hub.offering._id} courseId={hub.course._id} /></TabsContent>
    </>
  );
}
