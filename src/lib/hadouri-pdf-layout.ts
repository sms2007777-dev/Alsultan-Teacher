import { latinDigits, normalizeHadouriName, parseArrival } from './hadouri';

export type HadouriPdfCell = { x: number; y: number; width: number; text: string };
export type HadouriPdfLine = { source: string; page: number; arrival?: string };
type CellGroup = { x: number; end: number; text: string };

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

export function hadouriPageLines(cells: HadouriPdfCell[], page: number): HadouriPdfLine[] {
  const lines: { y: number; cells: HadouriPdfCell[] }[] = [];
  for (const cell of cells) {
    let line = lines.find(l => Math.abs(l.y - cell.y) < 3);
    if (!line) { line = { y: cell.y, cells: [] }; lines.push(line); }
    line.cells.push(cell);
  }
  const grouped = lines.sort((a, b) => b.y - a.y).map(l => ({ y: l.y, groups: groupCells(l.cells) }));
  const textOf = (groups: CellGroup[]) => [...groups].sort((a, b) => b.x - a.x).map(g => g.text).join(' ').trim();
  const header = grouped.find(l => {
    const text = normalizeHadouriName(textOf(l.groups));
    return text.includes('رقم الهوية') && l.groups.some(g => normalizeHadouriName(g.text) === 'حضور');
  });
  const attendance = header?.groups.find(g => normalizeHadouriName(g.text) === 'حضور');
  if (!header || !attendance) return grouped.map(l => ({ source: textOf(l.groups), page }));
  const center = (attendance.x + attendance.end) / 2;
  const others = header.groups.filter(g => g !== attendance).map(g => (g.x + g.end) / 2);
  const left = Math.max(...others.filter(x => x < center));
  const right = Math.min(...others.filter(x => x > center));
  if (!Number.isFinite(left) || !Number.isFinite(right)) return grouped.map(l => ({ source: textOf(l.groups), page }));
  return grouped.filter(l => l.y < header.y && l.groups.some(g => /^\d{10}$/.test(latinDigits(g.text)))).map(l => {
    const stamps = l.groups.filter(g => {
      const x = (g.x + g.end) / 2;
      return x > (left + center) / 2 && x < (right + center) / 2;
    }).map(g => parseArrival(g.text)).filter((t): t is string => t !== null);
    return { source: textOf(l.groups), page, arrival: stamps.length === 1 ? stamps[0] ?? '' : '' };
  });
}