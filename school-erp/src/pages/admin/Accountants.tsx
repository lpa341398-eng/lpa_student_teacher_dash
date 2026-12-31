import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, Pencil, Plus } from 'lucide-react';
import { accountAction, createUser, listAccountants, updateAccountant, updateProfile, userActivity, type Accountant } from '../../services/staff';
import { useAction } from '../../hooks/useAction';
import { Badge, Button, Card, Modal, PageHeader, Query } from '../../components/ui';
import { DataTable } from '../../components/DataTable';
import { FormModal, type Field } from '../../components/FormModal';
import { ActivateButton, ResetPasswordButton } from './accountControls';
import { fmtDateTime, titleCase, today } from '../../utils/format';
import type { Permission } from '../../types';

const PERMS: [Permission, string][] = [['collect_fees', 'Collect fees'], ['apply_discount', 'Apply discounts'], ['add_charges', 'Add extra charges'], ['refund', 'Issue refunds'], ['process_salary', 'Process salaries'], ['view_reports', 'Financial reports']];
const permField: Field = { name: 'perms', label: 'Permissions', type: 'multi', options: PERMS.map(([value, label]) => ({ value, label })) };
const toPermissions = (list: string[]) => Object.fromEntries(PERMS.map(([k]) => [k, list.includes(k)]));
const base: Field[] = [{ name: 'full_name', label: 'Full name', required: true }, { name: 'email', label: 'Email', type: 'email', required: true }, { name: 'phone', label: 'Phone number' }, { name: 'joining_date', label: 'Date of joining', type: 'date', required: true }, { name: 'address', label: 'Address', type: 'textarea' }];

export default function Accountants() {
  const q = useQuery({ queryKey: ['accountants'], queryFn: listAccountants });
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Accountant | null>(null);
  const [viewing, setViewing] = useState<Accountant | null>(null);
  const activity = useQuery({ queryKey: ['activity', viewing?.profile_id], queryFn: () => userActivity(viewing!.profile_id), enabled: !!viewing });
  const create = useAction(createUser, 'Accountant account created');
  const save = useAction(async (v: Record<string, any>) => {
    const a = editing!;
    await updateProfile(a.profile_id, { full_name: v.full_name, phone: v.phone, permissions: toPermissions(v.perms) });
    await updateAccountant(a.id, { address: v.address, joining_date: v.joining_date });
    if (v.email.toLowerCase() !== a.profiles.email) await accountAction(a.profile_id, 'change_email', { email: v.email });
  }, 'Accountant updated');
  return (
    <>
      <PageHeader title="Accountants" actions={<Button icon={Plus} onClick={() => setAdding(true)}>Add accountant</Button>} />
      <Card><Query q={q}>{(rows) => <DataTable rows={rows} rowKey={(a) => a.id} exportName="accountants" columns={[
        { header: 'ID', value: (a) => a.accountant_code }, { header: 'Name', value: (a) => a.profiles.full_name }, { header: 'Email', value: (a) => a.profiles.email }, { header: 'Phone', value: (a) => a.profiles.phone },
        { header: 'Permissions', value: (a) => PERMS.filter(([k]) => a.profiles.permissions[k]).map(([, l]) => l).join(', ') },
        { header: 'Status', value: (a) => (a.profiles.is_active ? 'active' : 'inactive'), cell: (a) => <Badge value={a.profiles.is_active ? 'active' : 'inactive'} /> },
      ]} actions={(a) => <>
        <Button small variant="ghost" icon={History} aria-label="View activity" title="Activity" onClick={() => setViewing(a)} />
        <Button small variant="ghost" icon={Pencil} aria-label="Edit" onClick={() => setEditing(a)} />
        <ResetPasswordButton profile={a.profiles} /><ActivateButton profile={a.profiles} /></>} />}</Query></Card>
      {adding && <FormModal title="Add accountant" submit="Create account" onClose={() => setAdding(false)}
        initial={{ joining_date: today(), perms: ['collect_fees', 'apply_discount', 'add_charges', 'process_salary', 'view_reports'] }}
        fields={[...base, { name: 'password', label: 'Temporary password', type: 'password', required: true }, permField]}
        onSubmit={(v) => create.mutateAsync({ ...v, role: 'accountant', permissions: toPermissions(v.perms) })} />}
      {editing && <FormModal title="Edit accountant" onClose={() => setEditing(null)} fields={[...base, permField]} onSubmit={(v) => save.mutateAsync(v)}
        initial={{ ...editing, full_name: editing.profiles.full_name, email: editing.profiles.email, phone: editing.profiles.phone, perms: PERMS.map(([k]) => k).filter((k) => editing.profiles.permissions[k]) }} />}
      {viewing && <Modal wide title={`Activity: ${viewing.profiles.full_name}`} onClose={() => setViewing(null)}>
        <Query q={activity}>{(rows) => <DataTable rows={rows} rowKey={(r) => r.id} pageSize={10} columns={[
          { header: 'When', value: (r) => r.created_at, cell: (r) => fmtDateTime(r.created_at) }, { header: 'Action', value: (r) => titleCase(r.action) }, { header: 'Record', value: (r) => titleCase(r.entity_type) }]} />}</Query>
      </Modal>}
    </>
  );
}
