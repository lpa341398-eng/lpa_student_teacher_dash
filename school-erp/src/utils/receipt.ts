import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { withFont } from './pdfFont';
import { amountInWords, fmtDate, fmtMonth, inr } from './format';
import type { FeeTxn, Settings } from '../types';

export async function buildReceipt(t: FeeTxn, school: Settings, logo: string | null) {
  const doc = new jsPDF({ format: 'a4' });
  const font = await withFont(doc);
  const W = 210, L = 15, R = 195;
  const text = (s: string, x: number, y: number, size = 9, bold = false, align: 'left' | 'center' | 'right' = 'left') =>
    doc.setFont(font, bold ? 'bold' : 'normal').setFontSize(size).text(s, x, y, { align });

  if (logo) doc.addImage(logo, logo.startsWith('data:image/png') ? 'PNG' : 'JPEG', L, 10, 20, 20);
  text(school.school_name, W / 2, 16, 15, true, 'center');
  text(doc.splitTextToSize(school.address, 130).slice(0, 2).join('\n'), W / 2, 22, 9, false, 'center');
  text([school.phone && `Phone: ${school.phone}`, school.email].filter(Boolean).join('   '), W / 2, 31, 9, false, 'center');
  doc.setDrawColor(16, 27, 48).setLineWidth(0.6).line(L, 35, R, 35);
  text(t.type === 'payment' ? 'FEE RECEIPT' : t.type === 'refund' ? 'REFUND VOUCHER' : 'REVERSAL VOUCHER', W / 2, 42, 11, true, 'center');
  if (t.status !== 'completed') text(`Status: ${t.status.replace('_', ' ').toUpperCase()}`, R, 42, 9, true, 'right');

  const left = [['Receipt No.', t.receipt_no], ['Student', t.student_name], ['Admission No.', t.admission_no], ['Class / Section', `${t.class_name} - ${t.section_name}`]];
  const right = [['Payment Date', fmtDate(t.paid_on)], ['Transaction ID', t.txn_no], ['Session', t.session_name], ['Method', t.method_name + (t.reference_no ? ` (${t.reference_no})` : '')]];
  [left, right].forEach((col, c) => col.forEach(([k, v], i) => {
    const x = c ? 112 : L, y = 50 + i * 6;
    text(k, x, y, 9, true); text(doc.splitTextToSize(v, 55)[0], x + 30, y);
  }));

  const rows = t.fee_payment_allocations ?? [];
  const months = [...new Set(rows.map((a) => a.period_month))].sort().map(fmtMonth).join(', ');
  text('Months:', L, 77, 9, true);
  const monthLines = doc.splitTextToSize(months, 155);
  text(monthLines.join('\n'), L + 18, 77);

  autoTable(doc, {
    startY: 77 + monthLines.length * 4.5, margin: { left: L, right: L },
    head: [['#', 'Month', 'Particulars', 'Discount', 'Amount']],
    body: [...rows].sort((a, b) => a.period_month.localeCompare(b.period_month)).map((a, i) =>
      [i + 1, fmtMonth(a.period_month), a.description, inr(a.discount), inr(a.amount)]),
    foot: [['', '', 'Total', inr(t.discount_amount), inr(t.total_amount)]],
    styles: { font, fontSize: 8.5 }, headStyles: { fillColor: [16, 27, 48], font, fontStyle: 'bold' },
    footStyles: { fillColor: [238, 242, 255], textColor: 20, font, fontStyle: 'bold' },
    didParseCell: (d) => { if (d.column.index >= 3) d.cell.styles.halign = 'right'; },
    columnStyles: { 0: { cellWidth: 10 } },
  });
  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  if (y > 250) { doc.addPage(); y = 20; }
  text(`Amount in words: ${t.total_amount < 0 ? 'Minus ' : ''}${amountInWords(t.total_amount)}`, L, y, 9, true);
  if (t.additional_amount) text(`Includes additional charges of ${inr(t.additional_amount)}`, L, y + 6);
  if (t.remarks) text(doc.splitTextToSize(`Remarks: ${t.remarks}`, 120), L, y + 12);
  text(`Received by: ${t.collected_by_name}`, L, y + 30);
  doc.setLineWidth(0.2).line(140, y + 27, R, y + 27);
  text('Authorised Signature', 167.5, y + 32, 9, false, 'center');
  text('This is a computer-generated receipt.', W / 2, 288, 7, false, 'center');
  return doc;
}
