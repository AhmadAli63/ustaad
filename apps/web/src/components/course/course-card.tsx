import { CalendarClock, FileText } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { teacherName, type Offering } from '@/lib/types';
import { daysUntil } from '@/lib/utils';

export function nextExam(o: Pick<Offering, 'midtermDate' | 'finalDate' | 'quizDates'>) {
  const all = [
    ...(o.quizDates ?? []).map((d) => ({ label: 'Quiz', d })),
    ...(o.midtermDate ? [{ label: 'Midterm', d: o.midtermDate }] : []),
    ...(o.finalDate ? [{ label: 'Final', d: o.finalDate }] : []),
  ]
    .map((x) => ({ ...x, days: daysUntil(x.d)! }))
    .filter((x) => x.days >= 0)
    .sort((a, b) => a.days - b.days);
  return all[0] ?? null;
}

export function CourseCard({ o }: { o: Offering }) {
  const exam = nextExam(o);
  return (
    <Link href={`/courses/${o._id}`} className="group rounded-xl border border-line bg-white p-5 transition hover:border-brand hover:shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <Badge variant="muted">{o.courseId.code}</Badge>
        {exam && (
          <Badge variant={exam.days <= 7 ? 'amber' : 'outline'}>
            <CalendarClock className="size-3" aria-hidden /> {exam.label} in {exam.days}d
          </Badge>
        )}
      </div>
      <h3 className="mt-3 font-semibold text-navy group-hover:text-brand">{o.courseId.title}</h3>
      <p className="text-sm text-muted">{teacherName(o.teacherId)} · {o.section}</p>
      <p className="mt-3 flex items-center gap-1 text-xs text-muted">
        <FileText className="size-3" aria-hidden /> {o.materialCount ?? 0} approved files
      </p>
    </Link>
  );
}
