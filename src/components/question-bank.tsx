import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertTriangle, FileSpreadsheet, Loader2, Pencil, Plus, Printer, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { loadTextbooks } from '@/components/textbook-lessons';
import { printPageWithOptions } from '@/lib/print';
import { safeSpreadsheetRows } from '@/lib/spreadsheet-security';
import { GRADES, gradeName, type SavedLesson } from '@/lib/textbook-lessons';
import { formatMarks, marksCents, QUESTION_TYPES, qtypeLabel, testContext, yearLabel, type TestContext } from '@/lib/diagnostic-tests';
import { difficultyLabel } from '@/lib/diagnostic-delivery';
import { bankExportRows, filterBank, outcomeCoverage, type BankQuestion } from '@/lib/question-bank';

type List = { id: string; subject: string };
type Outcome = { id: string; number: string; text: string; active: boolean; grades: number[] };
export type BankStat = { uses: number; answers: number; rate: number | null };
export type BankData = { key: string; stats: Map<string, BankStat>; rows: BankQuestion[]; lessons: SavedLesson[]; outcomes: Outcome[]; counts: Map<string, number> };
const keyOf = (id: string, prior: boolean) => `${id}:${prior ? 'p' : 'c'}`;
const inp = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm';
const ar = (n: number) => n.toLocaleString('ar-SA');
const arabicError = (message: string | undefined, fallback: string) => (message && /[\u0600-\u06FF]/.test(message) ? message : fallback);
const short = (s: string, n = 70) => (s.length > n ? `${s.slice(0, n)}…` : s);
const PRINT_CSS = `@page{size:A4 portrait;margin:12mm 11mm 16mm}.qb-doc{direction:rtl;color:var(--print-ink);background:var(--print-paper);font-size:10pt;line-height:1.7}.qb-doc h2{font-size:15pt;font-weight:800;text-align:center;margin:10px 0 2px}.qb-doc .qb-sub{text-align:center;font-size:10pt;margin-bottom:8px}.qb-doc table{width:100%;border-collapse:collapse;font-size:9pt}.qb-doc th,.qb-doc td{border:1px solid var(--print-ink);padding:4px 6px;text-align:right;vertical-align:top;overflow-wrap:anywhere}.qb-doc th{font-weight:800}.qb-doc tr{break-inside:avoid}.qb-doc td.qb-q{white-space:pre-wrap}`;

/** أسئلة البنك الحالية لمادة وصف، مع دروس الكتاب ونواتج المادة وعدد الأسئلة لكل ناتج. */
export async function loadBank(listId: string, grade: number): Promise<BankData | null> {
  const [books, outs, counts, stats] = await Promise.all([
    loadTextbooks(listId),
    supabase.from('learning_outcomes').select('id,number,text,active,learning_outcome_grades(grade)').eq('list_id', listId).order('sort').order('id').limit(2000),
    grade > 0 ? supabase.rpc('question_bank_outcome_counts', { _list: listId, _grade: grade }) : Promise.resolve({ data: [], error: null }),
    supabase.rpc('question_bank_statistics', { _list: listId, _grade: grade }),
  ]);
  if (!books || outs.error || counts.error || stats.error) return null;
  const rows: BankQuestion[] = [];
  for (let from = 0; ; from += 500) {
    let query = supabase.from('question_bank').select('id,root_id,version,list_id,grade,text,marks,qtype,owner_id,owner_name,academic_year,question_bank_lessons(lesson_id),question_bank_outcomes(outcome_id,prior)')
      .eq('current', true).eq('list_id', listId);
    if (grade > 0) query = query.eq('grade', grade);
    const page = await query.order('created_at', { ascending: false }).order('id').range(from, from + 499);
    if (page.error) return null;
    const got = page.data ?? [];
    rows.push(...got.map(({ question_bank_lessons, question_bank_outcomes, ...r }) => ({ ...r, marks: Number(r.marks), lessons: question_bank_lessons.map((l) => l.lesson_id), outcomes: question_bank_outcomes.map((o) => ({ id: o.outcome_id, prior: o.prior })) })));
    if (got.length < 500) break;
  }
  return {
    key: `${listId}:${grade}`, rows, stats: new Map((stats.data ?? []).map((s) => [s.root_id, { uses: Number(s.uses), answers: Number(s.answers), rate: s.rate === null ? null : Number(s.rate) }])), lessons: books.lessons.filter((l) => grade < 1 || l.grade === grade),
    outcomes: (outs.data ?? []).map((o) => ({ id: o.id, number: o.number, text: o.text, active: o.active, grades: o.learning_outcome_grades.map((g) => g.grade) })),
    counts: new Map((counts.data ?? []).map((c) => [c.outcome_id, Number(c.questions)])),
  };
}

