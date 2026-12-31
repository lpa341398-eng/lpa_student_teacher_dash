import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { saveStudentAttendance, saveTeacherAttendance, sectionRoster, studentAttendance, teacherAttendance, summarise, type Mark } from '../../services/attendance';
import { listTeachers } from '../../services/staff';
import { listStudents } from '../../services/students';
import { useClasses, useSessions } from '../../hooks/useLookups';
import { useAction } from '../../hooks/useAction';
import { Badge, Button, Card, Empty, Filters, FilterInput, FilterSelect, PageHeader, Query, Tabs, useConfirm } from '../../components/ui';
import { DataTable, type Column } from '../../components/DataTable';
import { fmtDate, thisMonth, titleCase, today } from '../../utils/format';
import type { AttendanceStatus } from '../../types';

const STATUSES: AttendanceStatus[] = ['present', 'absent', 'half_day', 'leave'];
interface Person { id: string; name: string; code: string }
type Draft = Record<string, { status?: AttendanceStatus; remarks: string }>;

function Sheet({ people, saved, date, onSave }: { people: Person[]; saved: Mark[]; date: string; onSave: (entries: { id: string; status: AttendanceStatus; remarks: string }[]) => Promise<unknown> }) {
  const [draft, setDraft] = useState<Draft>({});
  const confirm = useConfirm();
  const signature = JSON.stringify(saved);
  useEffect(() => { setDraft(Object.fromEntries(saved.map((m) => [(m.student_id ?? m.teacher_id)!, { status: m.status, remarks: m.remarks ?? '' }]))); }, [signature, date]); // eslint-disable-line
  const save = useAction(onSave, 'Attendance saved');
  const entries = people.flatMap((p) => (draft[p.id]?.status ? [{ id: p.id, status: draft[p.id].status!, remarks: draft[p.id].remarks }] : []));
  if (!people.length) return <Empty title="No one to mark" />;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <span className="text-slate-500">Mark all:</span>
        {STATUSES.map((s) => <Button key={s} small variant="secondary" onClick={() => setDraft(Object.fromEntries(people.map((p) => [p.id, { status: s, remarks: draft[p.id]?.remarks ?? '' }])))}>{titleCase(s)}</Button>)}
        <span className="ml-auto text-xs text-slate-500">{entries.length} of {people.length} marked{saved.length ? ' · already saved, edits are audited' : ''}</span>
      </div>
      <ul className="divide-y">{people.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
        <span className="min-w-48 flex-1"><span className="font-medium">{p.name}</span> <span className="text-xs text-slate-500">{p.code}</span></span>
        <span role="radiogroup" aria-label={`Status for ${p.name}`} className="flex gap-1">{STATUSES.map((s) => <button key={s} role="radio" aria-checked={draft[p.id]?.status === s} onClick={() => setDraft({ ...draft, [p.id]: { remarks: draft[p.id]?.remarks ?? '', status: s } })}
          className={`rounded border px-2.5 py-1 text-xs font-medium ${draft[p.id]?.status === s ? { present: 'border-emerald-600 bg-emerald-600 text-white', absent: 'border-red-600 bg-red-600 text-white', half_day: 'border-amber-500 bg-amber-500 text-white', leave: 'border-sky-600 bg-sky-600 text-white' }[s] : 'border-slate-300 bg-white text-slate-600'}`}>{titleCase(s)}</button>)}</span>
        <input className="input w-44" placeholder="Remarks" aria-label={`Remarks for ${p.name}`} value={draft[p.id]?.remarks ?? ''} onChange={(e) => setDraft({ ...draft, [p.id]: { ...draft[p.id], remarks: e.target.value } })} />
      </li>)}</ul>
      <div className="flex justify-end border-t p-3"><Button disabled={!entries.length} loading={save.isPending} onClick={async () => { if (!saved.length || await confirm({ title: 'Update attendance', message: `Change the saved attendance for ${fmtDate(date)}? The edit is recorded in the audit log.` })) save.mutate(entries); }}>Save attendance</Button></div>
    </>
  );
}

