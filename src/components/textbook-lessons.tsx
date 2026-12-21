import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { FileUp, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { extractTextbookLessons } from '@/lib/learning-outcomes.functions';
import { KNOWN_SUBJECTS, subjectKey } from '@/lib/learning-outcomes';
import { reportPdfPages } from '@/lib/performance-reports';
import { cleanLesson, diffLessons, GRADES, gradeName, lessonProblems, matchLessons, mergeLessonPages, type LessonRow, type SavedLesson } from '@/lib/textbook-lessons';

export type Book = { id: string; grade: number; version: number };
type List = { id: string; subject: string };
type EditRow = LessonRow & { uid: string };
const inp = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm';
const ar = (n: number) => n.toLocaleString('ar-SA');
const withUid = (rows: LessonRow[]): EditRow[] => rows.map((r) => ({ ...r, uid: crypto.randomUUID() }));
const NEW = 'new:';

/** كتب المادة ودروسها؛ الدروس الموقوفة تصل للمدير والوكيل فقط بحكم سياسات القراءة. */
export async function loadTextbooks(listId: string): Promise<{ books: Book[]; lessons: SavedLesson[] } | null> {
  const { data, error } = await supabase.from('textbook_books').select('id,grade,version,textbook_lessons(id,unit,title,sort,active)').eq('list_id', listId).order('grade');
  if (error) return null;
  const rows = data ?? [];
  return {
    books: rows.map(({ id, grade, version }) => ({ id, grade, version })),
    lessons: rows.flatMap((b) => b.textbook_lessons.map((l) => ({ ...l, grade: b.grade }))).sort((a, b) => a.grade - b.grade || a.sort - b.sort || a.id.localeCompare(b.id)),
  };
}

/** الدروس مجموعة حسب وحداتها بترتيب الكتاب. */
export function byUnit(lessons: SavedLesson[]): { unit: string; lessons: SavedLesson[] }[] {
  const out: { unit: string; lessons: SavedLesson[] }[] = [];
  for (const l of lessons) { const last = out.at(-1); if (last && last.unit === l.unit) last.lessons.push(l); else out.push({ unit: l.unit, lessons: [l] }); }
  return out;
}

/** دروس الكتب: قائمة وحدات ودروس لكل مادة وصف، تُرفع من فهرس الكتاب أو تُدخل يدويًا؛ الحفظ للمدير والوكيل فقط. */
export function TextbookLessons() {
  const extract = useServerFn(extractTextbookLessons);
  const [lists, setLists] = useState<List[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [selected, setSelected] = useState('');
  const [grade, setGrade] = useState<number>(4);
  const [books, setBooks] = useState<Book[]>([]);
  const [lessons, setLessons] = useState<SavedLesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState('');
  const [rows, setRows] = useState<EditRow[] | null>(null);
  const [saving, setSaving] = useState(false);
  const seq = useRef(0);

  const loadLists = useCallback(async () => {
    const [m, l] = await Promise.all([supabase.rpc('can_manage_learning_outcomes'), supabase.from('learning_outcome_lists').select('id,subject').order('subject')]);
    if (l.error) { setFailed(true); setLoading(false); return; }
    setCanManage(Boolean(m.data)); setLists(l.data ?? []); setLoading(false);
    setSelected((cur) => cur || l.data?.[0]?.id || '');
  }, []);
  useEffect(() => { void loadLists(); }, [loadLists]);

  const refresh = useCallback(async (listId: string) => {
    const mine = ++seq.current;
    if (!listId || listId.startsWith(NEW)) { setBooks([]); setLessons([]); return; }
    const r = await loadTextbooks(listId);
    if (mine !== seq.current) return;
    if (!r) { toast.error('تعذر تحميل دروس الكتب؛ حدّث الصفحة'); return; }
    setBooks(r.books); setLessons(r.lessons);
  }, []);
  useEffect(() => { void refresh(selected); }, [selected, refresh]);

  const extra = canManage ? KNOWN_SUBJECTS.filter((s) => !lists.some((l) => subjectKey(l.subject) === subjectKey(s))) : [];
  const inGrade = useMemo(() => lessons.filter((l) => l.grade === grade), [lessons, grade]);
  const active = inGrade.filter((l) => l.active);
  const stopped = inGrade.filter((l) => !l.active);
  const book = books.find((b) => b.grade === grade);
  const subjectName = selected.startsWith(NEW) ? selected.slice(NEW.length) : lists.find((l) => l.id === selected)?.subject ?? '';
  const problems = useMemo(() => (rows ? lessonProblems(rows) : []), [rows]);
  const diff = useMemo(() => (rows ? diffLessons(inGrade, rows) : null), [rows, inGrade]);

  const upload = async (file: File) => {
    if (file.type !== 'application/pdf') { toast.error('الملف يجب أن يكون PDF'); return; }
    setBusy('جارٍ تجهيز صفحات الفهرس…');
    try {
      const pages = await reportPdfPages(file, 1.4);
      const batches: LessonRow[][] = [];
      let lastUnit = '';
      for (let i = 0; i < pages.length; i += 4) {
        setBusy(`قراءة الصفحات ${ar(i + 1)}–${ar(Math.min(i + 4, pages.length))} من ${ar(pages.length)}…`);
        const result = await extract({ data: { images: pages.slice(i, i + 4), lastUnit } });
        if (result.error) throw new Error(result.error);
        batches.push(result.rows);
        lastUnit = mergeLessonPages(batches).at(-1)?.unit.slice(0, 200) ?? lastUnit;
      }
      const found = mergeLessonPages(batches);
      if (!found.length) throw new Error('لم تظهر دروس قابلة للاستخراج في الملف؛ لم يتغير شيء.');
      setRows(withUid(matchLessons(inGrade, found)));
    } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر قراءة الفهرس'); }
    finally { setBusy(''); }
  };

  const save = async () => {
    if (!rows || problems.length) return;
    setSaving(true);
    try {
      let listId = selected;
      if (selected.startsWith(NEW)) {
        const created = await supabase.from('learning_outcome_lists').insert({ subject: subjectName }).select('id,subject').single();
        if (created.error || !created.data) throw new Error('تعذر إنشاء المادة');
        listId = created.data.id;
      }
      const { data, error } = await supabase.rpc('save_textbook_lessons', { _list: listId, _grade: grade, _expected: book?.version ?? 0, _items: rows.map(cleanLesson) });
      if (error) throw new Error(/[\u0600-\u06FF]/.test(error.message) ? error.message : 'تعذر حفظ دروس الكتاب؛ لم يتغير شيء.');
      const r = (data ?? {}) as Record<string, number>;
      toast.success(`حُفظت دروس ${gradeName(grade)}: ${ar(r['added'] ?? 0)} جديدة، ${ar(r['deleted'] ?? 0)} محذوفة، ${ar(r['stopped'] ?? 0)} موقوفة`);
      setRows(null);
      if (listId !== selected) { await loadLists(); setSelected(listId); } else await refresh(listId);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر حفظ دروس الكتاب'); }
    finally { setSaving(false); }
  };
  const setRow = (uid: string, field: 'unit' | 'title', value: string) => setRows((rs) => rs?.map((r) => r.uid === uid ? { ...r, [field]: value } : r) ?? rs);

  if (loading) return <p role="status" className="py-6 text-sm">جارٍ تحميل دروس الكتب…</p>;
  if (failed) return <p role="alert" className="py-6 text-sm text-destructive">تعذر تحميل دروس الكتب. حدّث الصفحة.</p>;
  return <section aria-label="دروس الكتب" dir="rtl" className="space-y-4">
    <div><h2 className="font-display text-xl font-bold">دروس الكتب</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">وحدات كل كتاب ودروسه لكل مادة وصف، وتُربط بها نواتج التعلم من «قائمة نواتج التعلم». الإدخال والتعديل للمدير والوكيل فقط.</p></div>
    {!lists.length && !extra.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لم تُعتمد قائمة نواتج تعلم بعد.</p> : <div className="rounded-2xl border border-border bg-card p-4">
      <label className="block text-sm sm:max-w-xs">المادة<select aria-label="مادة الكتاب" value={selected} onChange={(e) => setSelected(e.target.value)} className={`${inp} mt-1`}>{lists.map((l) => <option key={l.id} value={l.id}>{l.subject}</option>)}{extra.map((s) => <option key={s} value={`${NEW}${s}`}>{s} (جديدة)</option>)}</select></label>
      <div role="tablist" aria-label="صف الكتاب" className="mt-3 flex flex-wrap gap-2">{GRADES.map((g) => { const n = lessons.filter((l) => l.grade === g && l.active).length; return <button key={g} type="button" role="tab" aria-selected={grade === g} onClick={() => setGrade(g)} className={`rounded-full border px-3 py-1.5 text-sm font-bold ${grade === g ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background'}`}>{gradeName(g)}{n > 0 && <span className="ms-1 tabular-nums opacity-80">({ar(n)})</span>}</button>; })}</div>
      {canManage && <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button asChild size="sm" disabled={!!busy || !selected}><label className={busy || !selected ? 'pointer-events-none opacity-60' : 'cursor-pointer'}>{busy ? <Loader2 className="animate-spin" /> : <FileUp />}رفع فهرس الكتاب PDF<input type="file" hidden accept="application/pdf" disabled={!!busy || !selected} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} /></label></Button>
        <Button variant="outline" size="sm" disabled={!!busy || !selected} onClick={() => setRows(withUid(active.length ? active.map(({ id, unit, title }) => ({ id, unit, title })) : [{ unit: '', title: '' }]))}><Pencil />{active.length ? 'تعديل الدروس يدويًا' : 'إدخال الدروس يدويًا'}</Button>
        <span role="status" className="text-xs text-muted-foreground">{busy || 'تُعرض دروس الفهرس للمراجعة أولًا، ولا يُحفظ شيء قبل الضغط على «حفظ دروس الكتاب».'}</span>
      </div>}
      <h3 data-testid="tb-count" className="mt-4 text-sm font-bold">{subjectName} — {gradeName(grade)}: {active.length ? `${ar(active.length)} درسًا في ${ar(byUnit(active).length)} وحدة` : 'لا توجد دروس بعد'}</h3>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">{byUnit(active).map((u, i) => <div key={`${u.unit}${i}`} className="rounded-xl border border-border p-3"><h4 className="text-sm font-bold">{u.unit || 'دروس بلا وحدة'}</h4><ol className="mt-2 list-decimal space-y-1 ps-5 text-sm leading-7">{u.lessons.map((l) => <li key={l.id}>{l.title}</li>)}</ol></div>)}</div>
      {canManage && stopped.length > 0 && <details className="mt-4 border-t border-border pt-3"><summary className="cursor-pointer text-sm font-bold">دروس موقوفة ({ar(stopped.length)})</summary><p className="my-2 text-xs text-muted-foreground">موقوفة لأنها مرتبطة ببيانات سابقة؛ لا تظهر للمعلمين ولا تُربط بجديد، وتبقى سجلاتها السابقة سليمة.</p><ul className="space-y-1 text-sm">{stopped.map((l) => <li key={l.id}>{l.unit ? `${l.unit} — ` : ''}{l.title}</li>)}</ul></details>}
    </div>}

    {rows && diff && <div role="dialog" aria-modal="true" aria-label="مراجعة دروس الكتاب" className="fixed inset-0 z-50 overflow-auto bg-foreground/40 p-3 sm:p-8">
      <div className="mx-auto max-w-4xl rounded-2xl border border-border bg-card p-4 sm:p-5" dir="rtl">
        <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><h2 className="min-w-0 font-display text-lg font-bold">مراجعة دروس الكتاب — {subjectName}، {gradeName(grade)}</h2><Button variant="ghost" size="icon" aria-label="إغلاق المراجعة" onClick={() => setRows(null)}><X /></Button></div>
        <div className="mb-3 flex flex-wrap gap-2 text-xs font-bold">
          <span data-testid="tb-added" className="rounded-full bg-primary/10 px-3 py-1 text-primary">جديدة {ar(diff.added.length)}</span>
          <span className="rounded-full bg-gold/20 px-3 py-1">معدلة {ar(diff.renamed.length)}</span>
          <span data-testid="tb-removed" className="rounded-full bg-destructive/10 px-3 py-1 text-destructive">محذوفة {ar(diff.removed.length)}</span>
          {diff.restored.length > 0 && <span className="rounded-full bg-muted px-3 py-1">يُعاد تفعيلها {ar(diff.restored.length)}</span>}
          <span className="rounded-full bg-muted px-3 py-1">دون تغيير {ar(diff.unchanged)}</span>
        </div>
        {diff.removed.length > 0 && <p className="mb-3 text-xs leading-6 text-muted-foreground">محذوفة: {diff.removed.map((l) => l.title).join('، ')}. الدرس المرتبط بناتج أو ببيانات سابقة لا يُحذف عند الحفظ، بل يُوقف فقط.</p>}
        <div className="max-h-[55vh] space-y-2 overflow-auto">{rows.map((r, i) => <div key={r.uid} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-border pb-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]">
          <input aria-label={`وحدة الدرس ${i + 1}`} value={r.unit} onChange={(e) => setRow(r.uid, 'unit', e.target.value)} placeholder="الوحدة" className={inp} />
          <Button className="sm:order-last" variant="ghost" size="icon" aria-label={`حذف الدرس ${i + 1}`} onClick={() => setRows((rs) => rs?.filter((x) => x.uid !== r.uid) ?? rs)}><Trash2 /></Button>
          <input aria-label={`عنوان الدرس ${i + 1}`} value={r.title} onChange={(e) => setRow(r.uid, 'title', e.target.value)} placeholder="عنوان الدرس" className={`${inp} col-span-2 sm:col-span-1`} />
        </div>)}</div>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setRows((rs) => rs ? [...rs, { uid: crypto.randomUUID(), unit: rs.at(-1)?.unit ?? '', title: '' }] : rs)}><Plus />إضافة درس</Button>
        {problems.length > 0 && <ul role="alert" className="mt-3 list-disc space-y-1 ps-5 text-sm text-destructive">{problems.slice(0, 6).map((p) => <li key={p}>{p}</li>)}{problems.length > 6 && <li>و{ar(problems.length - 6)} ملاحظات أخرى</li>}</ul>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" disabled={saving} onClick={() => setRows(null)}>إلغاء</Button>
          <Button disabled={saving || problems.length > 0} onClick={() => void save()}>{saving && <Loader2 className="animate-spin" />}حفظ دروس الكتاب ({ar(rows.length)} درسًا)</Button>
        </div>
      </div>
    </div>}
  </section>;
}
