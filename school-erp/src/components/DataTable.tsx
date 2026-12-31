import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, FileText, Search } from 'lucide-react';
import { Button, Empty } from './ui';
import { exportCsv, exportPdf } from '../utils/export';

export interface Column<T> {
  header: string;
  value: (row: T) => string | number | null | undefined; // used for search, sort and export
  cell?: (row: T) => ReactNode;
  right?: boolean;
}
export function DataTable<T>({ rows, columns, rowKey, exportName, actions, pageSize = 15, empty, search = true, initialSearch = '' }:
  { rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string | number; exportName?: string; actions?: (r: T) => ReactNode; pageSize?: number; empty?: string; search?: boolean; initialSearch?: string }) {
  const [q, setQ] = useState(initialSearch);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ i: number; dir: 1 | -1 } | null>(null);
  useEffect(() => { setQ(initialSearch); }, [initialSearch]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = needle ? rows.filter((r) => columns.some((c) => String(c.value(r) ?? '').toLowerCase().includes(needle))) : rows;
    if (sort) out = [...out].sort((a, b) => {
      const x = columns[sort.i].value(a) ?? '', y = columns[sort.i].value(b) ?? '';
      return sort.dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true }));
    });
    return out;
  }, [rows, columns, q, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);

  return (
    <div>
      {(search || exportName) && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-3">
        {search ? <div className="relative w-full max-w-xs"><Search size={15} className="absolute left-2.5 top-2.5 text-slate-400" /><input className="input pl-8" placeholder="Search…" aria-label="Search table" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /></div> : <span />}
        {exportName && <div className="flex gap-2">
          <Button small variant="secondary" icon={Download} disabled={!filtered.length} onClick={() => exportCsv(exportName, columns, filtered)}>CSV</Button>
          <Button small variant="secondary" icon={FileText} disabled={!filtered.length} onClick={() => exportPdf(exportName, exportName.replace(/-/g, ' '), columns, filtered)}>PDF</Button>
        </div>}
      </div>}
      {!filtered.length ? <Empty title={empty ?? 'No records found'} hint={q ? 'Try a different search.' : undefined} /> : <>
        <div className="overflow-x-auto"><table className="w-full">
          <thead className="bg-slate-50"><tr>{columns.map((c, i) => (
            <th key={c.header} className={`th ${c.right ? 'text-right' : ''}`} aria-sort={sort?.i === i ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
              <button className="inline-flex items-center gap-1 uppercase" onClick={() => setSort({ i, dir: sort?.i === i && sort.dir === 1 ? -1 : 1 })}>{c.header}{sort?.i === i && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button>
            </th>))}{actions && <th className="th text-right">Actions</th>}</tr></thead>
          <tbody className="divide-y divide-slate-100">{filtered.slice(current * pageSize, (current + 1) * pageSize).map((r) => (
            <tr key={rowKey(r)} className="hover:bg-slate-50">{columns.map((c) => <td key={c.header} className={`td ${c.right ? 'text-right tabular-nums' : ''}`}>{c.cell ? c.cell(r) : c.value(r) ?? '—'}</td>)}
              {actions && <td className="td"><div className="flex justify-end gap-1">{actions(r)}</div></td>}</tr>))}</tbody>
        </table></div>
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2 text-xs text-slate-500">
          <span>{current * pageSize + 1}–{Math.min((current + 1) * pageSize, filtered.length)} of {filtered.length}</span>
          <div className="flex items-center gap-2"><Button small variant="secondary" aria-label="Previous page" icon={ChevronLeft} disabled={current === 0} onClick={() => setPage(current - 1)} />Page {current + 1} / {pages}<Button small variant="secondary" aria-label="Next page" icon={ChevronRight} disabled={current >= pages - 1} onClick={() => setPage(current + 1)} /></div>
        </div>
      </>}
    </div>
  );
}
