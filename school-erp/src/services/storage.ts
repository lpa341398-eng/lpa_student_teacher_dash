import { supabase } from '../lib/supabase';
import { friendly, must } from './db';

export async function photoUrl(path: string | null) {
  if (!path) return null;
  const { data } = await supabase.storage.from('photos').createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}
export async function uploadPhoto(kind: 'students' | 'teachers', id: string, file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) throw new Error('Use a JPG, PNG or WebP image up to 2 MB');
  const path = `${kind}/${id}/${Date.now()}.${file.type.split('/')[1]}`;
  const { error } = await supabase.storage.from('photos').upload(path, file);
  if (error) throw friendly(error);
  await must(supabase.from(kind).update({ photo_path: path }).eq('id', id).select('id').single());
}
export async function uploadLogo(file: File) {
  if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 1024 * 1024) throw new Error('Use a JPG or PNG logo up to 1 MB');
  const path = `logo-${Date.now()}.${file.type === 'image/png' ? 'png' : 'jpg'}`;
  const { error } = await supabase.storage.from('branding').upload(path, file);
  if (error) throw friendly(error);
  await must(supabase.from('school_settings').update({ logo_path: path }).eq('id', 1).select('id').single());
}
export const logoUrl = (path: string | null) => (path ? supabase.storage.from('branding').getPublicUrl(path).data.publicUrl : null);
export async function logoDataUrl(path: string | null) {
  const url = logoUrl(path);
  if (!url) return null;
  try {
    const blob = await (await fetch(url)).blob();
    return await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(blob); });
  } catch { return null; }
}
