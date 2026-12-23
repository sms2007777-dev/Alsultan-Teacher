import { useCallback, useEffect, useMemo, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Check, Copy, FileUp, Library, Loader2, Pencil, Plus, Sparkles, Trash2, Undo2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { byUnit, loadTextbooks } from '@/components/textbook-lessons';
import { depthTone } from '@/components/outcome-journey';
import { BankPicker } from '@/components/question-bank';
import { DiagnosticApplication } from '@/components/diagnostic-application';
import { addFromBank } from '@/lib/question-bank';
import { extractTestQuestions, suggestQuestionOutcomes } from '@/lib/diagnostic-tests.functions';
import { reportPdfPages } from '@/lib/performance-reports';
import { depthLabel, gradeName, type SavedLesson } from '@/lib/textbook-lessons';
import { ACADEMIC_YEAR, QUESTION_TYPES, qtypeLabel, yearLabel, acceptHigh, autoLink, confidenceLabel, draftPayload, formatMarks, kindLabel, kindOf, linkKey, outcomeShares, pruneQuestions, scopeOptions, TEST_KINDS, testContext, testDetail, testProblems, totalCents, visibleOutcomes, type CatalogOutcome, type Suggestion, type TestContext, type TestDetail, type TestDraft, type TestQuestion, type VisibleOutcome } from '@/lib/diagnostic-tests';

type List = { id: string; subject: string };
type TestRow = { id: string; title: string; kind: string; occasion: string; list_id: string; grade: number; sections: string[]; status: string; version: number; created_by: string; academic_year: number; diagnostic_test_questions: { marks: number }[] };
type Catalog = { key: string; lessons: SavedLesson[]; links: { lesson_id: string; outcome_id: string }[]; outcomes: CatalogOutcome[] };
const inp = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm';
const ar = (n: number) => n.toLocaleString('ar-SA');
const arabicError = (message: string | undefined, fallback: string) => (message && /[\u0600-\u06FF]/.test(message) ? message : fallback);
const outcomeOption = (v: VisibleOutcome) => `${v.number} — ${v.text.length > 70 ? `${v.text.slice(0, 70)}…` : v.text} (${gradeName(v.grade)}${v.prior ? ' السابق' : ''}: ${depthLabel(v.depth)})`;
const emptyDraft = (): TestDraft => ({ id: null, version: 0, year: ACADEMIC_YEAR, title: '', kind: 'diagnostic', occasion: 'term_start', listId: '', grade: 0, sections: [], lessonIds: [], includePrior: false, questions: [] });

async function loadCatalog(listId: string, grade: number): Promise<Catalog | null> {
  const [books, outs] = await Promise.all([loadTextbooks(listId), supabase.from('learning_outcomes').select('id,number,text,learning_outcome_grades(grade,depth)').eq('list_id', listId).eq('active', true).order('sort').order('id').limit(2000)]);
  if (!books || outs.error) return null;
  const lessons = books.lessons.filter((l) => l.grade === grade && l.active);
  const links: Catalog['links'] = [];
  for (let from = 0; lessons.length; from += 1000) {
    const page = await supabase.from('learning_outcome_lessons').select('lesson_id,outcome_id').in('lesson_id', lessons.map((l) => l.id)).order('lesson_id').order('outcome_id').range(from, from + 999);
    if (page.error) return null;
    links.push(...(page.data ?? []));
    if ((page.data ?? []).length < 1000) break;
  }
  return { key: `${listId}:${grade}`, lessons, links, outcomes: (outs.data ?? []).map((o) => ({ id: o.id, number: o.number, text: o.text, grades: o.learning_outcome_grades })) };
}

async function imageDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

function DepthBadge({ outcome }: { outcome: VisibleOutcome }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold ${depthTone(outcome.depth)}`}>{gradeName(outcome.grade)}{outcome.prior ? ' (السابق)' : ''}: {depthLabel(outcome.depth)}</span>;
}

/** إنشاء اختبار: المعلم لمادته وفصوله، والمدير والوكيل ولجنة التحصيل لأي مادة وصف؛ الحفظ والاعتماد عبر قاعدة البيانات فقط. */
export function DiagnosticTests() {
  const [ctx, setCtx] = useState<TestContext | null>(null);
  const [lists, setLists] = useState<List[]>([]);
  const [tests, setTests] = useState<TestRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<TestDraft | null>(null);
  const [view, setView] = useState<TestDetail | null>(null);
  const [busy, setBusy] = useState('');
  const [year, setYear] = useState(ACADEMIC_YEAR);
  const [apply, setApply] = useState('');

  const load = useCallback(async () => {
    const [c, l, t] = await Promise.all([
      supabase.rpc('diagnostic_test_context'),
      supabase.from('learning_outcome_lists').select('id,subject').not('approved_at', 'is', null).order('subject'),
      (async () => {
        const rows: TestRow[] = [];
        for (let from = 0; ; from += 500) {
          const page = await supabase.from('diagnostic_tests').select('id,title,kind,occasion,list_id,grade,sections,status,version,created_by,academic_year,diagnostic_test_questions(marks)').order('updated_at', { ascending: false }).order('id').range(from, from + 499);
          if (page.error) return { data: rows, error: page.error };
          rows.push(...(page.data ?? []));
          if ((page.data ?? []).length < 500) return { data: rows, error: null };
        }
      })(),
    ]);
    const parsed = testContext.safeParse(c.data);
    if (c.error || l.error || t.error || !parsed.success) { setFailed(true); return; }
    setFailed(false); setCtx(parsed.data); setLists(l.data ?? []); setTests(t.data ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const options = useMemo(() => (ctx ? scopeOptions(ctx, lists) : null), [ctx, lists]);
  const subject = (id: string) => lists.find((l) => l.id === id)?.subject ?? 'مادة';
  const detail = async (id: string): Promise<TestDetail | null> => {
    const { data, error } = await supabase.rpc('diagnostic_test_detail', { _id: id });
    const parsed = testDetail.safeParse(data);
    if (error || !parsed.success) { toast.error(arabicError(error?.message, 'تعذر فتح الاختبار')); return null; }
    return parsed.data;
  };
  const open = async (id: string) => { setBusy(id); const d = await detail(id); setBusy(''); if (d) setView(d); };
  const edit = async (id: string) => {
    setBusy(id); const d = await detail(id); setBusy('');
    if (!d) return;
    setDraft({ id: d.test.id, version: d.test.version, year: d.test.academic_year, title: d.test.title, kind: d.test.kind, occasion: d.test.occasion, listId: d.test.list_id, grade: d.test.grade, sections: d.test.sections, lessonIds: d.lessons.map((x) => x.id), includePrior: d.test.include_previous,
      questions: d.questions.map((q) => ({ uid: q.id, text: q.text, marks: String(q.marks), qtype: q.qtype, bankId: q.bank_id, outcomes: q.outcomes.map((o) => linkKey(o.id, o.prior)) })) });
  };
  const remove = async (t: TestRow) => {
    if (!confirm(`حذف مسودة «${t.title}»؟`)) return;
    const { error } = await supabase.rpc('delete_diagnostic_test', { _id: t.id });
    if (error) { toast.error(arabicError(error.message, 'تعذر حذف الاختبار')); return; }
    toast.success('حُذفت المسودة'); await load();
  };
  const copy = async (t: TestRow) => {
    if (!confirm(`نسخ «${t.title}» (${yearLabel(t.academic_year)}) إلى عام ${yearLabel(ACADEMIC_YEAR)}؟ تُنسخ أسئلته مربوطة بنواتجها، ويبقى الاختبار الأصلي ونتائجه كما هي.`)) return;
    setBusy(t.id);
    const { data, error } = await supabase.rpc('copy_diagnostic_test', { _id: t.id, _year: ACADEMIC_YEAR });
    setBusy('');
    if (error) { toast.error(arabicError(error.message, 'تعذر نسخ الاختبار؛ لم يتغير شيء.')); return; }
    const r = data as { status?: string; lost_links?: number } | null;
    if (r?.status === 'approved') toast.success(`نُسخ الاختبار إلى عام ${yearLabel(ACADEMIC_YEAR)} معتمدًا وجاهزًا للتطبيق`);
    else toast.warning(r?.lost_links ? `نُسخ الاختبار مسودة: ${ar(r.lost_links)} من روابط النواتج تحتاج مراجعة (درس أو ناتج موقوف). احتُفظ بها كلها؛ راجعه ثم اعتمده.` : 'نُسخ الاختبار مسودة؛ راجعه ثم اعتمده.');
    setYear(ACADEMIC_YEAR); await load();
  };
  const reopen = async (t: TestRow) => {
    if (!confirm(`إعادة «${t.title}» إلى المسودة؟ لن يظهر للمعلم حتى يُعتمد من جديد.`)) return;
    const { error } = await supabase.rpc('reopen_diagnostic_test', { _id: t.id, _expected: t.version });
    if (error) { toast.error(arabicError(error.message, 'تعذر إعادة الاختبار إلى المسودة')); return; }
    toast.success('أُعيد الاختبار إلى المسودة'); await load();
  };

  if (failed) return <p role="alert" className="py-6 text-sm text-destructive">تعذر تحميل الاختبارات. حدّث الصفحة.</p>;
  if (!ctx || !options) return <p role="status" className="py-6 text-sm">جارٍ تحميل الاختبارات…</p>;
  if (apply) return <DiagnosticApplication testId={apply} onClose={() => { setApply(''); void load(); }} />;
  if (draft) return <TestEditor ctx={ctx} lists={lists} initial={draft} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); void load(); }} />;
  const canCreate = options.listIds.length > 0;
  const years = [...new Set([ACADEMIC_YEAR, ...tests.map((t) => t.academic_year)])].sort((a, b) => b - a);
  const shownTests = year ? tests.filter((t) => t.academic_year === year) : tests;
  return <section aria-label="إنشاء اختبار" dir="rtl" className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0"><h2 className="font-display text-xl font-bold">إنشاء اختبار</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">{ctx.manage_all ? 'تنشئ الاختبار لأي مادة وصف، ويظهر للمعلم المعني بعد اعتماده جاهزًا للتطبيق.' : 'تنشئ الاختبار لمادتك وفصولك، وترى اختباراتك والاختبارات المعتمدة لفصولك فقط.'}</p></div>
      <Button disabled={!canCreate} onClick={() => setDraft(emptyDraft())}><Plus />اختبار جديد</Button>
    </div>
    {!canCreate && <p className="rounded-2xl border border-dashed border-border p-4 text-sm leading-7 text-muted-foreground">{ctx.manage_all ? 'لا توجد قائمة نواتج تعلم معتمدة بعد. اعتمد قائمة المادة من «قائمة نواتج التعلم» ثم أضف دروس كتابها.' : 'لا توجد لمادتك قائمة نواتج تعلم معتمدة بعد، أو لم تُسند لك حصص في المنصة. راجع الوكيل.'}</p>}
    <label className="block text-sm sm:max-w-xs">العام الدراسي<select aria-label="العام الدراسي للاختبارات" value={year} onChange={(e) => setYear(Number(e.target.value))} className={`${inp} mt-1`}>{years.map((y) => <option key={y} value={y}>{yearLabel(y)}</option>)}<option value={0}>كل الأعوام</option></select></label>
    {!shownTests.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{tests.length ? 'لا توجد اختبارات في هذا العام؛ اختر عامًا سابقًا لنسخ اختباراته.' : 'لا توجد اختبارات بعد.'}</p> : <ul aria-label="قائمة الاختبارات" className="grid gap-3 sm:grid-cols-2">{shownTests.map((t) => {
      const mine = ctx.manage_all || t.created_by === ctx.user_id;
      return <li key={t.id} data-testid="test-card" className="rounded-2xl border border-border bg-card p-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2"><h3 className="min-w-0 font-bold leading-7">{t.title}</h3><span className={`rounded-full px-3 py-1 text-xs font-bold ${t.status === 'approved' ? 'bg-primary/10 text-primary' : 'bg-muted'}`}>{t.status === 'approved' ? 'معتمد' : 'مسودة'}</span></div>
        <p className="mt-1 text-sm text-muted-foreground">{kindLabel(t.kind, t.occasion)} · {yearLabel(t.academic_year)}</p>
        <p className="mt-2 text-sm leading-7">{subject(t.list_id)} · {gradeName(t.grade)} · الفصول: {t.sections.join('، ')}</p>
        <p className="text-sm text-muted-foreground">{ar(t.diagnostic_test_questions.length)} أسئلة · {formatMarks(Math.round(t.diagnostic_test_questions.reduce((s, q) => s + Number(q.marks), 0) * 100))} درجة</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={busy === t.id} onClick={() => void open(t.id)}>{busy === t.id && <Loader2 className="animate-spin" />}فتح</Button>
          {t.status === 'approved' && <Button size="sm" onClick={() => setApply(t.id)}>تطبيق ورصد النتائج</Button>}
          {mine && t.status === 'draft' && <Button variant="outline" size="sm" disabled={busy === t.id} onClick={() => void edit(t.id)}><Pencil />تعديل</Button>}
          {mine && t.status === 'draft' && <Button variant="ghost" size="sm" onClick={() => void remove(t)}><Trash2 />حذف</Button>}
          {mine && t.status === 'approved' && <Button variant="ghost" size="sm" onClick={() => void reopen(t)}><Undo2 />إعادة إلى المسودة</Button>}
          <Button variant="outline" size="sm" disabled={busy === t.id} onClick={() => void copy(t)}><Copy />{t.academic_year === ACADEMIC_YEAR ? 'نسخ' : `نسخ إلى عام ${yearLabel(ACADEMIC_YEAR)}`}</Button>
        </div>
      </li>;
    })}</ul>}
    {view && <TestView detail={view} onClose={() => setView(null)} />}
  </section>;
}

function TestView({ detail, onClose }: { detail: TestDetail; onClose: () => void }) {
  const { test } = detail;
  const shares = outcomeShares(detail.questions.map((q) => ({ marks: String(q.marks), outcomes: q.outcomes.map((o) => linkKey(o.id, o.prior)) })));
  const rows = detail.outcomes.flatMap((o) => [{ o, prior: false, depth: o.depth, grade: test.grade }, { o, prior: true, depth: o.prior_depth, grade: test.grade - 1 }]).filter((r) => !r.prior || shares.has(linkKey(r.o.id, true)));
  const label = (id: string, prior: boolean) => { const o = detail.outcomes.find((x) => x.id === id); return o ? `${o.number}${prior ? ' (الصف السابق)' : ''}` : '—'; };
  return <div role="dialog" aria-modal="true" aria-label="عرض الاختبار" className="fixed inset-0 z-50 overflow-auto bg-foreground/40 p-3 sm:p-8">
    <div className="mx-auto max-w-4xl rounded-2xl border border-border bg-card p-4 sm:p-5" dir="rtl">
      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3"><div className="min-w-0"><h2 className="font-display text-lg font-bold">{test.title}</h2><p className="mt-1 text-sm text-muted-foreground">{kindLabel(test.kind, test.occasion)} · {yearLabel(test.academic_year)} · {test.subject} · {gradeName(test.grade)} · الفصول: {test.sections.join('، ')} · {test.status === 'approved' ? 'معتمد وجاهز للتطبيق' : 'مسودة'}</p>{detail.teachers.length > 0 && <p className="mt-1 text-sm">المعلم المعني: {detail.teachers.join('، ')}</p>}</div><Button variant="ghost" size="icon" aria-label="إغلاق عرض الاختبار" onClick={onClose}><X /></Button></div>
      <h3 className="mt-4 font-bold">الدروس التي يغطيها</h3>
      <ul className="mt-1 list-disc space-y-1 ps-5 text-sm leading-7">{detail.lessons.map((l) => <li key={l.id}>{l.title}{l.unit && <span className="text-muted-foreground"> — {l.unit}</span>}</li>)}</ul>
      <h3 className="mt-4 font-bold">النواتج ونصيبها من الدرجات</h3>
      <div className="mt-2 overflow-x-auto"><table aria-label="نواتج الاختبار" className="w-full border-collapse text-sm"><thead><tr>{['الناتج', 'الصف ومستوى العمق', 'الدرجة'].map((h) => <th key={h} scope="col" className="border-b border-border bg-muted/60 px-3 py-2 text-start font-bold">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={linkKey(r.o.id, r.prior)}><td className="min-w-56 border-b border-border px-3 py-2 leading-7"><b>{r.o.number}</b> — {r.o.text}</td><td className="border-b border-border px-3 py-2"><span className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold ${depthTone(r.depth)}`}>{gradeName(r.grade)}{r.prior ? ' (السابق)' : ''}: {depthLabel(r.depth)}</span></td><td className="border-b border-border px-3 py-2 font-bold tabular-nums">{formatMarks(shares.get(linkKey(r.o.id, r.prior)) ?? 0)}</td></tr>)}</tbody></table></div>
      <h3 className="mt-4 font-bold">الأسئلة ({ar(detail.questions.length)}) — المجموع {formatMarks(Math.round(detail.questions.reduce((s, q) => s + q.marks, 0) * 100))} درجة</h3>
      <ol className="mt-2 space-y-2">{detail.questions.map((q, i) => <li key={q.id} className="rounded-xl border border-border p-3 text-sm leading-7"><div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3"><p className="min-w-0 whitespace-pre-wrap"><b>{ar(i + 1)}. </b>{q.text}</p><b className="tabular-nums">{formatMarks(Math.round(q.marks * 100))} د</b></div><p className="mt-1 text-xs text-muted-foreground">{qtypeLabel(q.qtype)} · {q.outcomes.length ? `النواتج: ${q.outcomes.map((o) => label(o.id, o.prior)).join('، ')}` : 'غير مربوط بناتج'}</p></li>)}</ol>
    </div>
  </div>;
}

function TestEditor({ ctx, lists, initial, onClose, onSaved }: { ctx: TestContext; lists: List[]; initial: TestDraft; onClose: () => void; onSaved: () => void }) {
  const extract = useServerFn(extractTestQuestions);
  const suggest = useServerFn(suggestQuestionOutcomes);
  const options = useMemo(() => scopeOptions(ctx, lists), [ctx, lists]);
  const [d, setD] = useState<TestDraft>(initial);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [suggestions, setSuggestions] = useState<Record<string, Suggestion>>({});
  const [busy, setBusy] = useState('');
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState(false);
  const patch = (p: Partial<TestDraft>) => setD((x) => ({ ...x, ...p }));

  useEffect(() => {
    if (!d.listId || !d.grade) { setCatalog(null); return; }
    let live = true;
    setCatalogFailed(false);
    void loadCatalog(d.listId, d.grade).then((c) => { if (!live) return; if (c) setCatalog(c); else setCatalogFailed(true); });
    return () => { live = false; };
  }, [d.listId, d.grade]);

  const ready = catalog?.key === `${d.listId}:${d.grade}` ? catalog : null;
  const visible = useMemo(() => (ready ? visibleOutcomes({ grade: d.grade, kind: d.kind, includePrior: d.includePrior, lessonIds: d.lessonIds, lessons: ready.lessons, links: ready.links, outcomes: ready.outcomes }) : []), [ready, d.grade, d.kind, d.includePrior, d.lessonIds]);
  // تغيير الدروس أو النوع أو الصف يُبقي للأسئلة روابط النواتج الظاهرة فقط، ثم يربط مباشرة عند ناتج واحد.
  useEffect(() => {
    if (!ready) return;
    const known = new Set(ready.lessons.map((l) => l.id));
    const keys = new Set(visible.map((v) => v.key));
    setD((x) => {
      const lessonIds = x.lessonIds.every((id) => known.has(id)) ? x.lessonIds : x.lessonIds.filter((id) => known.has(id));
      const pruned = pruneQuestions(x.questions, visible);
      const questions = autoLink(pruned, visible);
      const same = questions.length === x.questions.length && questions.every((q, i) => q === x.questions[i]);
      return lessonIds === x.lessonIds && same ? x : { ...x, lessonIds, questions };
    });
    setSuggestions((s) => (Object.values(s).every((v) => keys.has(v.key)) ? s : Object.fromEntries(Object.entries(s).filter(([, v]) => keys.has(v.key)))));
  }, [ready, visible]);

  const shares = useMemo(() => outcomeShares(d.questions), [d.questions]);
  const problems = testProblems(d, visible, false);
  const approveProblems = testProblems(d, visible, true);
  const pending = Object.keys(suggestions).filter((uid) => d.questions.some((q) => q.uid === uid));
  const high = pending.filter((uid) => suggestions[uid]?.confidence === 'high').length;
  const kind = kindOf(d.kind);
  const sections = options.sections(d.listId, d.grade);
  const setQ = (uid: string, p: Partial<TestQuestion>) => setD((x) => ({ ...x, questions: x.questions.map((q) => (q.uid === uid ? { ...q, ...p } : q)) }));
  const dropSuggestion = (uid: string) => setSuggestions((s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== uid)));
  const link = (q: TestQuestion, key: string, replace?: string) => { setQ(q.uid, { outcomes: [...new Set(replace ? q.outcomes.map((k) => (k === replace ? key : k)) : [...q.outcomes, key])] }); };
  const addQuestions = (rows: { text: string; marks: string }[]) => {
    const added = rows.map((r) => ({ uid: crypto.randomUUID(), text: r.text, marks: r.marks, qtype: '', bankId: null, outcomes: [] }));
    setD((x) => ({ ...x, questions: autoLink([...x.questions, ...added], visible) }));
    return added;
  };

  const runSuggest = async (targets: TestQuestion[]) => {
    const list = targets.filter((q) => q.text.trim() && !q.outcomes.length).slice(0, 60);
    if (!d.lessonIds.length || !visible.length) { toast.error('اختر دروس الاختبار المرتبطة بنواتج أولًا'); return; }
    if (!list.length) { toast.info('لا توجد أسئلة غير مربوطة لاقتراح نواتج لها'); return; }
    setBusy('جارٍ اقتراح النواتج…');
    try {
      const r = await suggest({ data: { listId: d.listId, grade: d.grade, kind: d.kind as 'diagnostic' | 'judgment' | 'remeasure', includePrior: (d.kind === 'diagnostic' || d.kind === 'remeasure') && d.includePrior, lessonIds: d.lessonIds, questions: list.map((q) => ({ text: q.text.trim().slice(0, 4000), marks: q.marks.slice(0, 10) })) } });
      if (r.error) throw new Error(r.error);
      const keys = new Set(visible.map((v) => v.key));
      const got = r.items.filter((it) => keys.has(it.key));
      setSuggestions((s) => ({ ...s, ...Object.fromEntries(got.flatMap((it) => { const q = list[it.index]; return q ? [[q.uid, { key: it.key, confidence: it.confidence }]] : []; })) }));
      toast.success(got.length ? `اقتُرح ناتج لـ ${ar(got.length)} من ${ar(list.length)} أسئلة؛ راجعها ثم اعتمدها` : 'لم يُعثر على ناتج مناسب؛ اربط الأسئلة يدويًا');
    } catch (e) { toast.error(e instanceof Error && /[\u0600-\u06FF]/.test(e.message) ? e.message : 'تعذر اقتراح النواتج'); }
    finally { setBusy(''); }
  };

  const readPaper = async (file: File) => {
    const pdf = file.type === 'application/pdf';
    if (!pdf && !file.type.startsWith('image/')) { toast.error('ارفع ملف PDF أو صورة'); return; }
    setBusy('جارٍ تجهيز ورقة الأسئلة…');
    try {
      const pages = pdf ? await reportPdfPages(file, 1.4) : [await imageDataUrl(file)];
      const rows: { text: string; marks: string }[] = [];
      for (let i = 0; i < pages.length; i += 4) {
        setBusy(`قراءة الصفحات ${ar(i + 1)}–${ar(Math.min(i + 4, pages.length))} من ${ar(pages.length)}…`);
        const r = await extract({ data: { images: pages.slice(i, i + 4) } });
        if (r.error) throw new Error(r.error);
        rows.push(...r.rows.filter((x) => x.text.trim()));
      }
      if (!rows.length) throw new Error('لم تظهر أسئلة قابلة للاستخراج في الملف.');
      const added = addQuestions(rows.slice(0, 200));
      toast.success(`استُخرج ${ar(added.length)} سؤالًا؛ راجع النصوص والدرجات`);
      setBusy('');
      if (visible.filter((v) => !v.prior).length !== 1 && visible.length) await runSuggest(added);
    } catch (e) { toast.error(e instanceof Error && /[\u0600-\u06FF]/.test(e.message) ? e.message : 'تعذر قراءة ورقة الأسئلة'); }
    finally { setBusy(''); }
  };

  const save = async (approve: boolean) => {
    if ((approve ? approveProblems : problems).length) return;
    if (approve && !confirm('اعتماد الاختبار؟ يظهر للمعلم المعني جاهزًا للتطبيق ولا يُعدَّل إلا بعد إعادته إلى المسودة.')) return;
    setSaving(true);
    const { error } = await supabase.rpc('save_diagnostic_test', { _id: d.id as string, _expected: d.version, _data: draftPayload(d), _approve: approve });
    setSaving(false);
    if (error) { toast.error(arabicError(error.message, 'تعذر حفظ الاختبار؛ لم يتغير شيء.')); return; }
    toast.success(approve ? 'اعتُمد الاختبار' : 'حُفظت المسودة');
    onSaved();
  };

  return <section aria-label="محرر الاختبار" dir="rtl" className="space-y-4">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><h2 className="min-w-0 font-display text-xl font-bold">{d.id ? 'تعديل الاختبار' : 'اختبار جديد'}</h2><Button variant="outline" size="sm" disabled={saving} onClick={() => { if (confirm('إغلاق المحرر؟ التعديلات غير المحفوظة تُفقد.')) onClose(); }}>إغلاق</Button></div>

    <div className="rounded-2xl border border-border bg-card p-4">
      <h3 className="font-bold">١. بيانات الاختبار</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm sm:col-span-2">عنوان الاختبار<input aria-label="عنوان الاختبار" value={d.title} maxLength={200} onChange={(e) => patch({ title: e.target.value })} placeholder="مثل: اختبار تشخيصي — وحدة المادة" className={`${inp} mt-1`} /></label>
        <label className="block text-sm">العام الدراسي<select aria-label="عام الاختبار" value={d.year} onChange={(e) => patch({ year: Number(e.target.value) })} className={`${inp} mt-1`}>{[...new Set([d.year, ACADEMIC_YEAR, ACADEMIC_YEAR - 1, ACADEMIC_YEAR - 2, ACADEMIC_YEAR - 3])].sort((a, b) => b - a).map((y) => <option key={y} value={y}>{yearLabel(y)}</option>)}</select></label>
        <label className="block text-sm">نوع الاختبار<select aria-label="نوع الاختبار" value={d.kind} onChange={(e) => patch({ kind: e.target.value, occasion: kindOf(e.target.value)?.occasions[0]?.value ?? '' })} className={`${inp} mt-1`}>{TEST_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label} ({k.hint})</option>)}</select></label>
        {kind && kind.occasions.length > 0 && <label className="block text-sm">التوقيت<select aria-label="توقيت الاختبار" value={d.occasion} onChange={(e) => patch({ occasion: e.target.value })} className={`${inp} mt-1`}>{kind.occasions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
        <label className="block text-sm">المادة<select aria-label="مادة الاختبار" value={d.listId} onChange={(e) => patch({ listId: e.target.value, grade: 0, sections: [], lessonIds: [] })} className={`${inp} mt-1`}><option value="">اختر المادة</option>{options.listIds.map((id) => <option key={id} value={id}>{lists.find((l) => l.id === id)?.subject}</option>)}</select></label>
        <label className="block text-sm">الصف<select aria-label="صف الاختبار" value={d.grade || ''} disabled={!d.listId} onChange={(e) => patch({ grade: Number(e.target.value), sections: [], lessonIds: [] })} className={`${inp} mt-1`}><option value="">اختر الصف</option>{options.grades(d.listId).map((g) => <option key={g} value={g}>{gradeName(g)}</option>)}</select></label>
      </div>
      {d.grade > 0 && <fieldset className="mt-3"><legend className="text-sm">الفصول المستهدفة</legend><div className="mt-1 flex flex-wrap gap-2">{sections.map((s) => <label key={s} className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm font-bold ${d.sections.includes(s) ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background'}`}><input type="checkbox" className="sr-only" aria-label={`الفصل ${s}`} checked={d.sections.includes(s)} onChange={() => patch({ sections: d.sections.includes(s) ? d.sections.filter((x) => x !== s) : [...d.sections, s].sort() })} />{s}</label>)}{!sections.length && <span className="text-sm text-muted-foreground">لا توجد فصول لهذا الصف.</span>}</div></fieldset>}
      <p className="mt-3 text-xs leading-6 text-muted-foreground">الاختبار لمادة واحدة وصف واحد؛ تغيير المادة أو الصف يلغي الدروس المختارة وروابط الأسئلة بالنواتج.</p>
    </div>

    {d.grade > 0 && <div className="rounded-2xl border border-border bg-card p-4">
      <h3 className="font-bold">٢. الدروس التي يغطيها الاختبار — {gradeName(d.grade)}</h3>
      {catalogFailed ? <p role="alert" className="mt-2 text-sm text-destructive">تعذر تحميل دروس الكتاب. أعد اختيار الصف.</p> : !ready ? <p role="status" className="mt-2 text-sm">جارٍ تحميل دروس الكتاب…</p> : !ready.lessons.length ? <p className="mt-2 text-sm leading-7 text-muted-foreground">لا توجد دروس لهذه المادة في {gradeName(d.grade)} بعد. يضيفها المدير أو الوكيل من «دروس الكتب».</p> : <>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">{byUnit(ready.lessons).map((u, i) => <div key={`${u.unit}${i}`}><p className="text-xs font-bold text-muted-foreground">{u.unit || 'دروس بلا وحدة'}</p><ul className="mt-1 space-y-1">{u.lessons.map((l) => <li key={l.id}><label className="flex cursor-pointer items-start gap-2 text-sm leading-6"><input type="checkbox" className="mt-1.5 size-4 shrink-0" checked={d.lessonIds.includes(l.id)} onChange={() => patch({ lessonIds: d.lessonIds.includes(l.id) ? d.lessonIds.filter((x) => x !== l.id) : [...d.lessonIds, l.id] })} /><span>{l.title}</span></label></li>)}</ul></div>)}</div>
        {d.kind === 'diagnostic' && d.grade > 1 && <label className="mt-3 flex cursor-pointer items-start gap-2 border-t border-border pt-3 text-sm leading-6"><input type="checkbox" className="mt-1.5 size-4 shrink-0" checked={d.includePrior} onChange={(e) => patch({ includePrior: e.target.checked })} /><span>إضافة نواتج {gradeName(d.grade - 1)} المرتبطة بهذه الدروس، لمعرفة هل الخلل من الصف الذي قبله</span></label>}
      </>}
    </div>}

    {ready && d.lessonIds.length > 0 && <div className="rounded-2xl border border-border bg-card p-4">
      <h3 className="font-bold">٣. النواتج المرتبطة بالدروس المختارة ({ar(visible.length)})</h3>
      {!visible.length ? <p className="mt-2 text-sm leading-7 text-muted-foreground">الدروس المختارة غير مربوطة بنواتج بعد. يربطها المدير أو الوكيل من «قائمة نواتج التعلم».</p> : <div className="mt-2 overflow-x-auto"><table aria-label="النواتج الظاهرة للاختبار" className="w-full border-collapse text-sm"><thead><tr>{['الناتج', 'الصف ومستوى العمق', 'الدروس', 'نصيبه من الدرجات'].map((h) => <th key={h} scope="col" className="border-b border-border bg-muted/60 px-3 py-2 text-start font-bold">{h}</th>)}</tr></thead>
        <tbody>{visible.map((v) => <tr key={v.key} data-testid={`visible-${v.prior ? 'prior' : 'own'}`}><td className="min-w-56 border-b border-border px-3 py-2 leading-7"><b>{v.number}</b> — {v.text}</td><td className="border-b border-border px-3 py-2"><DepthBadge outcome={v} /></td><td className="min-w-32 border-b border-border px-3 py-2 text-xs leading-6 text-muted-foreground">{v.lessons.join('، ')}</td><td className="border-b border-border px-3 py-2 font-bold tabular-nums">{shares.has(v.key) ? formatMarks(shares.get(v.key) ?? 0) : <span className="font-normal text-muted-foreground">بلا سؤال</span>}</td></tr>)}</tbody></table></div>}
    </div>}

    {d.grade > 0 && <div className="rounded-2xl border border-border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <h3 className="min-w-0 font-bold">٤. الأسئلة ({ar(d.questions.length)}) — المجموع <span data-testid="test-total">{formatMarks(totalCents(d.questions))}</span> درجة</h3>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm" disabled={!!busy}><label className={busy ? 'pointer-events-none opacity-60' : 'cursor-pointer'}><FileUp />رفع ورقة الأسئلة<input type="file" hidden accept="application/pdf,image/*" disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void readPaper(f); }} /></label></Button>
          <Button variant="outline" size="sm" disabled={!!busy} onClick={() => void runSuggest(d.questions)}><Sparkles />اقتراح النواتج</Button>
        </div>
      </div>
      <p role="status" className="mt-2 text-xs leading-6 text-muted-foreground">{busy ? <span className="inline-flex items-center gap-2"><Loader2 className="size-3 animate-spin" />{busy}</span> : 'ارفع ورقة الأسئلة بملف PDF أو صورة لاستخراج الأسئلة ودرجاتها، أو اكتبها. درجة السؤال المربوط بأكثر من ناتج تُقسم بينها بالتساوي دون تكرار.'}</p>
      {pending.length > 0 && <div className="mt-3 grid gap-2 rounded-xl border border-border bg-muted p-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><span>{ar(pending.length)} اقتراحات بانتظار المراجعة: {ar(high)} عالية الثقة و{ar(pending.length - high)} منخفضة الثقة.</span><Button size="sm" disabled={!high} onClick={() => { const r = acceptHigh(d.questions, suggestions); patch({ questions: r.questions }); setSuggestions(r.suggestions); }}><Check />اعتماد الكل ({ar(high)})</Button></div>}

      <ol aria-label="أسئلة الاختبار" className="mt-3 space-y-3">{d.questions.map((q, i) => {
        const s = suggestions[q.uid];
        const free = visible.filter((v) => !q.outcomes.includes(v.key));
        return <li key={q.uid} data-testid="question" className="rounded-xl border border-border p-3">
          <div className="grid grid-cols-[minmax(0,1fr)_5rem_auto] items-start gap-2">
            <textarea aria-label={`نص السؤال ${i + 1}`} rows={2} maxLength={4000} value={q.text} onChange={(e) => setQ(q.uid, { text: e.target.value })} placeholder={`السؤال ${ar(i + 1)}`} className={inp} />
            <input aria-label={`درجة السؤال ${i + 1}`} inputMode="decimal" value={q.marks} onChange={(e) => setQ(q.uid, { marks: e.target.value })} placeholder="الدرجة" className={`${inp} text-center tabular-nums`} />
            <Button variant="ghost" size="icon" aria-label={`حذف السؤال ${i + 1}`} onClick={() => { patch({ questions: d.questions.filter((x) => x.uid !== q.uid) }); dropSuggestion(q.uid); }}><Trash2 /></Button>
          </div>
          <div className="mt-2 space-y-2">
            <div className="flex flex-wrap items-center gap-2"><select aria-label={`نوع السؤال ${i + 1}`} value={q.qtype} onChange={(e) => setQ(q.uid, { qtype: e.target.value })} className={`${inp} sm:w-56`}><option value="">نوع السؤال: غير محدد</option>{QUESTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>{q.bankId && <span className="rounded-full bg-muted px-3 py-1 text-xs font-bold">من بنك الأسئلة</span>}</div>
            {q.outcomes.map((k, n) => <div key={k} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <select aria-label={`ناتج السؤال ${i + 1} رقم ${n + 1}`} value={k} onChange={(e) => link(q, e.target.value, k)} className={inp}>{visible.filter((v) => v.key === k || !q.outcomes.includes(v.key)).map((v) => <option key={v.key} value={v.key}>{outcomeOption(v)}</option>)}</select>
              <Button variant="ghost" size="icon" aria-label={`إزالة ربط السؤال ${i + 1} رقم ${n + 1}`} onClick={() => setQ(q.uid, { outcomes: q.outcomes.filter((x) => x !== k) })}><X /></Button>
            </div>)}
            {s && <div data-testid="suggestion" data-confidence={s.confidence} className={`grid gap-2 rounded-lg border p-2 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-center ${s.confidence === 'low' ? 'border-gold bg-gold/20' : 'border-primary/30 bg-primary/5'}`}>
              <span className="text-xs font-bold">مقترح · {confidenceLabel(s.confidence)}</span>
              <select aria-label={`الناتج المقترح للسؤال ${i + 1}`} value={s.key} onChange={(e) => { link(q, e.target.value); dropSuggestion(q.uid); }} className={inp}>{visible.filter((v) => v.key === s.key || !q.outcomes.includes(v.key)).map((v) => <option key={v.key} value={v.key}>{outcomeOption(v)}</option>)}</select>
              <span className="flex gap-2"><Button size="sm" aria-label={`اعتماد اقتراح السؤال ${i + 1}`} onClick={() => { link(q, s.key); dropSuggestion(q.uid); }}><Check />اعتماد</Button><Button size="sm" variant="ghost" aria-label={`تجاهل اقتراح السؤال ${i + 1}`} onClick={() => dropSuggestion(q.uid)}>تجاهل</Button></span>
            </div>}
            {free.length > 0 && <select aria-label={`ربط السؤال ${i + 1} بناتج`} value="" onChange={(e) => { if (e.target.value) { link(q, e.target.value); dropSuggestion(q.uid); } }} className={`${inp} ${q.outcomes.length ? '' : 'border-destructive/50'}`}><option value="">{q.outcomes.length ? 'ربط بناتج إضافي…' : 'اربط السؤال بناتج…'}</option>{free.map((v) => <option key={v.key} value={v.key}>{outcomeOption(v)}</option>)}</select>}
            {!visible.length && <p className="text-xs text-muted-foreground">اختر دروس الاختبار لتظهر نواتجها هنا.</p>}
          </div>
        </li>;
      })}</ol>
      <div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => addQuestions([{ text: '', marks: '' }])}><Plus />إضافة سؤال</Button><Button variant="outline" size="sm" disabled={!ready} onClick={() => setPicker(true)}><Library />إضافة من بنك الأسئلة</Button></div>
      <p className="mt-2 text-xs leading-6 text-muted-foreground">عند حفظ الاختبار يُحفظ كل سؤال مربوط بناتج في بنك الأسئلة تلقائيًا مع مادته وصفه ودرسه وناتجه.</p>
      {picker && ready && <BankPicker listId={d.listId} grade={d.grade} eligible={new Set(visibleOutcomes({ grade: d.grade, kind: d.kind, includePrior: d.kind === 'diagnostic', lessonIds: ready.lessons.map((l) => l.id), lessons: ready.lessons, links: ready.links, outcomes: ready.outcomes }).map((o) => o.key))} used={new Set(d.questions.flatMap((q) => (q.bankId ? [q.bankId] : [])))} onClose={() => setPicker(false)} onAdd={(b) => { setD((x) => addFromBank(x, b, crypto.randomUUID(), new Set(ready.lessons.map((l) => l.id)))); toast.success('أُضيف السؤال مع ربطه'); }} />}
    </div>}

    {(problems.length > 0 || approveProblems.length > 0) && <ul aria-label="ما يمنع اعتماد الاختبار" className="list-disc space-y-1 rounded-2xl border border-border bg-card p-4 ps-9 text-sm text-destructive">{(problems.length ? problems : approveProblems).slice(0, 8).map((p) => <li key={p}>{p}</li>)}{!problems.length && <li className="list-none text-muted-foreground">يمكن حفظه مسودة الآن، ولا يُعتمد حتى تُعالج الملاحظات أعلاه.</li>}</ul>}
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="outline" disabled={saving || problems.length > 0} onClick={() => void save(false)}>حفظ كمسودة</Button>
      <Button disabled={saving || approveProblems.length > 0} onClick={() => void save(true)}>{saving && <Loader2 className="animate-spin" />}اعتماد الاختبار</Button>
    </div>
  </section>;
}
