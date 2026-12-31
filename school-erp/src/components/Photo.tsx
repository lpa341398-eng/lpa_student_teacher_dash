import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Camera } from 'lucide-react';
import { photoUrl, uploadPhoto } from '../services/storage';
import { useAction } from '../hooks/useAction';

export function Photo({ path, name, upload }: { path: string | null; name: string; upload?: { kind: 'students' | 'teachers'; id: string } }) {
  const url = useQuery({ queryKey: ['photo', path], queryFn: () => photoUrl(path), enabled: !!path }).data;
  const input = useRef<HTMLInputElement>(null);
  const save = useAction((f: File) => uploadPhoto(upload!.kind, upload!.id, f), 'Photo updated');
  return (
    <div className="relative h-20 w-20 shrink-0">
      {url ? <img src={url} alt={name} className="h-20 w-20 rounded-md object-cover" /> : <div className="flex h-20 w-20 items-center justify-center rounded-md bg-brand-100 text-2xl font-semibold text-brand-700">{name.slice(0, 1).toUpperCase()}</div>}
      {upload && <>
        <button aria-label="Upload photograph" onClick={() => input.current?.click()} disabled={save.isPending} className="absolute -bottom-1 -right-1 rounded-full border bg-white p-1.5 shadow hover:bg-slate-50"><Camera size={13} /></button>
        <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) save.mutate(f); e.target.value = ''; }} />
      </>}
    </div>
  );
}
export const Details = ({ items }: { items: [string, React.ReactNode][] }) => (
  <dl className="grid gap-x-8 gap-y-4 p-5 sm:grid-cols-2 lg:grid-cols-3">{items.map(([k, v]) => <div key={k}><dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{k}</dt><dd className="mt-1 break-words text-slate-900">{v || '—'}</dd></div>)}</dl>
);
