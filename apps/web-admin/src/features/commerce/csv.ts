import type { Value } from '../../api/commerce';

export function formatCsv(rows: readonly (readonly Value[])[]): string {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const text = String(cell);
          const safe = typeof cell === 'string' && /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
          return '"' + safe.replaceAll('"', '""') + '"';
        })
        .join(','),
    )
    .join('\r\n');
}

export function exportCsv(name: string, rows: readonly (readonly Value[])[]) {
  const csv = formatCsv(rows);
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
