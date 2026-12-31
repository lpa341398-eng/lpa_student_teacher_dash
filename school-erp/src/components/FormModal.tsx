import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, Modal } from './ui';

export interface Field {
  name: string; label: string;
  type?: 'text' | 'email' | 'password' | 'number' | 'date' | 'month' | 'select' | 'textarea' | 'checkbox' | 'multi';
  options?: { value: string; label: string }[] | ((values: Record<string, any>) => { value: string; label: string }[]);
  required?: boolean; full?: boolean; min?: number; max?: number; hint?: string;
}
const phone = /^$|^[0-9+\-\s]{7,15}$/;
function schemaFor(fields: Field[]) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of fields) {
    if (f.type === 'checkbox') shape[f.name] = z.boolean();
    else if (f.type === 'multi') shape[f.name] = z.array(z.string());
    else {
      let s: z.ZodTypeAny = z.string().trim();
      if (f.required) s = (s as z.ZodString).min(1, `${f.label} is required`);
      if (f.type === 'email') s = s.refine((v) => !v || z.string().email().safeParse(v).success, 'Enter a valid email');
      if (f.type === 'password') s = s.refine((v) => !v || v.length >= 8, 'At least 8 characters');
      if (f.type === 'number') s = s.refine((v) => !v || (Number.isFinite(Number(v)) && Number(v) >= (f.min ?? 0) && Number(v) <= (f.max ?? 1e9)), `Enter a number from ${f.min ?? 0}${f.max !== undefined ? ` to ${f.max}` : ''}`);
      if (/mobile|phone|contact/.test(f.name)) s = s.refine((v) => phone.test(v), 'Enter a valid phone number');
      shape[f.name] = s;
    }
  }
  return z.object(shape);
}
export function FormModal({ title, fields, initial = {}, submit = 'Save', onSubmit, onClose, note }:
  { title: string; fields: Field[]; initial?: Record<string, unknown>; submit?: string; onSubmit: (v: Record<string, any>) => Promise<unknown>; onClose: () => void; note?: string }) {
  const defaults = Object.fromEntries(fields.map((f) => {
    const v = initial[f.name];
    return [f.name, f.type === 'checkbox' ? Boolean(v) : f.type === 'multi' ? (v ?? []) : v == null ? '' : String(v)];
  }));
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schemaFor(fields)), defaultValues: defaults });
  const values = watch();
  return (
    <Modal title={title} onClose={onClose} wide={fields.length > 6}>
      {note && <p className="mb-4 text-slate-600">{note}</p>}
      <form noValidate onSubmit={handleSubmit(async (v) => { try { await onSubmit(v); onClose(); } catch { /* the action already showed the error */ } })}>
        <div className={`grid gap-4 ${fields.length > 6 ? 'sm:grid-cols-2' : ''}`}>
          {fields.map((f) => {
            const opts = typeof f.options === 'function' ? f.options(values) : f.options ?? [];
            const id = `f-${f.name}`;
            return (
              <div key={f.name} className={f.full || f.type === 'textarea' || f.type === 'multi' ? 'sm:col-span-full' : ''}>
                {f.type === 'checkbox' ? (
                  <label className="flex items-center gap-2"><input type="checkbox" {...register(f.name)} />{f.label}</label>
                ) : (<>
                  <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-600">{f.label}{f.required && <span className="text-red-600"> *</span>}</label>
                  {f.type === 'select' ? <select id={id} className="input" {...register(f.name)}><option value="">Select…</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                    : f.type === 'textarea' ? <textarea id={id} rows={3} className="input" {...register(f.name)} />
                    : f.type === 'multi' ? <div className="flex flex-wrap gap-3 rounded-md border border-slate-300 p-3">{opts.length ? opts.map((o) => <label key={o.value} className="flex items-center gap-1.5"><input type="checkbox" value={o.value} {...register(f.name)} />{o.label}</label>) : <span className="text-slate-500">No options yet</span>}</div>
                    : <input id={id} type={f.type ?? 'text'} step={f.type === 'number' ? 'any' : undefined} autoComplete={f.type === 'password' ? 'new-password' : 'off'} className="input" {...register(f.name)} />}
                </>)}
                {f.hint && <p className="mt-1 text-xs text-slate-500">{f.hint}</p>}
                {errors[f.name] && <p className="mt-1 text-xs text-red-600" role="alert">{errors[f.name]?.message as string}</p>}
              </div>
            );
          })}
        </div>
        <div className="mt-6 flex justify-end gap-2"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" loading={isSubmitting}>{submit}</Button></div>
      </form>
    </Modal>
  );
}
