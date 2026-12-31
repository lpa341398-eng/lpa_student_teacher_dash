import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { withFont } from './pdfFont';

export interface ExportColumn<T> { header: string; value: (row: T) => string | number | null | undefined }

const csvCell = (v: unknown) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = `'${s}`; // stop spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
};
export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function exportCsv<T>(name: string, cols: ExportColumn<T>[], rows: T[]) {
  const lines = [cols.map((c) => csvCell(c.header)).join(','), ...rows.map((r) => cols.map((c) => csvCell(c.value(r))).join(','))];
  download(new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
}
export async function exportPdf<T>(name: string, title: string, cols: ExportColumn<T>[], rows: T[], subtitle = '') {
  const doc = new jsPDF({ orientation: cols.length > 5 ? 'landscape' : 'portrait' });
  const font = await withFont(doc);
  doc.setFont(font, 'bold').setFontSize(13).text(title, 14, 15);
  doc.setFont(font, 'normal').setFontSize(9).text(subtitle || `Generated ${new Date().toLocaleString('en-IN')}`, 14, 21);
  autoTable(doc, { startY: 26, head: [cols.map((c) => c.header)], body: rows.map((r) => cols.map((c) => String(c.value(r) ?? ''))),
    styles: { font, fontSize: 8 }, headStyles: { font, fontStyle: 'bold', fillColor: [16, 27, 48] } });
  doc.save(`${name}.pdf`);
}
