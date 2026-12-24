import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Download, Printer } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { printPageWithOptions } from '@/lib/print';
import { gradeName } from '@/lib/textbook-lessons';
import { ACADEMIC_YEAR, yearLabel } from '@/lib/diagnostic-tests';
import { semesterFromDate } from '@/lib/visit-exchange';
import { CUMULATIVE_LABEL, DEFAULT_THRESHOLD, GAP_KINDS, type SummaryRow } from '@/lib/diagnostic-diagnosis';
import { ACTION_KINDS, ACTION_STATUSES, actionComparison, followup as followupSchema, type Followup } from '@/lib/diagnostic-remedy';
import { FILES, fileData, gapAnalysis, levelDistribution, outcomeTable, pageSlices, recommendations, scopedActions, scopeTeachers, share, strugglingStudents, studentComparisons, studentLevels, testSummary, type FileData, type FileKind, type Scope } from '@/lib/diagnostic-files';

const inp = 'w-full min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm';
const ar = (n: number) => n.toLocaleString('ar-SA');
const pct = (r: number | null) => (r === null ? '—' : `${ar(r)}٪`);
const hijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric' });
const day = (iso: string) => (iso ? `${hijri.format(new Date(`${iso.slice(0, 10)}T12:00:00`)).replace(/\s*هـ/, '')}هـ` : '—');
const TERMS = { 1: 'الأول', 2: 'الثاني' } as const;
type Mode = 'subject' | 'section' | 'school';
type Loaded = { rows: SummaryRow[]; followup: Followup; data: FileData; school: string; principal: string };

const CSS = `
.dgf-doc{box-sizing:border-box;width:190mm;margin:0 auto;background:var(--print-paper);color:var(--print-ink);font-family:var(--font-sans);font-size:9.5pt;line-height:1.55;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.dgf-doc h3{font-size:11.5pt;font-weight:800;margin:3mm 0 1.5mm;padding-bottom:.8mm;border-bottom:1.5px solid var(--print-ink);break-after:avoid}
.dgf-doc table{width:100%;border-collapse:collapse;margin:0 0 2mm}
.dgf-doc th,.dgf-doc td{border:1px solid var(--print-rule);padding:.8mm 1.4mm;text-align:right;vertical-align:top;overflow-wrap:anywhere}
.dgf-doc th{font-weight:800;background:color-mix(in srgb,var(--print-ink) 8%,var(--print-paper))}
.dgf-doc thead{display:table-header-group}
.dgf-doc tr,.dgf-doc li{break-inside:avoid}
.dgf-doc .dgf-num{white-space:nowrap;font-variant-numeric:tabular-nums;text-align:center}
.dgf-doc .dgf-ok{background:color-mix(in srgb,var(--success) 20%,var(--print-paper));font-weight:800}
.dgf-doc .dgf-gap{background:color-mix(in srgb,var(--destructive) 18%,var(--print-paper));font-weight:800}
.dgf-doc .dgf-note{margin:0 0 1.5mm;font-size:8.5pt;color:var(--print-rule)}
.dgf-doc ol,.dgf-doc ul{margin:0 0 2mm;padding-inline-start:5mm;list-style:decimal}
.dgf-cover h1{text-align:center;font-size:17pt;font-weight:900;margin:1mm 0 2mm}
.dgf-cover.dgf-full{min-height:262mm;display:flex;flex-direction:column;break-after:page}
.dgf-cover.dgf-full .dgf-mid{flex:1;display:flex;flex-direction:column;justify-content:center}
.dgf-cover.dgf-full h1{font-size:28pt;margin-bottom:10mm}
.dgf-cover.dgf-full table{font-size:13pt}
.dgf-cover.dgf-full td,.dgf-cover.dgf-full th{padding:3mm}
.dgf-signs{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm;margin-top:5mm;text-align:center;break-inside:avoid}
.dgf-signs b{display:block}.dgf-signs span{display:block;margin-top:1mm}
.dgf-doc .ph-hint{display:none}
.dgf-doc .ph-in{background:transparent;border:0}
.dgf-doc{padding-bottom:2mm}
@media print{@page{size:A4 portrait;margin:10mm}.dgf-doc{width:auto!important;margin:0!important}}
`;

