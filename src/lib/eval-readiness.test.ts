import { describe, it, expect } from 'vitest';
import { buildReadiness, buildReadinessZip, ReadinessFileError, READINESS_INDEX, readinessIndexCsv, readinessSafeName, readinessZipEntries, READINESS_UNLINKED, type ReadinessEv, type ReadinessNode, type ReadinessReq } from './eval-readiness';

const node = (id: string, parent_id: string | null, level: string, title: string, sort = 0): ReadinessNode => ({ id, parent_id, level, title, sort, archived: false });
const nodes = [node('d1', null, 'domain', 'المجال ١: الإدارة المدرسية', 1), node('d2', null, 'domain', 'المجال ٢: التعليم والتعلم', 2), node('s1', 'd1', 'standard', '١-١', 1), node('i1', 's1', 'indicator', '١-١-١-١', 1), node('i2', 's1', 'indicator', '١-١-١-٢', 2), node('sec', 'i2', 'section', 'الموهوبين'), node('s2', 'd2', 'standard', '٢-١', 1), node('i3', 's2', 'indicator', '٢-١-١-١', 1)];
const req = (id: string, node_id: string | null, status: string): ReadinessReq => ({ id, node_id, title: `متطلب ${id}`, status, archived: false });
const reqs = [req('a', 'i1', 'completed'), req('b', 'i1', 'submitted'), req('c', 'sec', 'completed'), req('d', 'i3', 'in_progress'), req('e', null, 'completed')];
const ev = (id: string, req_id: string, path: string, superseded = false): ReadinessEv => ({ id, req_id, path, file_name: `${id}.pdf`, uploader_name: 'خالد', superseded, created_at: `2026-12-0${id.length}T00:00:00Z`, size: 1000 });
const evs = [ev('x', 'a', 'p/x'), ev('old', 'a', 'p/old', true), ev('yy', 'b', 'p/y'), ev('zzz', 'c', 'p/z'), ev('w', 'd', 'p/w'), ev('uu', 'e', 'p/u')];
const asg = [{ req_id: 'a', name: 'سعد', is_primary: false }, { req_id: 'b', name: 'فهد', is_primary: true }, { req_id: 'a', name: 'فهد', is_primary: false }];

describe('ملف الجاهزية', () => {
  const all = buildReadiness(nodes, reqs, asg, evs);
  it('لا يدخل إلا الشاهد الحالي لمتطلب معتمد', () => {
    const files = readinessZipEntries(all).map((e) => e.path);
    expect(files).toEqual(['p/x', 'p/z', 'p/u']);
    expect(files).not.toContain('p/old'); // مسحوب أو نسخة سابقة
    expect(files).not.toContain('p/y'); // بانتظار الاعتماد
    expect(all.files).toBe(3);
  });
  it('النسب لكل مجال ومعيار ومؤشر دون تغيير حساب الاعتماد', () => {
    const d1 = all.domains[0]!;
    expect(d1.rates).toMatchObject({ total: 3, covered: 3, approved: 2, coverage: 100, approval: 67 });
    expect(d1.standards[0]!.indicators.map((i) => [i.title, i.rates.total, i.rates.approval])).toEqual([['١-١-١-١', 2, 50], ['١-١-١-٢', 1, 100]]);
    expect(all.domains[1]!.rates).toMatchObject({ total: 1, coverage: 100, approval: 0 });
    expect(all.rates).toMatchObject({ total: 5, approved: 3 });
  });
  it('القسم الفرعي يتبع مؤشره وغير المرتبط يظهر في آخر الملف', () => {
    expect(all.domains.map((d) => d.id)).toEqual(['d1', 'd2', READINESS_UNLINKED]);
    expect(all.domains[0]!.standards[0]!.indicators[1]!.files.map((f) => f.path)).toEqual(['p/z']);
  });
  it('المسؤولون بلا تكرار والرئيس أولًا', () => { expect(all.domains[0]!.standards[0]!.indicators[0]!.responsible).toEqual(['فهد', 'سعد']); });
  it('التنزيل لمجال واحد لا يحمل شواهد غيره', () => {
    const one = buildReadiness(nodes, reqs, asg, evs, 'd1');
    expect(one.domains.map((d) => d.id)).toEqual(['d1']);
    expect(readinessZipEntries(one).map((e) => e.path)).toEqual(['p/x', 'p/z']);
    expect(buildReadiness(nodes, reqs, asg, evs, 'd2').files).toBe(0);
  });
  it('الملف المشترك بين متطلبين في المؤشر نفسه يُحفظ مرة واحدة', () => {
    const shared = buildReadiness(nodes, [req('a', 'i1', 'completed'), req('b', 'i1', 'completed')], [], [ev('x', 'a', 'p/s'), ev('yy', 'b', 'p/s')]);
    const files = shared.domains[0]!.standards[0]!.indicators[0]!.files;
    expect(files).toHaveLength(1);
    expect(files[0]!.requirement).toBe('متطلب a؛ متطلب b');
  });
  it('مجلدات مرتبة بأسماء واضحة وآمنة وفريدة', () => {
    const names = readinessZipEntries(all).map((e) => e.name);
    expect(names[0]).toBe('01-المجال ١- الإدارة المدرسية/01-المعيار ١-١/01-المؤشر ١-١-١-١/01-x.pdf');
    expect(new Set(names).size).toBe(names.length);
    expect(readinessSafeName('تقرير/الخطة: "نهائي"?.pdf')).toBe('تقرير-الخطة- -نهائي.pdf');
    expect(readinessSafeName('..')).toBe('بدون اسم');
    expect(readinessSafeName('ا'.repeat(200) + '.docx', 80)).toHaveLength(85);
  });
  it('الفهرس يحمي نصوص الصيغ', () => {
    const csv = readinessIndexCsv(readinessZipEntries(buildReadiness(nodes, [req('a', 'i1', 'completed')], [], [{ ...ev('x', 'a', 'p/x'), file_name: '=cmd.pdf' }])));
    expect(csv.startsWith('\uFEFF')).toBe(true); expect(csv).toContain('"\'=cmd.pdf"');
  });
  it('الملف المضغوط يحمل الفهرس وكل شاهد بمساره، ويُرفض كله إذا تعذر شاهد واحد', async () => {
    const entries = readinessZipEntries(all);
    const seen: number[] = [];
    const blob = await buildReadinessZip(entries, async (path) => new Response(`محتوى ${path}`), (n) => seen.push(n));
    expect(blob.type).toBe('application/zip');
    const text = new TextDecoder().decode(await blob.arrayBuffer());
    for (const name of [READINESS_INDEX, ...entries.map((e) => e.name)]) expect(text).toContain(name);
    expect(text).not.toContain('old.pdf');
    expect(seen).toEqual([1, 2, 3]);
    await expect(buildReadinessZip(entries, async (path) => new Response('x', { status: path === 'p/z' ? 404 : 200 }))).rejects.toBeInstanceOf(ReadinessFileError);
    await expect(buildReadinessZip(entries, async () => new Response('x'), undefined, () => true)).rejects.toThrow('cancelled');
  });
});
