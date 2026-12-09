import { latinDigits, normalizeHadouriName, parseArrival } from './hadouri';

export type HadouriPdfCell = { x: number; y: number; width: number; text: string };
// absent: the row sits under a «غير المسجلين» (no fingerprint) section of the daily report.
export type HadouriPdfLine = { source: string; page: number; arrival?: string; departure?: string; absent?: boolean };
type CellGroup = { x: number; end: number; text: string };
type Line = { y: number; groups: CellGroup[] };

// PDF Arabic glyphs may be individual text items, not words. Join touching
// glyphs before adding spaces between words or separate table columns.
function groupCells(cells: HadouriPdfCell[]): CellGroup[] {
  const groups: { x: number; end: number; cells: HadouriPdfCell[] }[] = [];
  for (const cell of [...cells].sort((a, b) => a.x - b.x)) {
    const last = groups.at(-1);
    if (last && cell.x - last.end < 2) {
      last.cells.push(cell); last.end = Math.max(last.end, cell.x + cell.width);
    } else groups.push({ x: cell.x, end: cell.x + cell.width, cells: [cell] });
  }
  return groups.map(g => ({ x: g.x, end: g.end, text: g.cells.sort((a, b) => b.x - a.x).map(c => c.text).join('').normalize('NFKC').trim() }));
}
const textOf = (groups: CellGroup[]) => [...groups].sort((a, b) => b.x - a.x).map(g => g.text).join(' ').trim();
const norm = (g: CellGroup) => normalizeHadouriName(g.text);
const isIdHeader = (g: CellGroup) => /^(?:رقم الهوية|السجل المدني)$/.test(norm(g));
const isArrivalHeader = (g: CellGroup) => /^(?:(?:توقيت|وقت) )?(?:ال)?حضور$/.test(norm(g));
const isDepartureHeader = (g: CellGroup) => /^(?:(?:توقيت|وقت) )?(?:ال)?انصراف$/.test(norm(g));
const hasId = (l: Line) => l.groups.some(g => /^\d{10}$/.test(latinDigits(g.text)));
const isAbsentTitle = (l: Line) => /غير (?:ال)?مسجلين|لم يبصم|الغائبين/.test(normalizeHadouriName(textOf(l.groups)));

export function hadouriPageLines(cells: HadouriPdfCell[], page: number): HadouriPdfLine[] {
  const raw: { y: number; cells: HadouriPdfCell[] }[] = [];
  for (const cell of cells) {
    let line = raw.find(l => Math.abs(l.y - cell.y) < 3);
    if (!line) { line = { y: cell.y, cells: [] }; raw.push(line); }
    line.cells.push(cell);
  }
  const lines: Line[] = raw.sort((a, b) => b.y - a.y).map(l => ({ y: l.y, groups: groupCells(l.cells) }));
  const headers = lines.filter(l => l.groups.some(isIdHeader));
  if (!headers.length) return lines.map(l => ({ source: textOf(l.groups), page }));
  // Long names wrap above/below their row (a few points off); attach them to the nearest employee row.
  const rows = lines.filter(hasId);
  for (const l of lines) {
    if (hasId(l) || headers.includes(l) || isAbsentTitle(l) || l.groups.some(isArrivalHeader)) continue;
    const header = headers.find(h => h.y > l.y);
    const near = rows.filter(r => Math.abs(r.y - l.y) <= 8 && headers.find(h => h.y > r.y) === header).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y))[0];
    if (!near) continue;
    const wrapped = (near as Line & { wrapped?: Line[] });
    wrapped.wrapped = [...(wrapped.wrapped ?? []), l];
  }
  const out: HadouriPdfLine[] = [];
  for (const row of rows) {
    // The nearest header above this row defines its columns and section.
    const header = headers.filter(h => h.y > row.y).sort((a, b) => a.y - b.y)[0];
    const extra = ((row as Line & { wrapped?: Line[] }).wrapped ?? []).sort((a, b) => b.y - a.y);
    let groups = row.groups;
    if (extra.length) {
      const parts = extra.flatMap(l => l.groups);
      const above = extra.filter(l => l.y > row.y).flatMap(l => l.groups.map(g => g.text));
      const below = extra.filter(l => l.y < row.y).flatMap(l => l.groups.map(g => g.text));
      groups = [...groups, { x: Math.min(...parts.map(p => p.x)), end: Math.max(...parts.map(p => p.end)), text: [...above, ...below].join(' ') }];
    }
    const source = textOf(groups);
    if (!header) { out.push({ source, page }); continue; }
    const titleAbove = lines.filter(l => l.y > header.y && l.y - header.y < 60).sort((a, b) => a.y - b.y)[0];
    if (titleAbove && isAbsentTitle(titleAbove) || isAbsentTitle(header)) { out.push({ source, page, arrival: '', absent: true }); continue; }
    const departureHeader = header.groups.find(isDepartureHeader);
    const columnGroups = (target: CellGroup) => {
      const center = (target.x + target.end) / 2;
      const others = header.groups.filter(g => g !== target).map(g => (g.x + g.end) / 2);
      const left = Math.max(...others.filter(x => x < center));
      const right = Math.min(...others.filter(x => x > center));
      const lo = Number.isFinite(left) ? (left + center) / 2 : center - 30;
      const hi = Number.isFinite(right) ? (right + center) / 2 : center + 30;
      return [...row.groups, ...extra.flatMap(l => l.groups)].filter(g => { const x = (g.x + g.end) / 2; return x > lo && x < hi; });
    };
    const departureDateHeader = header.groups.find(g => /^تاريخ (?:ال)?انصراف$/.test(norm(g)));
    const departure = departureHeader ? [textOf(columnGroups(departureHeader)), departureDateHeader ? textOf(columnGroups(departureDateHeader)) : ''].filter(Boolean).join(' ') : undefined;
    const attendance = header.groups.find(isArrivalHeader);
    if (!attendance) { out.push({ source, page }); continue; }
    const center = (attendance.x + attendance.end) / 2;
    const others = header.groups.filter(g => g !== attendance).map(g => (g.x + g.end) / 2);
    const left = Math.max(...others.filter(x => x < center));
    const right = Math.min(...others.filter(x => x > center));
    const lo = Number.isFinite(left) ? (left + center) / 2 : center - 30;
    const hi = Number.isFinite(right) ? (right + center) / 2 : center + 30;
    const stamps = groups.filter(g => { const x = (g.x + g.end) / 2; return x > lo && x < hi; })
      .map(g => parseArrival(g.text)).filter((t): t is string => t !== null);
    out.push({ source, page, arrival: stamps.length === 1 ? stamps[0] ?? '' : '', ...(departure !== undefined ? { departure } : {}) });
  }
  return out;
}
