import { evalRates } from './eval-presentation';
import { safeSpreadsheetCell } from './spreadsheet-security';

export type ReadinessNode = { id: string; parent_id: string | null; level: string; title: string; sort: number; archived: boolean };
export type ReadinessReq = { id: string; node_id: string | null; title: string; status: string; archived: boolean };
export type ReadinessAsg = { req_id: string; name: string; is_primary: boolean };
export type ReadinessEv = { id: string; req_id: string; path: string; file_name: string; uploader_name: string; superseded: boolean; created_at: string; size: number };
type Rates = ReturnType<typeof evalRates>;
export type ReadinessFile = { path: string; file_name: string; uploader: string; requirement: string; date: string; size: number };
export type ReadinessIndicator = { id: string; title: string; rates: Rates; responsible: string[]; files: ReadinessFile[] };
export type ReadinessStandard = { id: string; title: string; rates: Rates; indicators: ReadinessIndicator[] };
export type ReadinessDomain = { id: string; title: string; rates: Rates; files: number; standards: ReadinessStandard[] };
export type Readiness = { rates: Rates; files: number; bytes: number; domains: ReadinessDomain[] };

export const READINESS_ALL = 'all';
export const READINESS_UNLINKED = 'unlinked';
const UNLINKED_TITLE = 'متطلبات غير مرتبطة بمؤشر';
const DIRECT = 'متطلبات عامة';

type Slot = { d: string; dTitle: string; dSort: number; s: string; sTitle: string; sSort: number; i: string; iTitle: string; iSort: number };

function slotOf(nodes: Map<string, ReadinessNode>, id: string | null): Slot {
  const path: ReadinessNode[] = [];
  const seen = new Set<string>();
  let cur = id ? nodes.get(id) : undefined;
  while (cur && !seen.has(cur.id)) { seen.add(cur.id); path.unshift(cur); cur = cur.parent_id ? nodes.get(cur.parent_id) : undefined; }
  const d = path.find((n) => n.level === 'domain'), s = path.find((n) => n.level === 'standard'), i = path.find((n) => n.level === 'indicator');
  if (!d) return { d: READINESS_UNLINKED, dTitle: UNLINKED_TITLE, dSort: Infinity, s: `${READINESS_UNLINKED}:s`, sTitle: DIRECT, sSort: Infinity, i: `${READINESS_UNLINKED}:i`, iTitle: DIRECT, iSort: Infinity };
  const sId = s?.id ?? `${d.id}:direct`;
  return { d: d.id, dTitle: d.title, dSort: d.sort, s: sId, sTitle: s?.title ?? DIRECT, sSort: s?.sort ?? Infinity, i: i?.id ?? `${sId}:direct`, iTitle: i?.title ?? DIRECT, iSort: i?.sort ?? Infinity };
}

/**
 * ملف الجاهزية: نسب كل مجال ومعيار ومؤشر، ومسؤولوه، وشواهده المعتمدة فقط.
 * الشاهد المعتمد = شاهد حالي (غير مسحوب وليس نسخة سابقة) لمتطلب حالته «معتمد».
 */
export function buildReadiness(nodeRows: ReadinessNode[], reqRows: ReadinessReq[], asg: ReadinessAsg[], evs: ReadinessEv[], scope: string = READINESS_ALL): Readiness {
  const nodes = new Map(nodeRows.map((n) => [n.id, n]));
  const reqs = reqRows.filter((r) => !r.archived);
  type I = { slot: Slot; reqs: ReadinessReq[] };
  const inds = new Map<string, I>();
  const ensure = (slot: Slot) => { let x = inds.get(slot.i); if (!x) { x = { slot, reqs: [] }; inds.set(slot.i, x); } return x; };
  for (const n of nodeRows) if (!n.archived && n.level === 'indicator') { const slot = slotOf(nodes, n.id); if (slot.d !== READINESS_UNLINKED) ensure(slot); }
  for (const r of reqs) ensure(slotOf(nodes, r.node_id)).reqs.push(r);
  const current = evs.filter((e) => !e.superseded);
  const order = (a: [number, string], b: [number, string]) => (a[0] === b[0] ? 0 : a[0] < b[0] ? -1 : 1) || a[1].localeCompare(b[1], 'ar', { numeric: true });
  const picked = [...inds.values()].filter((x) => scope === READINESS_ALL || x.slot.d === scope)
    .sort((a, b) => order([a.slot.dSort, a.slot.dTitle], [b.slot.dSort, b.slot.dTitle]) || order([a.slot.sSort, a.slot.sTitle], [b.slot.sSort, b.slot.sTitle]) || order([a.slot.iSort, a.slot.iTitle], [b.slot.iSort, b.slot.iTitle]));
  const domains: ReadinessDomain[] = [];
  const dReqs = new Map<string, ReadinessReq[]>(), sReqs = new Map<string, ReadinessReq[]>();
  for (const x of picked) {
    let d = domains.find((y) => y.id === x.slot.d);
    if (!d) { d = { id: x.slot.d, title: x.slot.dTitle, rates: evalRates([], []), files: 0, standards: [] }; domains.push(d); }
    let s = d.standards.find((y) => y.id === x.slot.s);
    if (!s) { s = { id: x.slot.s, title: x.slot.sTitle, rates: evalRates([], []), indicators: [] }; d.standards.push(s); }
    const ids = new Map(x.reqs.map((r) => [r.id, r]));
    const names = asg.filter((a) => ids.has(a.req_id)).sort((a, b) => Number(b.is_primary) - Number(a.is_primary)).map((a) => a.name.trim()).filter(Boolean);
    const files = new Map<string, ReadinessFile>();
    for (const e of [...current].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      const r = ids.get(e.req_id);
      if (!r || r.status !== 'completed') continue;
      const had = files.get(e.path);
      if (had) { if (!had.requirement.split('؛ ').includes(r.title)) had.requirement += `؛ ${r.title}`; }
      else files.set(e.path, { path: e.path, file_name: e.file_name, uploader: e.uploader_name, requirement: r.title, date: e.created_at.slice(0, 10), size: e.size });
    }
    s.indicators.push({ id: x.slot.i, title: x.slot.iTitle, rates: evalRates(x.reqs, current), responsible: [...new Set(names)], files: [...files.values()] });
    dReqs.set(d.id, [...(dReqs.get(d.id) ?? []), ...x.reqs]); sReqs.set(s.id, [...(sReqs.get(s.id) ?? []), ...x.reqs]);
  }
  for (const d of domains) {
    d.rates = evalRates(dReqs.get(d.id) ?? [], current);
    for (const s of d.standards) s.rates = evalRates(sReqs.get(s.id) ?? [], current);
    d.files = d.standards.reduce((n, s) => n + s.indicators.reduce((m, i) => m + i.files.length, 0), 0);
  }
  const all = domains.flatMap((d) => d.standards.flatMap((s) => s.indicators.flatMap((i) => i.files)));
  return { rates: evalRates(picked.flatMap((x) => x.reqs), current), files: all.length, bytes: all.reduce((n, f) => n + (f.size || 0), 0), domains };
}