function Filters({ data, lessonId, outcomeId, text, onChange }: { data: BankData; lessonId: string; outcomeId: string; text: string; onChange: (p: { lessonId?: string; outcomeId?: string; text?: string }) => void }) {
  const lessons = data.lessons.filter((l) => l.active || data.rows.some((r) => r.lessons.includes(l.id)));
  const outcomes = data.outcomes.filter((o) => data.rows.some((r) => r.outcomes.some((x) => x.id === o.id)));
  return <div className="grid gap-3 sm:grid-cols-3">
    <label className="block text-sm">الدرس<select aria-label="بحث البنك حسب الدرس" value={lessonId} onChange={(e) => onChange({ lessonId: e.target.value })} className={`${inp} mt-1`}><option value="">كل الدروس</option>{lessons.map((l) => <option key={l.id} value={l.id}>{short(l.title, 60)}</option>)}</select></label>
    <label className="block text-sm">الناتج<select aria-label="بحث البنك حسب الناتج" value={outcomeId} onChange={(e) => onChange({ outcomeId: e.target.value })} className={`${inp} mt-1`}><option value="">كل النواتج</option>{outcomes.map((o) => <option key={o.id} value={o.id}>{o.number} — {short(o.text, 60)}</option>)}</select></label>
    <label className="block text-sm">نص السؤال<input aria-label="بحث البنك في نص السؤال" value={text} onChange={(e) => onChange({ text: e.target.value })} placeholder="كلمة من السؤال" className={`${inp} mt-1`} /></label>
  </div>;
}

function BankCard({ q, data, children }: { q: BankQuestion; data: BankData; children?: React.ReactNode }) {
  const lesson = (id: string) => data.lessons.find((l) => l.id === id)?.title ?? '';
  const outcome = (id: string) => data.outcomes.find((o) => o.id === id);
  return <li data-testid="bank-question" className="rounded-xl border border-border bg-card p-3 text-sm leading-7">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3"><p className="min-w-0 whitespace-pre-wrap">{q.text}</p><b className="tabular-nums">{formatMarks(Math.round(q.marks * 100))} د</b></div>
    <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground"><span>{qtypeLabel(q.qtype)}</span><span>{gradeName(q.grade)}</span><span>{yearLabel(q.academic_year)}</span><span>صاحب السؤال: {q.owner_name || '—'}</span>{q.version > 1 && <span>النسخة {ar(q.version)}</span>}</p>
    {(() => { const st = data.stats.get(q.root_id); const label = difficultyLabel(st?.rate ?? null); const alert = label === 'صعب جدًا' || label === 'سهل جدًا'; return <p data-testid="bank-stat" className="mt-1 flex flex-wrap items-center gap-x-3 text-xs"><span>استُخدم في {ar(st?.uses ?? 0)} اختبار</span><span>{st?.rate == null ? 'نسبة الإجابة الصحيحة: لم تُقَس بعد' : `نسبة الإجابة الصحيحة: ${ar(st.rate)}٪ من ${ar(st.answers)} إجابة`}</span>{alert && <span role="alert" className="rounded-full border border-gold bg-gold/20 px-2 py-0.5 font-bold">{label}</span>}</p>; })()}
    <p className="mt-1 text-xs"><b>الدرس: </b>{q.lessons.map(lesson).filter(Boolean).join('، ') || '—'}</p>
    <p className="text-xs"><b>الناتج: </b>{q.outcomes.map((o) => { const x = outcome(o.id); return x ? `${x.number} — ${short(x.text, 60)}${o.prior ? ' (الصف السابق)' : ''}` : ''; }).filter(Boolean).join(' · ') || '—'}</p>
    {children && <div className="mt-2 flex flex-wrap gap-2">{children}</div>}
  </li>;
}

