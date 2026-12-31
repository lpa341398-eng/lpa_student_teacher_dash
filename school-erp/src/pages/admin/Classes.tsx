import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { completeClass, deleteRow, saveRow } from '../../services/academics';
import { listAssignments, listTeachers } from '../../services/staff';
import { currentEnrollment, listStudents } from '../../services/students';
import { useClasses, useSessions, useSubjects } from '../../hooks/useLookups';
import { useAction } from '../../hooks/useAction';
import { Badge, Button, Card, Empty, Modal, PageHeader, Query, Tabs, useConfirm } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { FormModal } from '../../components/FormModal';
import type { SchoolClass, Section } from '../../types';

type Dialog = { kind: 'class'; row?: SchoolClass } | { kind: 'section'; cls: SchoolClass; row?: Section } | { kind: 'students' | 'assign'; cls: SchoolClass } | { kind: 'subject' } | null;

export default function Classes() {
  const q = useClasses();
  const { current } = useSessions();
  const students = useQuery({ queryKey: ['students'], queryFn: listStudents }).data ?? [];
  const teachers = useQuery({ queryKey: ['teachers'], queryFn: listTeachers }).data ?? [];
  const assignments = useQuery({ queryKey: ['assignments', current?.id], queryFn: () => listAssignments({ session_id: current!.id }), enabled: !!current }).data ?? [];
  const subjects = useSubjects();
  const [tab, setTab] = useState('Active');
  const [dialog, setDialog] = useState<Dialog>(null);
  const confirm = useConfirm();
  const save = useAction((v: { table: 'classes' | 'sections' | 'subjects' | 'teacher_class_assignments'; data: Record<string, unknown>; id?: string }) => saveRow(v.table, v.data, v.id), 'Saved');
  const remove = useAction((v: { table: 'classes' | 'sections' | 'subjects' | 'teacher_class_assignments'; id: string }) => deleteRow(v.table, v.id), 'Deleted');
  const complete = useAction((id: string) => completeClass(id, current!.id), 'Class completed and students marked passed out');
  const enrolled = students.flatMap((s) => { const e = current && currentEnrollment(s, current.id); return e && e.status === 'active' && e.is_official && !s.archived_at ? [{ s, e }] : []; });
  const askDelete = async (table: 'classes' | 'sections' | 'subjects', id: string, name: string) => {
    if (await confirm({ title: `Delete ${name}`, message: 'Only unused records can be deleted. Anything with student, fee or attendance history is kept.', danger: true, confirm: 'Delete' })) remove.mutate({ table, id });
  };

  return (
    <>
      <PageHeader title="Classes & Sections" subtitle={current ? `Strength shown for session ${current.name}` : 'No current session'} actions={<>
        <Button variant="secondary" onClick={() => setDialog({ kind: 'subject' })}>Manage subjects</Button>
        <Button icon={Plus} onClick={() => setDialog({ kind: 'class' })}>Add class</Button></>} />
      <Tabs tabs={['Active', 'Completed', 'Archived']} value={tab} onChange={setTab} />
      <Query q={q}>{(classes) => {
        const list = classes.filter((c) => c.status === tab.toLowerCase());
        if (!list.length) return <Card><Empty title={`No ${tab.toLowerCase()} classes`} /></Card>;
        return <div className="grid gap-4 lg:grid-cols-2">{list.map((c) => (
          <Card key={c.id} title={`${c.name} · ${enrolled.filter((x) => x.e.class_id === c.id).length}${c.capacity ? ` / ${c.capacity}` : ''} students`} actions={<>
            <Button small variant="ghost" icon={Pencil} aria-label="Edit class" onClick={() => setDialog({ kind: 'class', row: c })} />
            <Button small variant="ghost" icon={Trash2} aria-label="Delete class" onClick={() => askDelete('classes', c.id, c.name)} /></>}>
            <ul className="divide-y">{c.sections.map((s) => (
              <li key={s.id} className="flex items-center justify-between px-4 py-2">
                <span className="font-medium">Section {s.name}</span>
                <span className="text-slate-500">{enrolled.filter((x) => x.e.section_id === s.id).length}{s.capacity ? ` / ${s.capacity}` : ''} students</span>
                <span><Button small variant="ghost" icon={Pencil} aria-label="Edit section" onClick={() => setDialog({ kind: 'section', cls: c, row: s })} /><Button small variant="ghost" icon={Trash2} aria-label="Delete section" onClick={() => askDelete('sections', s.id, `section ${s.name}`)} /></span>
              </li>))}{!c.sections.length && <li className="px-4 py-3 text-slate-500">No sections yet</li>}</ul>
            <div className="border-t px-4 py-2 text-xs text-slate-600">
              <span className="font-medium">Teachers: </span>
              {assignments.filter((a) => a.class_id === c.id).map((a) => <span key={a.id} className="mr-2 inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5">{a.teachers.profiles.full_name}{a.sections ? ` (${a.sections.name})` : ''}{a.subjects ? ` · ${a.subjects.name}` : ''}<button aria-label="Remove assignment" onClick={async () => { if (await confirm({ title: 'Remove teacher', message: `Remove ${a.teachers.profiles.full_name} from ${c.name}?`, danger: true })) remove.mutate({ table: 'teacher_class_assignments', id: a.id }); }}>×</button></span>)}
              {!assignments.some((a) => a.class_id === c.id) && 'none assigned'}
            </div>
            <div className="flex flex-wrap gap-2 border-t p-3">
              <Button small variant="secondary" onClick={() => setDialog({ kind: 'section', cls: c })}>Add section</Button>
              <Button small variant="secondary" disabled={!current} onClick={() => setDialog({ kind: 'assign', cls: c })}>Assign teacher</Button>
              <Button small variant="secondary" onClick={() => setDialog({ kind: 'students', cls: c })}>View students</Button>
              {c.status === 'active' ? <>
                <Button small variant="secondary" disabled={!current} onClick={async () => { if (await confirm({ title: `Complete ${c.name}`, message: `All students enrolled in ${current!.name} will be marked Passed Out. Use Academic Sessions to promote them instead if they are moving up.`, danger: true, confirm: 'Complete class' })) complete.mutate(c.id); }}>Mark completed</Button>
                <Button small variant="ghost" onClick={() => save.mutate({ table: 'classes', id: c.id, data: { status: 'archived' } })}>Archive</Button>
              </> : <Button small variant="secondary" onClick={() => save.mutate({ table: 'classes', id: c.id, data: { status: 'active' } })}>Reactivate</Button>}
            </div>
          </Card>))}</div>;
      }}</Query>

      {dialog?.kind === 'class' && <FormModal title={dialog.row ? 'Edit class' : 'Add class'} onClose={() => setDialog(null)} initial={(dialog.row ?? { sort_order: q.classes.length + 1 }) as unknown as Record<string, unknown>}
        fields={[{ name: 'name', label: 'Class name', required: true }, { name: 'sort_order', label: 'Display order', type: 'number', required: true }, { name: 'capacity', label: 'Capacity', type: 'number', min: 1 }]}
        onSubmit={(v) => save.mutateAsync({ table: 'classes', id: dialog.row?.id, data: { name: v.name, sort_order: Number(v.sort_order), capacity: v.capacity ? Number(v.capacity) : null } })} />}
      {dialog?.kind === 'section' && <FormModal title={`${dialog.row ? 'Edit' : 'Add'} section: ${dialog.cls.name}`} onClose={() => setDialog(null)} initial={(dialog.row ?? {}) as unknown as Record<string, unknown>}
        fields={[{ name: 'name', label: 'Section name', required: true }, { name: 'capacity', label: 'Capacity', type: 'number', min: 1 }]}
        onSubmit={(v) => save.mutateAsync({ table: 'sections', id: dialog.row?.id, data: { class_id: dialog.cls.id, name: v.name, capacity: v.capacity ? Number(v.capacity) : null } })} />}
      {dialog?.kind === 'assign' && <FormModal title={`Assign teacher: ${dialog.cls.name}`} onClose={() => setDialog(null)} fields={[
        { name: 'teacher_id', label: 'Teacher', type: 'select', required: true, options: teachers.filter((t) => t.profiles.is_active).map((t) => ({ value: t.id, label: t.profiles.full_name })) },
        { name: 'section_id', label: 'Section (blank = all)', type: 'select', options: dialog.cls.sections.map((s) => ({ value: s.id, label: s.name })) },
        { name: 'subject_id', label: 'Subject', type: 'select', options: subjects.map((s) => ({ value: s.id, label: s.name })) },
        { name: 'is_class_teacher', label: 'Class teacher', type: 'checkbox' }]}
        onSubmit={(v) => save.mutateAsync({ table: 'teacher_class_assignments', data: { teacher_id: v.teacher_id, session_id: current!.id, class_id: dialog.cls.id, section_id: v.section_id || null, subject_id: v.subject_id || null, is_class_teacher: v.is_class_teacher } })} />}
      {dialog?.kind === 'students' && <Modal wide title={`Students in ${dialog.cls.name}`} onClose={() => setDialog(null)}>
        <DataTable rows={enrolled.filter((x) => x.e.class_id === dialog.cls.id)} rowKey={(x) => x.s.id} exportName={`students-${dialog.cls.name}`} pageSize={10} columns={[
          { header: 'Name', value: (x) => x.s.full_name, cell: (x) => <Link className="link" to={`/admin/students/${x.s.id}`}>{x.s.full_name}</Link> },
          { header: 'Section', value: (x) => x.e.sections?.name }, { header: 'Roll', value: (x) => x.e.roll_no }, { header: 'Status', value: (x) => x.s.status, cell: (x) => <Badge value={x.s.status} /> }]} /></Modal>}
      {dialog?.kind === 'subject' && <Modal title="Subjects" onClose={() => setDialog(null)}>
        <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; const name = new FormData(f).get('name') as string; if (name.trim()) save.mutate({ table: 'subjects', data: { name: name.trim() } }, { onSuccess: () => f.reset() }); }}>
          <input name="name" className="input" placeholder="New subject name" aria-label="New subject name" required /><Button type="submit" loading={save.isPending}>Add</Button>
        </form>
        <ul className="divide-y">{subjects.map((s) => <li key={s.id} className="flex justify-between py-2">{s.name}<Button small variant="ghost" icon={Trash2} aria-label={`Delete ${s.name}`} onClick={() => remove.mutate({ table: 'subjects', id: s.id })} /></li>)}</ul>
      </Modal>}
    </>
  );
}
