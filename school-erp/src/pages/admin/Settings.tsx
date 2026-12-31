import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getSettings, saveSettings } from '../../services/portal';
import { logoUrl, uploadLogo } from '../../services/storage';
import { useAction } from '../../hooks/useAction';
import { Button, Card, PageHeader, Query } from '../../components/ui';
import { FormModal } from '../../components/FormModal';
import { Details } from '../../components/Photo';

const yes = (b: boolean) => (b ? 'Yes' : 'No');
export default function SettingsPage() {
  const q = useQuery({ queryKey: ['settings'], queryFn: getSettings });
  const [edit, setEdit] = useState<'school' | 'rules' | null>(null);
  const save = useAction(saveSettings, 'Settings saved');
  const logo = useAction(uploadLogo, 'Logo updated');
  return (
    <>
      <PageHeader title="Settings" />
      <Query q={q}>{(s) => <div className="space-y-4">
        <Card title="School details (printed on receipts)" actions={<Button small onClick={() => setEdit('school')}>Edit</Button>}>
          <Details items={[['School name', s.school_name], ['Phone', s.phone], ['Email', s.email], ['Address', s.address]]} />
          <div className="flex items-center gap-4 border-t p-4">
            {s.logo_path ? <img src={logoUrl(s.logo_path)!} alt="School logo" className="h-16 w-16 object-contain" /> : <span className="text-slate-500">No logo uploaded</span>}
            <label className="text-xs font-medium text-slate-600">Upload logo (PNG or JPG)<input type="file" accept="image/png,image/jpeg" className="mt-1 block" onChange={(e) => { const f = e.target.files?.[0]; if (f) logo.mutate(f); }} /></label>
          </div>
        </Card>
        <Card title="Fee rules and teacher permissions" actions={<Button small onClick={() => setEdit('rules')}>Edit</Button>}>
          <Details items={[['Partial payments', yes(s.allow_partial_payment)], ['Max accountant discount', `${s.max_discount_percent}%`], ['Teachers see own salary', yes(s.teacher_can_view_salary)], ['Teachers see student contacts', yes(s.teacher_can_view_contacts)], ['Teachers may edit', s.teacher_editable_fields.join(', ').replace(/_/g, ' ')]]} />
        </Card>
        {edit === 'school' && <FormModal title="School details" onClose={() => setEdit(null)} initial={s as unknown as Record<string, unknown>} onSubmit={(v) => save.mutateAsync(v)}
          fields={[{ name: 'school_name', label: 'School name', required: true }, { name: 'phone', label: 'Contact number' }, { name: 'email', label: 'Email', type: 'email' }, { name: 'address', label: 'Address', type: 'textarea' }]} />}
        {edit === 'rules' && <FormModal title="Rules and permissions" onClose={() => setEdit(null)} initial={s as unknown as Record<string, unknown>}
          onSubmit={(v) => save.mutateAsync({ ...v, max_discount_percent: Number(v.max_discount_percent) })}
          fields={[{ name: 'max_discount_percent', label: 'Max discount an accountant may give (%)', type: 'number', max: 100, required: true },
            { name: 'allow_partial_payment', label: 'Allow partial payments', type: 'checkbox' }, { name: 'teacher_can_view_salary', label: 'Teachers can view their own salary', type: 'checkbox' },
            { name: 'teacher_can_view_contacts', label: 'Teachers can view student contact details', type: 'checkbox' },
            { name: 'teacher_editable_fields', label: 'Student fields teachers may edit', type: 'multi', options: ['mobile', 'guardian_contact', 'email', 'address'].map((v) => ({ value: v, label: v.replace('_', ' ') })) }]} />}
      </div>}</Query>
    </>
  );
}