/** اختيار أسئلة من البنك عند إنشاء الاختبار: بحث حسب الدرس أو الناتج، والسؤال ينتقل معه ربطه. */
export function BankPicker({ listId, grade, used, eligible, onAdd, onClose }: { listId: string; grade: number; used: ReadonlySet<string>; eligible: ReadonlySet<string>; onAdd: (q: BankQuestion) => void; onClose: () => void }) {
  const [data, setData] = useState<BankData | null>(null);
  const [failed, setFailed] = useState(false);
  const [f, setF] = useState({ lessonId: '', outcomeId: '', text: '' });
  useEffect(() => { let live = true; void loadBank(listId, grade).then((d) => { if (!live) return; if (d) setData(d); else setFailed(true); }); return () => { live = false; }; }, [listId, grade]);
  const shown = useMemo(() => (data ? filterBank(data.rows, f) : []), [data, f]);
  return <div role="dialog" aria-modal="true" aria-label="إضافة أسئلة من البنك" className="fixed inset-0 z-50 overflow-auto bg-foreground/40 p-3 sm:p-8">
    <div className="mx-auto max-w-4xl space-y-3 rounded-2xl border border-border bg-background p-4 sm:p-5" dir="rtl">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><h2 className="min-w-0 font-display text-lg font-bold">إضافة أسئلة من البنك — {gradeName(grade)}</h2><Button variant="ghost" size="icon" aria-label="إغلاق بنك الأسئلة" onClick={onClose}><X /></Button></div>
      {failed ? <p role="alert" className="text-sm text-destructive">تعذر تحميل بنك الأسئلة.</p> : !data ? <p role="status" className="text-sm">جارٍ تحميل بنك الأسئلة…</p> : !data.rows.length ? <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">لا توجد أسئلة في البنك لهذه المادة والصف بعد. تُحفظ الأسئلة المربوطة بنواتج في البنك تلقائيًا عند حفظ الاختبار.</p> : <>
        <Filters data={data} {...f} onChange={(p) => setF((x) => ({ ...x, ...p }))} />
        <p className="text-xs leading-6 text-muted-foreground">{ar(shown.length)} من {ar(data.rows.length)} سؤالًا. السؤال المضاف ينتقل معه ربطه بناتجه، ويُضاف درسه إلى دروس الاختبار.</p>
        <ul aria-label="أسئلة البنك" className="space-y-2">{shown.slice(0, 200).map((q) => <BankCard key={q.id} q={q} data={data}>{used.has(q.id) ? <span className="rounded-full bg-muted px-3 py-1 text-xs font-bold">أُضيف إلى الاختبار</span> : <><Button size="sm" disabled={q.outcomes.some((o) => !eligible.has(keyOf(o.id, o.prior)))} onClick={() => onAdd(q)}><Plus />إضافة إلى الاختبار</Button>{q.outcomes.some((o) => !eligible.has(keyOf(o.id, o.prior))) && <span className="text-xs text-muted-foreground">بعض نواتج السؤال ليست متاحة لهذا الاختبار؛ راجع نوعه والدروس والنواتج الموقوفة.</span>}</>}</BankCard>)}</ul>
      </>}
    </div>
  </div>;
}

