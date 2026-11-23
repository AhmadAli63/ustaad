'use client';
import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { DAYS, GOALS, LEARNING_STYLES } from '@ustaad/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/input';
import { ApiErrorView, EmptyState, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { useRequireUser, useSession } from '@/lib/session';
import { teacherName, type CourseRef, type Named, type TeacherRef } from '@/lib/types';
import { cn } from '@/lib/utils';

type CourseWithOfferings = CourseRef & { offerings: { _id: string; section: string; teacherId: TeacherRef }[] };
const STEPS = ['University', 'Department', 'Degree', 'Semester', 'Courses', 'Goals'];
const INTEREST_CHIPS = ['web development', 'AI/ML', 'mobile apps', 'databases', 'networks', 'security', 'competitive programming', 'UI/UX'];
const GOAL_LABEL: Record<string, string> = { pass: 'Just pass', good_grade: 'Good grade', mastery: 'Master it' };

export default function OnboardingPage() {
  const { me, loading } = useRequireUser({ allowNotOnboarded: true });
  const { refresh } = useSession();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [universityId, setUniversityId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [degreeId, setDegreeId] = useState('');
  const [semester, setSemester] = useState(5);
  const [section, setSection] = useState('');
  const [regNo, setRegNo] = useState('');
  const [picked, setPicked] = useState<Record<string, string>>({}); // courseId -> offeringId
  const [goals, setGoals] = useState<Record<string, string>>({}); // offeringId -> goal
  const [interests, setInterests] = useState<string[]>([]);
  const [weeklyHours, setWeeklyHours] = useState(8);
  const [preferredDays, setPreferredDays] = useState<string[]>(['mon', 'wed', 'fri']);
  const [learningStyle, setLearningStyle] = useState('mixed');
  const [language, setLanguage] = useState('en');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const unis = useApi<{ items: Named[] }>('/universities');
  const depts = useApi<{ items: Named[] }>(universityId ? `/universities/${universityId}/departments` : null);
  const degrees = useApi<{ items: (Named & { code: string; totalSemesters: number })[] }>(
    departmentId ? `/departments/${departmentId}/degrees` : null,
  );
  const courses = useApi<{ items: CourseWithOfferings[] }>(degreeId ? `/degrees/${degreeId}/courses` : null, { semester });

  useEffect(() => {
    if (me?.onboarded && me.semester) setSemester(me.semester);
  }, [me]);

  const offeringIds = useMemo(() => Object.values(picked).filter(Boolean), [picked]);
  const degree = degrees.data?.items.find((d) => d._id === degreeId);

  if (loading) return <LoadingBlock />;

  const canNext = [!!universityId, !!departmentId, !!degreeId, semester > 0, offeringIds.length > 0, true][step];

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await api('/me/onboarding', {
        method: 'POST',
        body: {
          universityId,
          departmentId,
          degreeId,
          semester,
          section,
          regNo,
          enrollments: offeringIds,
          profile: {
            goals: offeringIds.map((o) => ({ offeringId: o, goal: goals[o] ?? 'pass' })),
            interests,
            weeklyHours,
            preferredDays,
            learningStyle,
            language,
          },
        },
      });
      await refresh();
      router.push('/dashboard');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const chip = (active: boolean) =>
    cn('rounded-full border px-3 py-1.5 text-sm transition', active ? 'border-brand bg-brand text-white' : 'border-line bg-white hover:bg-paper');

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-semibold text-navy">Set up Ustaad</h1>
      <p className="mt-1 text-sm text-muted">Tell us where you study so we can show your teachers’ material.</p>

      <ol className="mt-6 flex flex-wrap gap-2" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s} className={cn('flex items-center gap-1.5 rounded-full px-3 py-1 text-xs', i === step ? 'bg-navy text-white' : i < step ? 'bg-success/10 text-success' : 'bg-black/5 text-muted')} aria-current={i === step ? 'step' : undefined}>
            {i < step && <Check className="size-3" aria-hidden />} {i + 1}. {s}
          </li>
        ))}
      </ol>

      <Card className="mt-6">
        <CardContent className="flex flex-col gap-5 pt-5">
          {step === 0 && (
            <Field label="University" htmlFor="uni">
              {unis.loading ? <LoadingBlock /> : (
                <Select id="uni" value={universityId} onChange={(e) => { setUniversityId(e.target.value); setDepartmentId(''); setDegreeId(''); setPicked({}); }}>
                  <option value="">Choose your university…</option>
                  {unis.data?.items.map((u) => <option key={u._id} value={u._id}>{u.name}</option>)}
                </Select>
              )}
            </Field>
          )}
          {step === 1 && (
            <Field label="Department" htmlFor="dept">
              <Select id="dept" value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); setDegreeId(''); setPicked({}); }}>
                <option value="">Choose your department…</option>
                {depts.data?.items.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
              </Select>
            </Field>
          )}
          {step === 2 && (
            <Field label="Degree" htmlFor="deg">
              <Select id="deg" value={degreeId} onChange={(e) => { setDegreeId(e.target.value); setPicked({}); }}>
                <option value="">Choose your degree…</option>
                {degrees.data?.items.map((d) => <option key={d._id} value={d._id}>{d.name} ({d.code})</option>)}
              </Select>
            </Field>
          )}
          {step === 3 && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Semester" htmlFor="sem">
                <Select id="sem" value={semester} onChange={(e) => { setSemester(Number(e.target.value)); setPicked({}); }}>
                  {Array.from({ length: degree?.totalSemesters ?? 8 }, (_, i) => <option key={i + 1} value={i + 1}>Semester {i + 1}</option>)}
                </Select>
              </Field>
              <Field label="Section" htmlFor="sec" hint="e.g. FA24-BSE-C">
                <Input id="sec" value={section} onChange={(e) => setSection(e.target.value)} />
              </Field>
              <Field label="Registration no." htmlFor="reg" hint="e.g. FA24-BSE-012">
                <Input id="reg" value={regNo} onChange={(e) => setRegNo(e.target.value)} />
              </Field>
            </div>
          )}
          {step === 4 && (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-2 text-sm font-medium">Tick your courses and choose the teacher/section for each</legend>
              {courses.loading && <LoadingBlock />}
              {courses.data?.items.length === 0 && <EmptyState title="No courses for this semester yet" body="Try another semester, or ask an admin to add offerings." />}
              {courses.data?.items.map((c) => {
                const checked = c._id in picked;
                return (
                  <div key={c._id} className={cn('rounded-lg border p-3', checked ? 'border-brand bg-brand/5' : 'border-line')}>
                    <label className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--color-brand)]"
                        checked={checked}
                        onChange={(e) => {
                          const next = { ...picked };
                          if (e.target.checked) next[c._id] = c.offerings.length === 1 ? c.offerings[0]!._id : '';
                          else delete next[c._id];
                          setPicked(next);
                        }}
                      />
                      <span className="font-medium">{c.code} · {c.title}</span>
                    </label>
                    {checked && (
                      <Select aria-label={`Teacher for ${c.title}`} className="mt-2" value={picked[c._id]} onChange={(e) => setPicked({ ...picked, [c._id]: e.target.value })}>
                        <option value="">Choose teacher / section…</option>
                        {c.offerings.map((o) => <option key={o._id} value={o._id}>{teacherName(o.teacherId)} · {o.section}</option>)}
                      </Select>
                    )}
                  </div>
                );
              })}
            </fieldset>
          )}
          {step === 5 && (
            <>
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Your goal per course</legend>
                <div className="flex flex-col gap-2">
                  {courses.data?.items.filter((c) => picked[c._id]).map((c) => (
                    <div key={c._id} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm">{c.title}</span>
                      <div className="flex gap-1">
                        {GOALS.map((g) => (
                          <button type="button" key={g} className={chip((goals[picked[c._id]!] ?? 'pass') === g)} onClick={() => setGoals({ ...goals, [picked[c._id]!]: g })}>
                            {GOAL_LABEL[g]}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Interests</legend>
                <div className="flex flex-wrap gap-2">
                  {INTEREST_CHIPS.map((i) => (
                    <button type="button" key={i} aria-pressed={interests.includes(i)} className={chip(interests.includes(i))} onClick={() => setInterests(interests.includes(i) ? interests.filter((x) => x !== i) : [...interests, i])}>
                      {i}
                    </button>
                  ))}
                </div>
              </fieldset>
              <Field label={`Free study hours per week: ${weeklyHours}`} htmlFor="hours">
                <input id="hours" type="range" min={1} max={30} value={weeklyHours} onChange={(e) => setWeeklyHours(Number(e.target.value))} className="accent-[var(--color-brand)]" />
              </Field>
              <fieldset>
                <legend className="mb-2 text-sm font-medium">Preferred study days</legend>
                <div className="flex flex-wrap gap-2">
                  {DAYS.map((d) => (
                    <button type="button" key={d} aria-pressed={preferredDays.includes(d)} className={chip(preferredDays.includes(d))} onClick={() => setPreferredDays(preferredDays.includes(d) ? preferredDays.filter((x) => x !== d) : [...preferredDays, d])}>
                      {d[0]!.toUpperCase() + d.slice(1)}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Learning style" htmlFor="style">
                  <Select id="style" value={learningStyle} onChange={(e) => setLearningStyle(e.target.value)}>
                    {LEARNING_STYLES.map((s) => <option key={s} value={s}>{s[0]!.toUpperCase() + s.slice(1)}</option>)}
                  </Select>
                </Field>
                <Field label="Tutor language" htmlFor="lang">
                  <Select id="lang" value={language} onChange={(e) => setLanguage(e.target.value)}>
                    <option value="en">English</option>
                    <option value="roman_ur">Roman Urdu + English</option>
                  </Select>
                </Field>
              </div>
            </>
          )}

          {!!error && <ApiErrorView error={error} />}

          <div className="flex justify-between pt-2">
            <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
            {step < STEPS.length - 1 ? (
              <Button disabled={!canNext || (step === 4 && Object.values(picked).some((v) => !v))} onClick={() => setStep(step + 1)}>Next</Button>
            ) : (
              <Button variant="accent" disabled={busy || preferredDays.length === 0} onClick={submit}>{busy ? 'Saving…' : 'Finish'}</Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
