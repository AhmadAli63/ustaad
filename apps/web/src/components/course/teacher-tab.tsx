'use client';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { teacherName, type CourseRef, type TeacherRef } from '@/lib/types';

type TeacherInfo = {
  teacher: TeacherRef & { bio?: string };
  offerings: { _id: string; section: string; semesterLabel: string; courseId: CourseRef }[];
  avatarStatus: string;
  paperPattern: { _id: { examType?: string; year?: number }; n: number }[];
};

export function TeacherTab({ teacherId }: { teacherId: string }) {
  const { data } = useApi<TeacherInfo>(`/teachers/${teacherId}`);
  if (!data) return <LoadingBlock />;
  return <TeacherProfile data={data} />;
}

export function TeacherProfile({ data }: { data: TeacherInfo }) {
  const { teacher } = data;
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Card>
        <CardContent className="flex flex-col items-center gap-3 pt-5 text-center">
          {teacher.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={teacher.photoUrl} alt={teacherName(teacher)} className="size-24 rounded-full object-cover" />
          ) : (
            <div className="grid size-24 place-items-center rounded-full bg-brand/10 text-2xl font-semibold text-brand">{teacher.name[0]}</div>
          )}
          <div>
            <p className="font-semibold text-navy">{teacherName(teacher)}</p>
            {teacher.bio && <p className="text-sm text-muted">{teacher.bio}</p>}
          </div>
          <Badge variant={data.avatarStatus === 'ready' ? 'success' : 'muted'}>
            AI Teacher: {data.avatarStatus === 'ready' ? 'available' : 'not set up'}
          </Badge>
          <Link className="text-sm text-brand underline" href={`/teachers/${teacher._id}`}>Full profile</Link>
        </CardContent>
      </Card>
      <Card className="md:col-span-2">
        <CardHeader><CardTitle>Courses</CardTitle></CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-1 text-sm">
            {data.offerings.map((o) => <li key={o._id}>{o.courseId.code} {o.courseId.title} · {o.section} · {o.semesterLabel}</li>)}
          </ul>
          <h4 className="mt-5 text-sm font-semibold text-navy">Paper pattern</h4>
          {data.paperPattern.length === 0 ? <p className="text-sm text-muted">No approved papers yet.</p> : (
            <div className="mt-2 flex flex-wrap gap-2">
              {data.paperPattern.map((p, i) => <Badge key={i} variant="outline">{p._id.examType ?? 'paper'} {p._id.year ?? ''}: {p.n}</Badge>)}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