export default function Attendance() {
  const [tab, setTab] = useState('Students');
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(thisMonth);
  const [cls, setCls] = useState(''); const [section, setSection] = useState('');
  const [who, setWho] = useState('students');
  const [period, setPeriod] = useState('monthly');
  const { classes } = useClasses(); const { sessions } = useSessions();
  const session = sessions.find((s) => date >= s.start_date && date <= s.end_date);
  const teachers = useQuery({ queryKey: ['teachers'], queryFn: listTeachers });
  const students = useQuery({ queryKey: ['students'], queryFn: listStudents });
  const roster = useQuery({ queryKey: ['roster', session?.id, section], queryFn: () => sectionRoster(session!.id, section), enabled: !!session && !!section });
  const sMarks = useQuery({ queryKey: ['student-attendance', date, section], queryFn: () => studentAttendance({ from: date, to: date, sectionId: section }), enabled: !!section });
  const tMarks = useQuery({ queryKey: ['teacher-attendance', date], queryFn: () => teacherAttendance({ from: date, to: date }) });
  const from = period === 'daily' ? date : `${month}-01`;
  const to = period === 'daily' ? date : new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).toISOString().slice(0, 10);
  const report = useQuery({ queryKey: ['attendance-report', who, from, to, cls, section], enabled: tab === 'Reports', queryFn: () => who === 'students' ? studentAttendance({ from, to, classId: cls || undefined, sectionId: section || undefined }) : teacherAttendance({ from, to }) });

  const names = new Map<string, Person>([
    ...(students.data ?? []).map((s) => [s.id, { id: s.id, name: s.full_name, code: s.admission_no }] as const),
    ...(teachers.data ?? []).map((t) => [t.id, { id: t.id, name: t.profiles.full_name, code: t.teacher_code }] as const),
  ]);
  const summary = [...(report.data ?? []).reduce((m, r) => { const id = (r.student_id ?? r.teacher_id)!; m.set(id, [...(m.get(id) ?? []), r]); return m; }, new Map<string, Mark[]>())]
    .map(([id, marks]) => ({ id, name: names.get(id)?.name ?? '—', code: names.get(id)?.code ?? '', ...summarise(marks), status: marks[0].status }));
  const cols: Column<(typeof summary)[number]>[] = [{ header: 'Name', value: (r) => r.name }, { header: 'ID', value: (r) => r.code },
    ...(period === 'daily' ? [{ header: 'Status', value: (r: (typeof summary)[number]) => r.status, cell: (r: (typeof summary)[number]) => <Badge value={r.status} /> }]
      : [{ header: 'Present', right: true, value: (r: (typeof summary)[number]) => r.present }, { header: 'Absent', right: true, value: (r: (typeof summary)[number]) => r.absent },
        { header: 'Half day', right: true, value: (r: (typeof summary)[number]) => r.half_day }, { header: 'Leave', right: true, value: (r: (typeof summary)[number]) => r.leave }, { header: 'Attendance %', right: true, value: (r: (typeof summary)[number]) => r.percent }])];
  const classFilters = <>
    <FilterSelect label="Class" value={cls} onChange={(v) => { setCls(v); setSection(''); }} all="Select class" options={classes.filter((c) => c.status === 'active').map((c) => ({ value: c.id, label: c.name }))} />
    <FilterSelect label="Section" value={section} onChange={setSection} all="Select section" options={classes.find((c) => c.id === cls)?.sections.map((s) => ({ value: s.id, label: s.name })) ?? []} />
  </>;

  return (
    <>
      <PageHeader title="Attendance" />
      <Tabs tabs={['Students', 'Teachers', 'Reports']} value={tab} onChange={setTab} />
      {tab === 'Students' && <>
        <Filters>{classFilters}<FilterInput label="Date" type="date" value={date} onChange={(v) => v && v <= today() && setDate(v)} /></Filters>
        <Card>{!session ? <Empty title="No academic session covers this date" /> : !section ? <Empty title="Select a class and section" /> :
          <Query q={roster}>{(list) => <Query q={sMarks}>{(saved) => <Sheet key={section + date} date={date} saved={saved} people={list.map((r) => ({ id: r.student_id, name: r.students.full_name, code: r.roll_no ? `Roll ${r.roll_no}` : r.students.admission_no }))}
            onSave={(e) => saveStudentAttendance(section, date, e.map((x) => ({ student_id: x.id, status: x.status, remarks: x.remarks })))} />}</Query>}</Query>}</Card>
      </>}
      {tab === 'Teachers' && <>
        <Filters><FilterInput label="Date" type="date" value={date} onChange={(v) => v && v <= today() && setDate(v)} /></Filters>
        <Card><Query q={teachers}>{(list) => <Query q={tMarks}>{(saved) => <Sheet key={date} date={date} saved={saved} people={list.filter((t) => t.profiles.is_active || saved.some((m) => m.teacher_id === t.id)).map((t) => ({ id: t.id, name: t.profiles.full_name, code: t.teacher_code }))}
          onSave={(e) => saveTeacherAttendance(date, e.map((x) => ({ teacher_id: x.id, status: x.status, remarks: x.remarks })))} />}</Query>}</Query></Card>
      </>}
      {tab === 'Reports' && <>
        <Filters>
          <FilterSelect label="Who" value={who} onChange={setWho} options={[{ value: 'students', label: 'Students' }, { value: 'teachers', label: 'Teachers' }]} />
          <FilterSelect label="Report" value={period} onChange={setPeriod} options={[{ value: 'daily', label: 'Daily' }, { value: 'monthly', label: 'Monthly summary' }]} />
          {period === 'daily' ? <FilterInput label="Date" type="date" value={date} onChange={(v) => v && setDate(v)} /> : <FilterInput label="Month" type="month" value={month} onChange={(v) => v && setMonth(v)} />}
          {who === 'students' && classFilters}
        </Filters>
        <Card><Query q={report}>{() => <DataTable rows={summary} rowKey={(r) => r.id} columns={cols} exportName={`${who}-attendance-${period === 'daily' ? date : month}`} empty="No attendance recorded" />}</Query></Card>
      </>}
    </>
  );
}