function EditDialog({ q, onClose, onSaved }: { q: BankQuestion; onClose: () => void; onSaved: () => void }) {
  const [text, setText] = useState(q.text);
  const [marks, setMarks] = useState(String(q.marks));
  const [qtype, setQtype] = useState(q.qtype);
  const [saving, setSaving] = useState(false);
  const cents = marksCents(marks);
  const save = async () => {
    if (!text.trim() || cents === null) return;
    setSaving(true);
    const { error } = await supabase.rpc('edit_bank_question', { _id: q.id, _text: text.trim(), _marks: cents / 100, _qtype: qtype });
    setSaving(false);
    if (error) { toast.error(arabicError(error.message, 'تعذر حفظ التعديل؛ لم يتغير شيء.')); return; }
    toast.success('حُفظ التعديل نسخة جديدة'); onSaved();
  };
  return <div role="dialog" aria-modal="true" aria-label="تعديل سؤال البنك" className="fixed inset-0 z-50 overflow-auto bg-foreground/40 p-3 sm:p-8">
    <div className="mx-auto max-w-2xl space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5" dir="rtl">
      <h2 className="font-display text-lg font-bold">تعديل سؤال البنك</h2>
      <p className="text-xs leading-6 text-muted-foreground">يُحفظ التعديل نسخة جديدة من السؤال. الاختبارات التي استخدمت النسخة السابقة ونتائجها تبقى كما هي.</p>
      <label className="block text-sm">نص السؤال<textarea aria-label="نص سؤال البنك" rows={4} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} className={`${inp} mt-1`} /></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">الدرجة<input aria-label="درجة سؤال البنك" inputMode="decimal" value={marks} onChange={(e) => setMarks(e.target.value)} className={`${inp} mt-1 tabular-nums`} /></label>
        <label className="block text-sm">نوع السؤال<select aria-label="نوع سؤال البنك" value={qtype} onChange={(e) => setQtype(e.target.value)} className={`${inp} mt-1`}><option value="">غير محدد</option>{QUESTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
      </div>
      <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={saving} onClick={onClose}>إلغاء</Button><Button disabled={saving || !text.trim() || cents === null} onClick={() => void save()}>{saving && <Loader2 className="animate-spin" />}حفظ نسخة جديدة</Button></div>
    </div>
  </div>;
}

