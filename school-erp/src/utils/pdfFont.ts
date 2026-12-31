import type jsPDF from 'jspdf';

const cache: Record<string, string> = {};
async function base64(url: string) {
  if (!cache[url]) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Could not load the PDF font');
    const bytes = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    cache[url] = btoa(bin);
  }
  return cache[url];
}
/** Registers a font with the rupee glyph; returns the family name. */
export async function withFont(doc: jsPDF) {
  for (const [file, style] of [['DejaVuSans.ttf', 'normal'], ['DejaVuSans-Bold.ttf', 'bold']] as const) {
    doc.addFileToVFS(file, await base64(`${import.meta.env.BASE_URL}fonts/${file}`));
    doc.addFont(file, 'DejaVu', style);
  }
  return 'DejaVu';
}
