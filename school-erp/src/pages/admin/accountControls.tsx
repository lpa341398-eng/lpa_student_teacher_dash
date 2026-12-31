import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { accountAction } from '../../services/staff';
import { useAction } from '../../hooks/useAction';
import { Button, useConfirm } from '../../components/ui';
import { FormModal } from '../../components/FormModal';
import type { Profile } from '../../types';

export function ActivateButton({ profile }: { profile: Profile }) {
  const confirm = useConfirm();
  const run = useAction(() => accountAction(profile.id, profile.is_active ? 'deactivate' : 'activate'), profile.is_active ? 'Account deactivated' : 'Account activated');
  return <Button small variant="secondary" loading={run.isPending} onClick={async () => {
    if (await confirm({ title: profile.is_active ? 'Deactivate account' : 'Activate account', danger: profile.is_active,
      message: profile.is_active ? `${profile.full_name} will lose access immediately. All history is kept.` : `Restore access for ${profile.full_name}?` })) run.mutate();
  }}>{profile.is_active ? 'Deactivate' : 'Activate'}</Button>;
}
export function ResetPasswordButton({ profile }: { profile: Profile }) {
  const [open, setOpen] = useState(false);
  const run = useAction((password: string) => accountAction(profile.id, 'reset_password', { password }), 'Password reset');
  return <>
    <Button small variant="ghost" icon={KeyRound} aria-label={`Reset password for ${profile.full_name}`} title="Reset password" onClick={() => setOpen(true)} />
    {open && <FormModal title={`Reset password: ${profile.full_name}`} onClose={() => setOpen(false)} fields={[{ name: 'password', label: 'New temporary password', type: 'password', required: true }]} onSubmit={(v) => run.mutateAsync(v.password)} />}
  </>;
}