/** بنك الأسئلة: مشترك لكل معلمي المادة؛ يعدّل السؤال صاحبه أو المدير والوكيل، وكل تعديل نسخة جديدة. */
export function QuestionBank() {
  const [ctx, setCtx] = useState<TestContext | null>(null);
  const [lists, setLists] = useState<List[]>([]);
  const [manager, setManager] = useState(false);
  const [failed, setFailed] = useState(false);
  const [listId, setListId] = useState('');
  const [grade, setGrade] = useState(0);
  const [data, setData] = useState<BankData | null>(null);
  const [dataFailed, setDataFailed] = useState(false);
  const [f, setF] = useState({ lessonId: '', outcomeId: '', text: '' });
  const [editing, setEditing] = useState<BankQuestion | null>(null);
  const [preview, setPreview] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);
  const run = useRef(0);

  useEffect(() => { void (async () => {
    const [c, l, m] = await Promise.all([supabase.rpc('diagnostic_test_context'), supabase.from('learning_outcome_lists').select('id,subject').not('approved_at', 'is', null).order('subject'), supabase.rpc('can_manage_learning_outcomes')]);
    const parsed = testContext.safeParse(c.data);
    if (c.error || l.error || !parsed.success) { setFailed(true); return; }
    setCtx(parsed.data); setManager(m.data === true);
    setLists((l.data ?? []).filter((x) => parsed.data.manage_all || parsed.data.scopes.some((s) => s.list_id === x.id)));
  })(); }, []);

  const reload = useCallback(async () => {
    const mine = ++run.current;
    if (!listId || !grade) { setData(null); return; }
    setDataFailed(false);
    const d = await loadBank(listId, grade);
    if (mine !== run.current) return;
    if (d) setData(d); else setDataFailed(true);
  }, [listId, grade]);
  useEffect(() => { setF({ lessonId: '', outcomeId: '', text: '' }); void reload(); }, [reload]);

  const ready = data?.key === `${listId}:${grade}` ? data : null;
  const shown = useMemo(() => (ready ? filterBank(ready.rows, f) : []), [ready, f]);
  const coverage = useMemo(() => (ready ? outcomeCoverage(ready.outcomes.filter((o) => o.active && o.grades.includes(grade)), ready.counts) : null), [ready, grade]);
  const subject = lists.find((l) => l.id === listId)?.subject ?? '';
  const exportRows = useMemo(() => (ready ? bankExportRows(shown, { subject, gradeName, lesson: (id) => ready.lessons.find((l) => l.id === id)?.title ?? '', outcome: (id) => ready.outcomes.find((o) => o.id === id)?.number ?? '' }) : []), [ready, shown, subject]);
  const filtered = !!(f.lessonId || f.outcomeId || f.text.trim());
  const fileName = `بنك الأسئلة - ${subject} - ${grade < 1 ? 'كل صفوف المادة' : gradeName(grade)}${filtered ? ' - جزء' : ''}`;
  const excel = () => {
    try {
      const ws = XLSX.utils.json_to_sheet(safeSpreadsheetRows(exportRows));
      const wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
      XLSX.utils.book_append_sheet(wb, ws, 'بنك الأسئلة'); XLSX.writeFile(wb, `${fileName}.xlsx`);
    } catch { toast.error('تعذر تصدير ملف Excel'); }
  };

  if (failed) return <p role="alert" className="py-6 text-sm text-destructive">تعذر تحميل بنك الأسئلة. حدّث الصفحة.</p>;
  if (!ctx) return <p role="status" className="py-6 text-sm">جارٍ تحميل بنك الأسئلة…</p>;
  return <section aria-label="بنك الأسئلة" dir="rtl" className="space-y-4">
    <div><h2 className="font-display text-xl font-bold">بنك الأسئلة</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">كل سؤال يُعتمد ربطه بناتج يُحفظ هنا تلقائيًا مع حفظ الاختبار. البنك مشترك لكل معلمي المادة، ويعدّل السؤال صاحبه أو الوكيل فقط، وكل تعديل يُحفظ نسخة جديدة. إغلاق العام الدراسي لا يحذف البنك ولا الاختبارات.</p></div>
    {!lists.length ? <p className="rounded-2xl border border-dashed border-border p-4 text-sm leading-7 text-muted-foreground">لا توجد قائمة نواتج تعلم معتمدة لمادتك بعد.</p> : <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
      <label className="block text-sm">المادة<select aria-label="مادة البنك" value={listId} onChange={(e) => setListId(e.target.value)} className={`${inp} mt-1`}><option value="">اختر المادة</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.subject}</option>)}</select></label>
      <label className="block text-sm">الصف<select aria-label="صف البنك" value={grade || ''} disabled={!listId} onChange={(e) => setGrade(Number(e.target.value))} className={`${inp} mt-1`}><option value="">اختر الصف</option><option value={-1}>كل صفوف المادة</option>{GRADES.map((g) => <option key={g} value={g}>{gradeName(g)}</option>)}</select></label>
    </div>}
    {listId && grade !== 0 && (dataFailed ? <p role="alert" className="text-sm text-destructive">تعذر تحميل أسئلة البنك. أعد اختيار الصف.</p> : !ready || !coverage ? <p role="status" className="text-sm">جارٍ تحميل أسئلة البنك…</p> : <>
      {grade > 0 && <div className="rounded-2xl border border-border bg-card p-4">
        <h3 className="font-bold">أسئلة البنك لكل ناتج — {gradeName(grade)}</h3>
        {!coverage.rows.length ? <p className="mt-2 text-sm leading-7 text-muted-foreground">لا توجد نواتج مربوطة بدروس هذا الصف بعد.</p> : <>
          {coverage.missing > 0 ? <p role="alert" data-testid="bank-missing" className="mt-2 flex items-start gap-2 rounded-xl border border-gold bg-gold/20 p-3 text-sm leading-7"><AlertTriangle className="mt-1 size-4 shrink-0" /><span>{ar(coverage.missing)} من {ar(coverage.rows.length)} نواتج ليس لها أسئلة في البنك.</span></p> : <p className="mt-2 text-sm text-muted-foreground">كل نواتج هذا الصف لها أسئلة في البنك.</p>}
          <div className="mt-2 max-h-80 overflow-auto"><table aria-label="عدد أسئلة البنك لكل ناتج" className="w-full border-collapse text-sm"><thead><tr>{['الناتج', 'عدد الأسئلة'].map((h) => <th key={h} scope="col" className="sticky top-0 border-b border-border bg-muted px-3 py-2 text-start font-bold">{h}</th>)}</tr></thead>
            <tbody>{coverage.rows.map((o) => <tr key={o.id} data-testid="bank-outcome" className={o.count ? '' : 'bg-gold/20'}><td className="border-b border-border px-3 py-2 leading-7"><button type="button" className="text-start hover:underline" onClick={() => setF((x) => ({ ...x, outcomeId: o.count ? o.id : '' }))}><b>{o.number}</b> — {o.text}</button></td><td className="w-28 border-b border-border px-3 py-2 font-bold tabular-nums">{o.count ? ar(o.count) : 'لا توجد أسئلة'}</td></tr>)}</tbody></table></div>
        </>}
      </div>}
      <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <h3 className="min-w-0 font-bold">الأسئلة ({ar(shown.length)} من {ar(ready.rows.length)})</h3>
          <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={!shown.length} onClick={excel}><FileSpreadsheet />تصدير Excel</Button><Button variant="outline" size="sm" disabled={!shown.length} onClick={() => setPreview(true)}><Printer />تصدير PDF</Button></div>
        </div>
        {ready.rows.length > 0 && <Filters data={ready} {...f} onChange={(p) => setF((x) => ({ ...x, ...p }))} />}
        <p className="text-xs leading-6 text-muted-foreground">التصدير يشمل الأسئلة المعروضة بعد البحث؛ اختر «كل صفوف المادة» وأزل البحث لتصدير بنك المادة كله.</p>
        {!ready.rows.length ? <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">لا توجد أسئلة في البنك لهذه المادة والصف بعد. تُحفظ الأسئلة المربوطة تلقائيًا عند حفظ الاختبار.</p> : !shown.length ? <p className="text-sm text-muted-foreground">لا توجد أسئلة تطابق البحث.</p> :
          <ul aria-label="أسئلة البنك" className="space-y-2">{shown.slice(0, 300).map((q) => <BankCard key={q.id} q={q} data={ready}>{(manager || q.owner_id === ctx.user_id) && <Button variant="outline" size="sm" onClick={() => setEditing(q)}><Pencil />تعديل</Button>}</BankCard>)}</ul>}
        {shown.length > 300 && <p className="text-xs text-muted-foreground">تظهر أول ٣٠٠ سؤال؛ استخدم البحث لتضييق القائمة. التصدير يشمل الكل.</p>}
      </div>
    </>)}
    {editing && <EditDialog q={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />}
    {preview && ready && <div role="dialog" aria-modal="true" aria-label="معاينة تصدير بنك الأسئلة" className="fixed inset-0 z-[100] overflow-auto bg-background p-4" dir="rtl">
      <div className="mb-4 flex flex-wrap gap-2"><Button variant="outline" onClick={() => setPreview(false)}>إغلاق المعاينة</Button><Button onClick={() => { if (printRef.current) void printPageWithOptions({ source: printRef.current, printCss: PRINT_CSS }).catch(() => toast.error('تعذر تجهيز الطباعة')); }}><Printer />طباعة / حفظ PDF</Button></div>
      <style>{PRINT_CSS}</style>
      <div className="overflow-auto"><div ref={printRef} className="qb-doc mx-auto w-[188mm] p-4">
        <PrintHeader />
        <h2>بنك الأسئلة — {subject}</h2>
        <p className="qb-sub">{grade < 1 ? 'كل صفوف المادة' : gradeName(grade)} · {ar(shown.length)} سؤالًا{filtered ? ' (جزء من البنك حسب البحث)' : ''}</p>
        <table><thead><tr>{['م', 'السؤال', 'الصف', 'النوع', 'الدرجة', 'الدرس', 'الناتج', 'صاحب السؤال', 'العام'].map((h) => <th key={h} style={h === 'السؤال' ? { width: '34%' } : undefined}>{h}</th>)}</tr></thead>
          <tbody>{exportRows.map((r) => <tr key={r['م']}><td>{ar(Number(r['م']))}</td><td className="qb-q">{r['السؤال']}</td><td>{r['الصف']}</td><td>{r['نوع السؤال']}</td><td>{formatMarks(Math.round(Number(r['الدرجة']) * 100))}</td><td>{r['الدرس']}</td><td>{r['الناتج']}</td><td>{r['صاحب السؤال']}</td><td>{r['العام الدراسي']}</td></tr>)}</tbody></table>
      </div></div>
    </div>}
  </section>;
}