/** ملف التحصيل الدراسي وملف نواتج التعلم: مستند A4 واحد للمعاينة والطباعة وتنزيل PDF، من نتائج الرصد والعلاج نفسها. */
export function DiagnosticFiles() {
  const [year, setYear] = useState(ACADEMIC_YEAR);
  const [term, setTerm] = useState<1 | 2>(() => semesterFromDate(new Date().toISOString().slice(0, 10)));
  const [kind, setKind] = useState<FileKind>('achievement');
  const [mode, setMode] = useState<Mode>('subject');
  const [subject, setSubject] = useState('');
  const [grade, setGrade] = useState(0);
  const [section, setSection] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [off, setOff] = useState<Record<string, boolean>>({});
  const [coverPage, setCoverPage] = useState(false);
  const [extra, setExtra] = useState('');
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const doc = useRef<HTMLElement>(null);

  const load = useCallback(async () => {
    setFailed(false); setLoaded(null);
    const [s, f, d, p] = await Promise.all([supabase.rpc('diagnostic_outcome_summary', { _year: year }), supabase.rpc('diagnostic_followup', { _year: year }), supabase.rpc('diagnostic_file_data', { _year: year }), supabase.from('school_profile').select('school_name,print_school,principal_name').eq('id', 1).maybeSingle()]);
    const fp = followupSchema.safeParse(f.data), dp = fileData.safeParse(d.data);
    if (s.error || f.error || d.error || !fp.success || !dp.success) { setFailed(true); return; }
    setLoaded({ rows: (s.data ?? []).map((x) => ({ ...x, earned: Number(x.earned), possible: Number(x.possible), students: Number(x.students) })), followup: fp.data, data: dp.data, school: p.data?.print_school?.trim() || p.data?.school_name?.trim() || '', principal: p.data?.principal_name?.trim() ?? '' });
  }, [year]);
  useEffect(() => { void load(); }, [load]);

  const tests = loaded?.data.tests ?? [];
  const subjects = useMemo(() => [...new Set(tests.map((t) => t.subject))].sort((a, b) => a.localeCompare(b, 'ar')), [tests]);
  const grades = useMemo(() => [...new Set(tests.filter((t) => t.subject === subject).map((t) => t.grade))].sort((a, b) => a - b), [tests, subject]);
  const sections = useMemo(() => { const ids = new Set(tests.filter((t) => t.subject === subject && t.grade === grade).map((t) => t.id)); return [...new Set((loaded?.data.students ?? []).filter((x) => ids.has(x.test_id)).map((x) => x.section))].sort((a, b) => a.localeCompare(b, 'ar', { numeric: true })); }, [tests, loaded, subject, grade]);
  useEffect(() => { if (!subjects.includes(subject)) setSubject(subjects[0] ?? ''); }, [subjects, subject]);
  useEffect(() => { if (!grades.includes(grade)) setGrade(grades[0] ?? 0); }, [grades, grade]);
  useEffect(() => { if (!sections.includes(section)) setSection(sections[0] ?? ''); }, [sections, section]);
  const manage = loaded?.data.manage ?? false;
  useEffect(() => { if (loaded && !manage && mode === 'school') setMode('subject'); }, [loaded, manage, mode]);

  const scope: Scope = useMemo(() => (mode === 'school' ? { subject: '', grade: 0, section: '', from, to } : { subject, grade, section: mode === 'section' ? section : '', from, to }), [mode, subject, grade, section, from, to]);
  const ready = !!loaded && (mode === 'school' || (!!subject && !!grade && (mode !== 'section' || !!section)));
  const threshold = loaded?.followup.threshold ?? DEFAULT_THRESHOLD;
  const view = useMemo(() => {
    if (!loaded || !ready) return null;
    const { data, followup, rows } = loaded;
    const levels = studentLevels(data, scope, threshold), actions = scopedActions(data, followup, scope), table = outcomeTable(rows, data, scope, threshold), analysis = gapAnalysis(table, data, followup, scope, threshold);
    return { summary: testSummary(data, scope), distribution: levelDistribution(levels), struggling: strugglingStudents(data, followup, scope, threshold), actions, comparisons: studentComparisons(actions, threshold), table, analysis, recs: recommendations(analysis, actions, threshold, new Date().toISOString().slice(0, 10)), teachers: scopeTeachers(data, scope) };
  }, [loaded, ready, scope, threshold]);

  const file = FILES[kind];
  const on = (part: string) => !off[`${kind}:${part}`];
  const wide = mode === 'school';
  const place = (x: { subject: string; grade: number; section?: string }) => `${wide ? `${x.subject} · ${gradeName(x.grade)}` : ''}${x.section ? `${wide ? ' · ' : ''}فصل ${x.section}` : ''}`;
  const period = from || to ? `من ${from ? day(from) : 'بداية العام'} إلى ${to ? day(to) : 'نهايته'}` : 'العام الدراسي كاملًا';
  const scopeText = mode === 'school' ? 'المدرسة كاملة — جميع المواد والصفوف' : `${subject} — ${gradeName(grade)}${mode === 'section' ? ` — فصل ${section}` : ' — جميع الفصول'}`;
  const name = `${file.label} - ${mode === 'school' ? 'المدرسة' : `${subject} ${gradeName(grade)}${mode === 'section' ? ` فصل ${section}` : ''}`} - ${year}`;
  const empty = !!view && !view.summary.length;

  const print = async () => {
    if (!doc.current) return;
    try { await printPageWithOptions({ source: doc.current, printCss: CSS }); } catch (e) { toast.error(e instanceof Error && /[\u0600-\u06FF]/.test(e.message) ? e.message : 'تعذرت طباعة الملف؛ أعد المحاولة.'); }
  };
  const download = async () => {
    const el = doc.current;
    if (!el || busy) return;
    setBusy(true);
    try {
      const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
      await document.fonts.ready;
      const box = el.getBoundingClientRect(), width = el.offsetWidth, total = Math.ceil(box.height);
      const bottoms = Array.from(el.querySelectorAll('tr,h3,p,li,.dgf-signs,.ph-wrap')).map((n) => Math.ceil(n.getBoundingClientRect().bottom - box.top));
      const cover = el.querySelector('.dgf-full');
      const slices = pageSlices(bottoms, total, Math.floor((width * 277) / 190), cover ? [Math.ceil(cover.getBoundingClientRect().bottom - box.top)] : []);
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
      for (const [i, [start, end]] of slices.entries()) {
        const image = await toJpeg(el, { width, height: end - start, pixelRatio: 2, quality: 0.9, backgroundColor: '#ffffff', style: { margin: '0', transform: `translateY(-${start}px)`, transformOrigin: 'top right' } });
        if (i) pdf.addPage();
        pdf.addImage(image, 'JPEG', 10, 10, 190, ((end - start) * 190) / width, undefined, 'FAST');
      }
      pdf.save(`${name}.pdf`);
      toast.success(`نُزّل الملف في ${ar(slices.length)} صفحة`);
    } catch { toast.error('تعذر تجهيز ملف PDF؛ أعد المحاولة.'); } finally { setBusy(false); }
  };

  const Table = ({ label, head, rows }: { label: string; head: string[]; rows: ReactNode[][] }) => <table aria-label={label}><thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className={typeof c === 'string' && /^[\d٠-٩٫.,٪—\s/]+(هـ)?$/.test(c) ? 'dgf-num' : undefined}>{c}</td>)}</tr>)}</tbody></table>;
  const Level = ({ ok, children }: { ok: boolean; children: ReactNode }) => <span className={ok ? 'dgf-ok' : 'dgf-gap'} style={{ display: 'block', margin: '-.8mm -1.4mm', padding: '.8mm 1.4mm', textAlign: 'center' }}>{children}</span>;
  const none = (text: string) => <p className="dgf-note">{text}</p>;
  const outcome = (o: { number: string; text: string; prior: boolean }) => <><b>{o.number}</b> — {o.text}{o.prior && ' (كما دُرس في الصف السابق)'}</>;
  const withPlace = (head: string[]) => (wide ? ['المادة والصف', ...head] : head);
  const cell = (x: { subject: string; grade: number }, r: ReactNode[]) => (wide ? [`${x.subject} · ${gradeName(x.grade)}`, ...r] : r);

  const signs = <div className="dgf-signs">{([['معلم المادة', view?.teachers.length === 1 ? view.teachers[0] ?? '' : ''], ['وكيل المدرسة', ''], ['مدير المدرسة', loaded?.principal ?? '']] as const).map(([title, person]) => <div key={title}><b>{title}</b><span>الاسم: {person || '………………………'}</span><span>التوقيع: ………………………</span></div>)}</div>;
  const cover = on('cover') && <div className={`dgf-cover${coverPage ? ' dgf-full' : ''}`}>
    <PrintHeader />
    <div className="dgf-mid"><h1>{file.label}</h1>
      <table aria-label="بيانات الغلاف"><tbody>
        <tr><th scope="row">المدرسة</th><td>{loaded?.school || '—'}</td><th scope="row">العام الدراسي</th><td>{yearLabel(year)}</td></tr>
        <tr><th scope="row">الفصل الدراسي</th><td>{TERMS[term]}</td><th scope="row">الفترة</th><td>{period}</td></tr>
        <tr><th scope="row">المادة</th><td>{mode === 'school' ? 'جميع المواد' : subject}</td><th scope="row">الصف</th><td>{mode === 'school' ? 'جميع الصفوف' : `${gradeName(grade)}${mode === 'section' ? ` — فصل ${section}` : ' — جميع الفصول'}`}</td></tr>
      </tbody></table></div>
  </div>;

  const body = view && (kind === 'achievement' ? <>
    {on('tests') && <><h3>ملخص الاختبارات المنفذة</h3>{view.summary.length ? <Table label="ملخص الاختبارات المنفذة" head={withPlace(['الاختبار', 'النوع', 'التاريخ', 'الفصول', 'عدد الطلاب', 'متوسط الدرجات'])} rows={view.summary.map((t) => cell(t, [t.title, t.kind, day(t.date), t.sections.join('، '), ar(t.students), `${ar(t.mean)} من ${ar(t.maximum)}`]))} /> : none('لا توجد اختبارات مرصودة ضمن النطاق والفترة.')}</>}
    {on('levels') && <><h3>توزيع الطلاب على المستويين</h3><p className="dgf-note">متقن: {ar(threshold)}٪ فأكثر من مجموع الدرجات المرصودة للطالب في اختبارات النطاق، وخلل: أقل من ذلك. لا تدخل اختبارات إعادة القياس.</p>
      {view.distribution.rows.length ? <Table label="توزيع الطلاب على المستويين" head={withPlace(['الفصل', 'عدد الطلاب', 'متقن', 'نسبة المتقنين', 'خلل', 'نسبة الخلل'])} rows={[...view.distribution.rows.map((r) => cell(r, [r.section, ar(r.students), <Level ok>{ar(r.mastered)}</Level>, pct(share(r.mastered, r.students)), <Level ok={false}>{ar(r.gap)}</Level>, pct(share(r.gap, r.students))])), [...(wide ? [''] : []), <b>الإجمالي</b>, ar(view.distribution.total.students), <Level ok>{ar(view.distribution.total.mastered)}</Level>, pct(share(view.distribution.total.mastered, view.distribution.total.students)), <Level ok={false}>{ar(view.distribution.total.gap)}</Level>, pct(share(view.distribution.total.gap, view.distribution.total.students))]]} /> : none('لا توجد درجات مرصودة ضمن النطاق والفترة.')}</>}
    {on('struggling') && <><h3>الطلاب المتعثرون والإجراءات المتخذة لهم ({ar(view.struggling.length)})</h3>{view.struggling.length ? <Table label="الطلاب المتعثرون" head={withPlace(['م', 'الطالب', 'الفصل', 'النسبة', 'النواتج التي لم يتقنها', 'الإجراءات المتخذة'])} rows={view.struggling.map((s, i) => cell(s, [ar(i + 1), s.name, s.section, pct(s.rate), s.outcomes.join('، ') || '—', s.actions.length ? s.actions.map((a) => `${ACTION_KINDS[a.kind]} للناتج ${a.number} (${ACTION_STATUSES[a.status]}، المسؤول: ${a.responsible})`).join('؛ ') : 'لم يُتخذ إجراء بعد']))} /> : none('لا يوجد طالب مستواه «خلل» ضمن النطاق والفترة.')}</>}
    {on('compare') && <><h3>مقارنة قبل العلاج وبعده</h3>{view.comparisons.length ? <Table label="مقارنة قبل العلاج وبعده" head={withPlace(['الطالب', 'الفصل', 'الناتج', 'الإجراء', 'قبل', 'بعد', 'النتيجة'])} rows={view.comparisons.map((r) => cell(r.action, [r.name, r.action.section, r.action.number, ACTION_KINDS[r.action.kind], pct(r.before), pct(r.after), r.label]))} /> : none('لم يُنشأ إجراء علاجي ضمن النطاق والفترة.')}</>}
  </> : <>
    {on('table') && <><h3>النواتج المقيسة ونسبة إتقانها — من الأضعف إلى الأقوى ({ar(view.table.length)})</h3>{view.table.length ? <Table label="النواتج المقيسة" head={withPlace(['م', 'الناتج', 'الطلاب', 'نسبة الإتقان', 'المستوى'])} rows={view.table.map((o, i) => cell(o, [ar(i + 1), outcome(o), ar(o.measured), pct(o.rate), <Level ok={o.mastered}>{o.mastered ? 'متقن' : 'خلل'}</Level>]))} /> : none('لا توجد نواتج مقيسة ضمن النطاق والفترة.')}</>}
    {on('analysis') && <><h3>تحليل النواتج التي فيها خلل ({ar(view.analysis.length)})</h3>{view.analysis.length ? <Table label="تحليل النواتج التي فيها خلل" head={withPlace(['الناتج', 'النسبة', 'نوع الخلل', 'الفصول المتأثرة', 'الأسئلة التي قاسته'])} rows={view.analysis.map((o) => cell(o, [outcome(o), pct(o.rate), <>{o.kind ? `${GAP_KINDS[o.kind].label} (${ar(o.weak)} من ${ar(o.measured)})` : '—'}{o.cumulative && <b style={{ display: 'block' }}>{CUMULATIVE_LABEL}</b>}</>, o.affected.map((x) => `${x.section} (${pct(x.rate)})`).join('، ') || '—', o.questions.map((x) => `س${ar(x.index)} — ${x.test}: ${x.text}`).join('؛ ') || '—']))} /> : none('لا يوجد ناتج فيه خلل ضمن النطاق والفترة.')}</>}
    {on('plan') && <><h3>خطة المعالجة</h3>{view.actions.length ? <Table label="خطة المعالجة" head={withPlace(['الناتج', 'الفصل', 'الإجراء', 'الطلاب', 'المسؤول', 'البدء', 'إعادة القياس', 'الحالة'])} rows={view.actions.map((a) => cell(a, [outcome(a), a.section, ACTION_KINDS[a.kind], ar(a.students.length), a.responsible, day(a.start_date), day(a.remeasure_date), ACTION_STATUSES[a.status]]))} /> : none('لم يُنشأ إجراء علاجي ضمن النطاق والفترة.')}</>}
    {on('remeasure') && <><h3>نتائج إعادة القياس</h3>{view.actions.length ? <Table label="نتائج إعادة القياس" head={withPlace(['الناتج', 'الفصل', 'قيسوا قبل وبعد', 'قبل', 'بعد', 'أتقنوا بعد العلاج', 'حالة الناتج'])} rows={view.actions.map((a) => { const c = actionComparison(a, threshold); return cell(a, [outcome(a), a.section, ar(c.measured), pct(c.before), pct(c.after), ar(c.masteredAfter), c.after === null ? c.label : <Level ok={c.after >= threshold}>{c.label}</Level>]); })} /> : none('لا توجد إجراءات أُعيد قياسها ضمن النطاق والفترة.')}</>}
    {on('recs') && <><h3>التوصيات</h3><ol aria-label="التوصيات">{view.recs.map((r) => <li key={r}>{r}</li>)}{extra.split('\n').map((x) => x.trim()).filter(Boolean).map((r, i) => <li key={`e${i}`}>{r}</li>)}</ol></>}
  </>);

  return <section aria-label="ملفات الطباعة" dir="rtl" className="space-y-4">
    <style>{CSS}</style>
    <div><h2 className="font-display text-xl font-bold">ملفات الطباعة</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">ملفان ورقيان بحجم A4 من نتائج الرصد والتشخيص والعلاج نفسها. اختر الملف والنطاق والفترة والأقسام، ثم اطبع أو نزّل PDF.</p></div>
    <div role="tablist" aria-label="نوع الملف" className="flex flex-wrap gap-2">{(Object.keys(FILES) as FileKind[]).map((k) => <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={`rounded-full border px-4 py-1.5 text-sm font-bold ${kind === k ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background'}`}>{FILES[k].label}</button>)}</div>
    {failed ? <p role="alert" className="text-sm text-destructive">تعذر تحميل بيانات الملف. <button type="button" className="underline" onClick={() => void load()}>إعادة المحاولة</button></p> : !loaded ? <p role="status" className="text-sm">جارٍ تحميل بيانات الملف…</p> : <>
      <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-sm">العام الدراسي<select aria-label="عام الملف" value={year} onChange={(e) => setYear(Number(e.target.value))} className={`${inp} mt-1`}>{[ACADEMIC_YEAR, ACADEMIC_YEAR - 1, ACADEMIC_YEAR - 2].map((y) => <option key={y} value={y}>{yearLabel(y)}</option>)}</select></label>
        <label className="block text-sm">الفصل الدراسي<select aria-label="فصل الملف الدراسي" value={term} onChange={(e) => setTerm(e.target.value === '2' ? 2 : 1)} className={`${inp} mt-1`}><option value="1">الأول</option><option value="2">الثاني</option></select></label>
        <label className="block text-sm">الفترة من<input type="date" aria-label="الفترة من" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={`${inp} mt-1`} /></label>
        <label className="block text-sm">الفترة إلى<input type="date" aria-label="الفترة إلى" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={`${inp} mt-1`} /></label>
        <label className="block text-sm">نطاق الملف<select aria-label="نطاق الملف" value={mode} onChange={(e) => setMode(e.target.value as Mode)} className={`${inp} mt-1`}><option value="subject">مادة وصف</option><option value="section">فصل محدد</option>{manage && <option value="school">المدرسة كاملة</option>}</select></label>
        {mode !== 'school' && <>
          <label className="block text-sm">المادة<select aria-label="مادة الملف" value={subject} onChange={(e) => setSubject(e.target.value)} className={`${inp} mt-1`}>{!subjects.length && <option value="">لا توجد مواد مرصودة</option>}{subjects.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
          <label className="block text-sm">الصف<select aria-label="صف الملف" value={grade || ''} onChange={(e) => setGrade(Number(e.target.value))} className={`${inp} mt-1`}>{grades.map((g) => <option key={g} value={g}>{gradeName(g)}</option>)}</select></label>
          {mode === 'section' && <label className="block text-sm">الفصل<select aria-label="فصل الملف" value={section} onChange={(e) => setSection(e.target.value)} className={`${inp} mt-1`}>{sections.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>}
        </>}
      </div>
      <fieldset className="rounded-2xl border border-border bg-card p-4"><legend className="px-1 text-sm font-bold">أقسام {file.label}</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{file.parts.map(([p, label], i) => <label key={p} className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={on(p)} onChange={(e) => setOff((o) => ({ ...o, [`${kind}:${p}`]: !e.target.checked }))} />{ar(i + 1)}. {label}</label>)}</div>
        <label className="mt-3 flex items-center gap-2 border-t border-border pt-3 text-sm"><input type="checkbox" className="size-4" checked={coverPage} disabled={!on('cover')} onChange={(e) => setCoverPage(e.target.checked)} />الغلاف في ورقة مستقلة (يزيد ورقة واحدة)</label>
        {kind === 'outcomes' && on('recs') && <label className="mt-3 block text-sm">توصيات إضافية (كل توصية في سطر)<textarea aria-label="توصيات إضافية" rows={3} value={extra} onChange={(e) => setExtra(e.target.value)} className={`${inp} mt-1`} /></label>}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2"><Button disabled={!view || empty} onClick={() => void print()}><Printer />طباعة الملف</Button><Button variant="outline" disabled={!view || empty || busy} onClick={() => void download()}><Download />{busy ? 'جارٍ تجهيز PDF…' : 'تنزيل PDF'}</Button><span className="text-xs text-muted-foreground">{scopeText} · {period}</span></div>
      {!tests.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لا توجد نتائج مرصودة في هذا العام بعد. يُجهَّز الملفان بعد رصد أي اختبار من «إنشاء اختبار» ← «تطبيق ورصد النتائج».</p>
        : empty ? <p role="status" className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لا توجد اختبارات مرصودة ضمن هذا النطاق والفترة.</p>
        : view && <div className="overflow-x-auto rounded-2xl border border-border bg-card p-3"><section ref={doc} data-school-stamp-target data-testid="file-doc" className="dgf-doc" dir="rtl" aria-label={`معاينة ${file.label}`}>
          {cover || <PrintHeader title={file.label} sub={`${scopeText} · ${yearLabel(year)} · الفصل الدراسي ${TERMS[term]} · ${period}`} />}
          {body}
          {on('signs') && signs}
        </section></div>}
    </>}
  </section>;
}