const BAD = /[\\/:*?"<>|\u0000-\u001f\u007f]+/g;
/** اسم آمن لمجلد أو ملف داخل الملف المضغوط على ويندوز وماك والجوال. */
export function readinessSafeName(name: string, max = 60) {
  const clean = name.replace(BAD, '-').replace(/\s+/g, ' ').replace(/^[\s.\-]+|[\s.\-]+$/g, '');
  const dot = clean.lastIndexOf('.');
  const ext = dot > 0 && clean.length - dot <= 8 ? clean.slice(dot) : '';
  const base = (ext ? clean.slice(0, dot) : clean).slice(0, max).replace(/[\s.\-]+$/, '');
  return (base || 'بدون اسم') + ext;
}
const pad = (n: number) => String(n).padStart(2, '0');

export type ReadinessZipEntry = { path: string; name: string; domain: string; standard: string; indicator: string; file: ReadinessFile };
/** مجلدات: المجال ثم المعيار ثم المؤشر؛ الترقيم يحفظ الترتيب ويمنع تطابق الأسماء. */
export function readinessZipEntries(r: Readiness): ReadinessZipEntry[] {
  return r.domains.flatMap((d, di) => d.standards.flatMap((s, si) => s.indicators.flatMap((ind, ii) => ind.files.map((file, fi) => ({
    path: file.path, domain: d.title, standard: s.title, indicator: ind.title, file,
    name: [`${pad(di + 1)}-${readinessSafeName(d.title, 50)}`, `${pad(si + 1)}-${readinessSafeName(s.title.startsWith('متطلبات') ? s.title : `المعيار ${s.title}`, 50)}`, `${pad(ii + 1)}-${readinessSafeName(ind.title.startsWith('متطلبات') ? ind.title : `المؤشر ${ind.title}`, 50)}`, `${pad(fi + 1)}-${readinessSafeName(file.file_name, 80)}`].join('/'),
  })))));
}

export function readinessIndexCsv(entries: ReadinessZipEntry[]) {
  const rows = [['المجال', 'المعيار', 'المؤشر', 'المتطلب', 'اسم الملف', 'رفعه', 'تاريخ الرفع', 'مكانه في الملف المضغوط'], ...entries.map((e) => [e.domain, e.standard, e.indicator, e.file.requirement, e.file.file_name, e.file.uploader, e.file.date, e.name])];
  return '\uFEFF' + rows.map((row) => row.map((c) => `"${String(safeSpreadsheetCell(c)).replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

export function readinessSize(bytes: number) {
  const mb = bytes / 1048576;
  return mb >= 1 ? `${mb.toLocaleString('ar-SA', { maximumFractionDigits: 1 })} م.ب` : `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('ar-SA')} ك.ب`;
}

export const READINESS_INDEX = 'فهرس الشواهد المعتمدة.csv';
export class ReadinessFileError extends Error { constructor(public fileName: string) { super('readiness file unavailable'); } }
/** يبني الملف المضغوط ملفًا ملفًا؛ فشل أي شاهد يرفض الملف كله حتى لا يُسلَّم ملف ناقص. */
export async function buildReadinessZip(entries: ReadinessZipEntry[], open: (path: string) => Promise<Response>, onProgress?: (done: number) => void, cancelled?: () => boolean) {
  const { downloadZip } = await import('client-zip');
  const files = async function* () {
    yield { name: READINESS_INDEX, lastModified: new Date(), input: readinessIndexCsv(entries) };
    let n = 0;
    for (const e of entries) {
      if (cancelled?.()) throw new Error('cancelled');
      let res: Response;
      try { res = await open(e.path); } catch { throw new ReadinessFileError(e.file.file_name); }
      if (!res.ok || !res.body) throw new ReadinessFileError(e.file.file_name);
      yield { name: e.name, lastModified: new Date(e.file.date), input: res };
      n += 1; onProgress?.(n);
    }
  };
  return new Blob([await downloadZip(files()).blob()], { type: 'application/zip' });
}
