'use client';
import { Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { ROLES } from '@ustaad/shared';
import { AppShell, PageHeader } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { ApiErrorView, EmptyState, LoadingBlock } from '@/components/ui/states';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/utils';

type FieldDef = { key: string; label: string; type: 'text' | 'number' | 'list' | 'date' | 'ref' | 'textarea' | 'bool'; ref?: Entity; required?: boolean };
type Entity = 'universities' | 'departments' | 'degrees' | 'courses' | 'teachers' | 'offerings';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any> & { _id: string };

const ENTITIES: Record<Entity, { label: string; fields: FieldDef[]; display: (r: Row) => string }> = {
  universities: {
    label: 'Universities',
    display: (r) => r.name,
    fields: [
      { key: 'name', label: 'Name', type: 'text', required: true },
      { key: 'slug', label: 'Slug', type: 'text', required: true },
      { key: 'emailDomains', label: 'Email domains (comma separated)', type: 'list' },
      { key: 'city', label: 'City', type: 'text' },
      { key: 'active', label: 'Active', type: 'bool' },
    ],
  },
  departments: {
    label: 'Departments',
    display: (r) => r.name,
    fields: [
      { key: 'universityId', label: 'University', type: 'ref', ref: 'universities', required: true },
      { key: 'name', label: 'Name', type: 'text', required: true },
      { key: 'slug', label: 'Slug', type: 'text', required: true },
    ],
  },
  degrees: {
    label: 'Degrees',
    display: (r) => `${r.name} (${r.code})`,
    fields: [
      { key: 'universityId', label: 'University', type: 'ref', ref: 'universities', required: true },
      { key: 'departmentId', label: 'Department', type: 'ref', ref: 'departments', required: true },
      { key: 'name', label: 'Name', type: 'text', required: true },
      { key: 'code', label: 'Code', type: 'text', required: true },
      { key: 'totalSemesters', label: 'Semesters', type: 'number' },
    ],
  },
  courses: {
    label: 'Courses',
    display: (r) => `${r.code} ${r.title}`,
    fields: [
      { key: 'universityId', label: 'University', type: 'ref', ref: 'universities', required: true },
      { key: 'departmentId', label: 'Department', type: 'ref', ref: 'departments', required: true },
      { key: 'code', label: 'Code', type: 'text', required: true },
      { key: 'title', label: 'Title', type: 'text', required: true },
      { key: 'creditHours', label: 'Credit hours', type: 'number' },
      { key: 'description', label: 'Description', type: 'textarea' },
      { key: 'topics', label: 'Syllabus topics (comma separated)', type: 'list' },
    ],
  },
  teachers: {
    label: 'Teachers',
    display: (r) => `${r.title ?? ''} ${r.name}`.trim(),
    fields: [
      { key: 'universityId', label: 'University', type: 'ref', ref: 'universities', required: true },
      { key: 'departmentId', label: 'Department', type: 'ref', ref: 'departments', required: true },
      { key: 'title', label: 'Title (Sir, Dr., Ms.)', type: 'text' },
      { key: 'name', label: 'Name', type: 'text', required: true },
      { key: 'email', label: 'Email', type: 'text' },
      { key: 'bio', label: 'Bio', type: 'textarea' },
    ],
  },
  offerings: {
    label: 'Offerings',
    display: (r) => `${r.semesterLabel} · ${r.section}`,
    fields: [
      { key: 'universityId', label: 'University', type: 'ref', ref: 'universities', required: true },
      { key: 'degreeId', label: 'Degree', type: 'ref', ref: 'degrees', required: true },
      { key: 'courseId', label: 'Course', type: 'ref', ref: 'courses', required: true },
      { key: 'teacherId', label: 'Teacher', type: 'ref', ref: 'teachers', required: true },
      { key: 'semester', label: 'Semester no.', type: 'number' },
      { key: 'semesterLabel', label: 'Term label (e.g. Fall 2026)', type: 'text', required: true },
      { key: 'section', label: 'Section', type: 'text' },
      { key: 'midtermDate', label: 'Midterm date', type: 'date' },
      { key: 'finalDate', label: 'Final date', type: 'date' },
    ],
  },
};

export default function AdminPage() {
  return (
    <AppShell roles={['admin']} wide>
      <PageHeader title="Admin" subtitle="Manage the catalog, users, teacher avatars and automation." />
      <Tabs defaultValue="universities">
        <TabsList>
          {Object.entries(ENTITIES).map(([k, v]) => <TabsTrigger key={k} value={k}>{v.label}</TabsTrigger>)}
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="runs">Workflow runs</TabsTrigger>
          <TabsTrigger value="usage">Usage</TabsTrigger>
        </TabsList>
        {(Object.keys(ENTITIES) as Entity[]).map((k) => <TabsContent key={k} value={k}><Crud entity={k} /></TabsContent>)}
        <TabsContent value="users"><Users /></TabsContent>
        <TabsContent value="runs"><Runs /></TabsContent>
        <TabsContent value="usage"><Usage /></TabsContent>
      </Tabs>
    </AppShell>
  );
}

function RefSelect({ entity, value, onChange, id }: { entity: Entity; value: string; onChange: (v: string) => void; id: string }) {
  const { data } = useApi<{ items: Row[] }>(`/admin/${entity}`);
  return (
    <Select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose…</option>
      {data?.items.map((r) => <option key={r._id} value={r._id}>{ENTITIES[entity].display(r)}</option>)}
    </Select>
  );
}

function Crud({ entity }: { entity: Entity }) {
  const def = ENTITIES[entity];
  const { data, loading, error, reload } = useApi<{ items: Row[] }>(`/admin/${entity}`);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<Row>({ _id: '' });

  const start = (r?: Row) => {
    setEditing(r ?? { _id: '' });
    setForm(r ? { ...r } : { _id: '' });
  };
  const save = async () => {
    const payload: Record<string, unknown> = {};
    for (const f of def.fields) {
      const v = form[f.key];
      if (v === undefined || v === '') continue;
      if (f.type === 'number') payload[f.key] = Number(v);
      else if (f.type === 'list') payload[f.key] = Array.isArray(v) ? v : String(v).split(',').map((s) => s.trim()).filter(Boolean);
      else if (f.type === 'ref') payload[f.key] = typeof v === 'object' ? v._id : v;
      else payload[f.key] = v;
    }
    try {
      if (editing?._id) await api(`/admin/${entity}/${editing._id}`, { method: 'PATCH', body: payload });
      else await api(`/admin/${entity}`, { method: 'POST', body: payload });
      toast.success('Saved');
      setEditing(null);
      void reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const remove = async (r: Row) => {
    if (!window.confirm(`Delete ${def.display(r)}?`)) return;
    await api(`/admin/${entity}/${r._id}`, { method: 'DELETE' }).catch((e) => toast.error(e.message));
    void reload();
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>{def.label}</CardTitle>
          <Button size="sm" onClick={() => start()}>New</Button>
        </CardHeader>
        <CardContent>
          {loading && !data ? <LoadingBlock /> : error ? <ApiErrorView error={error} /> : !data?.items.length ? <EmptyState title="Nothing here yet" /> : (
            <ul className="divide-y divide-line">
              {data.items.map((r) => (
                <li key={r._id} className="flex items-center justify-between gap-2 py-2">
                  <span className="text-sm">{def.display(r)}</span>
                  <span className="flex gap-1">
                    {entity === 'teachers' && <Button size="sm" variant="outline" asChild><Link href={`/admin/teachers/${r._id}/avatar`}>AI avatar</Link></Button>}
                    <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => start(r)}><Pencil /></Button>
                    <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => remove(r)}><Trash2 /></Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      {editing && (
        <Card>
          <CardHeader><CardTitle>{editing._id ? 'Edit' : 'New'}</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            {def.fields.map((f) => {
              const id = `${entity}-${f.key}`;
              const v = form[f.key];
              const set = (val: unknown) => setForm({ ...form, [f.key]: val });
              return (
                <Field key={f.key} label={f.label + (f.required ? ' *' : '')} htmlFor={id}>
                  {f.type === 'ref' ? <RefSelect id={id} entity={f.ref!} value={typeof v === 'object' && v ? v._id : v} onChange={set} />
                    : f.type === 'textarea' ? <Textarea id={id} value={v ?? ''} onChange={(e) => set(e.target.value)} />
                    : f.type === 'bool' ? <input id={id} type="checkbox" checked={v ?? true} onChange={(e) => set(e.target.checked)} className="size-4" />
                    : f.type === 'date' ? <Input id={id} type="date" value={v ? String(v).slice(0, 10) : ''} onChange={(e) => set(e.target.value)} />
                    : <Input id={id} type={f.type === 'number' ? 'number' : 'text'} value={Array.isArray(v) ? v.join(', ') : (v ?? '')} onChange={(e) => set(e.target.value)} />}
                </Field>
              );
            })}
            <div className="flex gap-2">
              <Button onClick={save}>Save</Button>
              <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Users() {
  const [q, setQ] = useState('');
  const { data, reload } = useApi<{ items: Row[] }>('/admin/users', { q });
  return (
    <Card>
      <CardHeader><Input aria-label="Search users" placeholder="Search by name or email" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" /></CardHeader>
      <CardContent>
        <ul className="divide-y divide-line">
          {data?.items.map((u) => (
            <li key={u._id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>{u.name} · <span className="text-muted">{u.email}</span> {!u.emailVerified && <Badge variant="muted">unverified</Badge>}</span>
              <Select aria-label={`Role for ${u.email}`} className="w-36" value={u.role} onChange={async (e) => { await api(`/admin/users/${u._id}`, { method: 'PATCH', body: { role: e.target.value } }); toast.success('Role updated'); void reload(); }}>
                {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </Select>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function Runs() {
  const { data, reload, loading } = useApi<{ items: Row[] }>('/admin/workflow-runs');
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Recent workflow runs</CardTitle>
        <Button size="sm" variant="outline" onClick={reload}>Refresh</Button>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {loading && !data ? <LoadingBlock /> : !data?.items.length ? <EmptyState title="No runs yet" /> : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted"><tr><th className="py-2">Workflow</th><th>Trigger</th><th>Status</th><th>Started</th><th>Duration</th><th>Error</th></tr></thead>
            <tbody className="divide-y divide-line">
              {data.items.map((r) => (
                <tr key={r._id}>
                  <td className="py-2 font-medium">{r.workflow}</td>
                  <td>{r.trigger}</td>
                  <td><Badge variant={r.status === 'ok' ? 'success' : r.status === 'error' ? 'danger' : 'default'}>{r.status}</Badge></td>
                  <td>{formatDate(r.startedAt, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</td>
                  <td>{r.finishedAt ? `${((new Date(r.finishedAt).getTime() - new Date(r.startedAt).getTime()) / 1000).toFixed(1)}s` : '…'}</td>
                  <td className="max-w-xs truncate text-danger">{r.error}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}

function Usage() {
  const { data } = useApi<{ lessonMinutes: number; lessons: number; freeMinutes: number }>('/admin/usage');
  const setting = useApi<{ allowVoiceOnlyWithoutAvatar: boolean }>('/admin/settings/lessons');
  if (!data) return <LoadingBlock />;
  const pct = Math.min(100, (data.lessonMinutes / data.freeMinutes) * 100);
  return (
    <Card className="max-w-lg">
      <CardHeader><CardTitle>LiveKit agent minutes this month</CardTitle></CardHeader>
      <CardContent>
        <p className="text-3xl font-semibold text-navy">{data.lessonMinutes} <span className="text-base font-normal text-muted">/ {data.freeMinutes} free</span></p>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-black/5" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-amber" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-sm text-muted">{data.lessons} lessons</p>
        <label className="mt-5 flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1 size-4"
            checked={setting.data?.allowVoiceOnlyWithoutAvatar ?? false}
            onChange={async (e) => {
              await api('/admin/settings/lessons', { method: 'PATCH', body: { allowVoiceOnlyWithoutAvatar: e.target.checked } });
              void setting.reload();
            }}
          />
          <span>
            Allow voice-only lessons when a teacher has no ready avatar (not set up or withdrawn). Off by default: those lessons are disabled with a message.
          </span>
        </label>
      </CardContent>
    </Card>
  );
}
