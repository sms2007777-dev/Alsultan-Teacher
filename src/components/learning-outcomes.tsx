import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { FileText, FileUp, Loader2, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { extractLearningOutcomes } from '@/lib/learning-outcomes.functions';
import { reportPdfPages } from '@/lib/performance-reports';
import { openPreparedUrl } from '@/lib/print';
import { OutcomeJourney, depthTone } from '@/components/outcome-journey';
import { depthSummary } from '@/lib/textbook-lessons';
import { cleanOutcome, diffOutcomes, draftProblems, KNOWN_SUBJECTS, mergeExtracted, readOutcomeRows, subjectKey, type OutcomeRow, type SavedOutcome } from '@/lib/learning-outcomes';

type List = { id: string; subject: string; file_path: string | null; file_name: string | null; version: number; approved_at: string | null };
type Draft = { list_id: string; items: unknown; file_path: string | null; file_name: string | null; updated_at: string };
type ListOutcome = SavedOutcome & { list_id: string; updated_at: string; learning_outcome_grades: { grade: number; depth: string }[] };
type EditRow = OutcomeRow & { uid: string };
type Editor = { list: List; rows: EditRow[]; filePath: string | null; fileName: string | null; current: SavedOutcome[] };
const inp = 'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm';
const ar = (n: number) => n.toLocaleString('ar-SA');
const withUid = (rows: OutcomeRow[]): EditRow[] => rows.map((r) => ({ ...r, uid: crypto.randomUUID() }));

/** قائمة نواتج التعلم: قائمة معتمدة واحدة لكل مادة يقرؤها الجميع؛ الرفع والتعديل والاعتماد للمدير والوكيل فقط. */
export function LearningOutcomes() {
  const extract = useServerFn(extractLearningOutcomes);
  const [lists, setLists] = useState<List[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [selected, setSelected] = useState('');
  const [outcomes, setOutcomes] = useState<ListOutcome[]>([]);
  const [journey, setJourney] = useState<ListOutcome | null>(null);
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const [domain, setDomain] = useState('');
  const [subject, setSubject] = useState('');
  const [busy, setBusy] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const [m, l] = await Promise.all([supabase.rpc('can_manage_learning_outcomes'), supabase.from('learning_outcome_lists').select('id,subject,file_path,file_name,version,approved_at').order('subject')]);
    if (l.error) { setFailed(true); setLoading(false); return null; }
    const manage = Boolean(m.data);
    const d = manage ? await supabase.from('learning_outcome_drafts').select('list_id,items,file_path,file_name,updated_at') : { data: [] as Draft[] };
    setFailed(false); setCanManage(manage); setLists(l.data ?? []); setDrafts(d.data ?? []); setLoading(false);
    return l.data ?? [];
  }, []);
  useEffect(() => { void load().then((rows) => { if (rows?.length) setSelected((cur) => cur || (rows.find((r) => r.approved_at) ?? rows[0])!.id); }); }, [load]);

  const fetchOutcomes = async (listId: string): Promise<ListOutcome[] | null> => {
    const { data, error } = await supabase.from('learning_outcomes').select('id,list_id,number,text,domain,active,sort,updated_at,learning_outcome_grades(grade,depth)').eq('list_id', listId).order('sort').order('id').limit(2000);
    return error ? null : data ?? [];
  };
  useEffect(() => {
    if (!selected) { setOutcomes([]); return; }
    const mine = ++loadSeq.current;
    void fetchOutcomes(selected).then((rows) => { if (mine !== loadSeq.current) return; if (rows) setOutcomes(rows); else toast.error('تعذر تحميل نواتج المادة؛ حدّث الصفحة'); });
  }, [selected, lists, tick]);

  const list = lists.find((l) => l.id === selected);
  const draft = drafts.find((d) => d.list_id === selected);
  const active = outcomes.filter((o) => o.active);
  const stopped = outcomes.filter((o) => !o.active);
  const domains = [...new Set(active.map((o) => o.domain).filter(Boolean))];
  const shown = active.filter((o) => (!domain || o.domain === domain) && `${o.number} ${o.text} ${o.domain}`.includes(q.trim()));
  const openFile = (path: string) => void openPreparedUrl(async () => {
    const { data, error } = await supabase.storage.from('learning-outcomes').createSignedUrl(path, 600);
    if (error || !data) { toast.error('تعذر فتح ملف PDF'); return null; }
    return data.signedUrl;
  });

  const openEditor = async (l: List, rows: OutcomeRow[], filePath: string | null, fileName: string | null) => {
    const current = await fetchOutcomes(l.id);
    if (!current) { toast.error('تعذر تحميل القائمة الحالية للمقارنة'); return; }
    setEditor({ list: l, rows: withUid(rows), filePath, fileName, current });
  };

  const upload = async (file: File) => {
    const name = subject.trim().replace(/\s+/g, ' ');
    if (!name) { toast.error('اكتب اسم المادة أولًا'); return; }
    if (file.type !== 'application/pdf') { toast.error('الملف يجب أن يكون PDF'); return; }
    setBusy('جارٍ تجهيز صفحات الملف…');
    try {
      const pages = await reportPdfPages(file, 1.4);
      const batches: OutcomeRow[][] = [];
      let lastDomain = '';
      for (let i = 0; i < pages.length; i += 4) {
        setBusy(`قراءة الصفحات ${ar(i + 1)}–${ar(Math.min(i + 4, pages.length))} من ${ar(pages.length)}…`);
        const result = await extract({ data: { images: pages.slice(i, i + 4), lastDomain } });
        if (result.error) throw new Error(result.error);
        batches.push(result.rows);
        lastDomain = mergeExtracted(batches).at(-1)?.domain.slice(0, 200) ?? lastDomain;
      }
      const rows = mergeExtracted(batches);
      if (!rows.length) throw new Error('لم تظهر نواتج قابلة للاستخراج في الملف؛ لم يتغير شيء.');
      setBusy('جارٍ حفظ الملف والمسودة…');
      let target = lists.find((l) => subjectKey(l.subject) === subjectKey(name));
      if (!target) {
        const created = await supabase.from('learning_outcome_lists').insert({ subject: name }).select('id,subject,file_path,file_name,version,approved_at').single();
        if (created.error || !created.data) throw new Error('تعذر إنشاء قائمة المادة');
        target = created.data;
      }
      const path = `${target.id}/${crypto.randomUUID()}.pdf`;
      const up = await supabase.storage.from('learning-outcomes').upload(path, file, { contentType: 'application/pdf' });
      if (up.error) throw new Error('تعذر حفظ ملف PDF؛ لم تتغير القائمة.');
      const saved = await supabase.from('learning_outcome_drafts').upsert({ list_id: target.id, items: rows, file_path: path, file_name: file.name, updated_at: new Date().toISOString() });
      if (saved.error) throw new Error('تعذر حفظ المسودة؛ لم تتغير القائمة المعتمدة.');
      await load(); setSelected(target.id);
      await openEditor(target, rows, path, file.name);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر قراءة الملف'); }
    finally { setBusy(''); }
  };

  const problems = useMemo(() => (editor ? draftProblems(editor.rows) : []), [editor]);
  const diff = useMemo(() => (editor ? diffOutcomes(editor.current, editor.rows) : null), [editor]);
  const setRow = (uid: string, field: keyof OutcomeRow, value: string) => setEditor((e) => e ? { ...e, rows: e.rows.map((r) => r.uid === uid ? { ...r, [field]: value } : r) } : e);
  const cleanRows = (e: Editor) => e.rows.map(cleanOutcome);

  const saveDraft = async () => {
    if (!editor) return;
    setSaving(true);
    const { error } = await supabase.from('learning_outcome_drafts').upsert({ list_id: editor.list.id, items: cleanRows(editor), file_path: editor.filePath, file_name: editor.fileName, updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) { toast.error('تعذر حفظ المسودة'); return; }
    toast.success('حُفظت المسودة؛ القائمة المعتمدة لم تتغير بعد'); await load();
  };
  const approve = async () => {
    if (!editor || problems.length) return;
    setSaving(true);
    if (editor.filePath) {
      const kept = await supabase.from('learning_outcome_drafts').upsert({ list_id: editor.list.id, items: cleanRows(editor), file_path: editor.filePath, file_name: editor.fileName, updated_at: new Date().toISOString() });
      if (kept.error) { setSaving(false); toast.error('تعذر تجهيز الاعتماد؛ لم تتغير القائمة.'); return; }
    }
    const { data, error } = await supabase.rpc('approve_learning_outcomes', { _list: editor.list.id, _expected: editor.list.version, _items: cleanRows(editor) });
    setSaving(false);
    if (error) { toast.error(/[\u0600-\u06FF]/.test(error.message) ? error.message : 'تعذر اعتماد القائمة؛ لم يتغير شيء.'); return; }
    const r = (data ?? {}) as Record<string, number>;
    toast.success(`اعتُمدت القائمة: ${ar(r['added'] ?? 0)} جديدة، ${ar(r['changed'] ?? 0)} معدلة، ${ar(r['deleted'] ?? 0)} محذوفة، ${ar(r['stopped'] ?? 0)} موقوفة`);
    const id = editor.list.id; setEditor(null); await load(); setSelected(id);
  };
  const discard = async () => {
    if (!editor || !confirm('تجاهل هذه المسودة؟ القائمة المعتمدة تبقى كما هي.')) return;
    const { error } = await supabase.from('learning_outcome_drafts').delete().eq('list_id', editor.list.id);
    if (error) { toast.error('تعذر تجاهل المسودة'); return; }
    setEditor(null); await load();
  };

  if (loading) return <p role="status" className="py-6 text-sm">جارٍ تحميل نواتج التعلم…</p>;
  if (failed) return <p role="alert" className="py-6 text-sm text-destructive">تعذر تحميل نواتج التعلم. حدّث الصفحة.</p>;
  return <section aria-label="قائمة نواتج التعلم" dir="rtl" className="space-y-4">
    <div><h2 className="font-display text-xl font-bold">قائمة نواتج التعلم</h2><p className="mt-1 text-xs leading-6 text-muted-foreground">قائمة معتمدة واحدة لكل مادة يستخدمها جميع المعلمين والوكيل ولجنة التحصيل الدراسي. الرفع والتعديل والاعتماد للمدير والوكيل فقط.</p></div>

    {canManage && <div className="rounded-2xl border border-border bg-card p-4">
      <h3 className="font-bold">رفع ملف نواتج التعلم</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <label className="block text-sm">المادة<input list="lo-subjects" aria-label="اسم المادة" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="مثل: الرياضيات" className={`${inp} mt-1`} /><datalist id="lo-subjects">{[...new Set([...lists.map((l) => l.subject), ...KNOWN_SUBJECTS])].map((s) => <option key={s} value={s} />)}</datalist></label>
        <Button asChild disabled={!!busy}><label className={busy ? 'pointer-events-none opacity-60' : 'cursor-pointer'}>{busy ? <Loader2 className="animate-spin" /> : <FileUp />}رفع PDF واستخراج النواتج<input type="file" hidden accept="application/pdf" disabled={!!busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} /></label></Button>
      </div>
      <p role="status" className="mt-2 text-xs leading-6 text-muted-foreground">{busy || 'تُعرض النواتج المستخرجة للمراجعة والتعديل أولًا، ولا تتغير القائمة المعتمدة إلا بعد الاعتماد. رفع ملف لمادة لها قائمة يعرض الفروق قبل الاعتماد.'}</p>
    </div>}

    {!lists.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{canManage ? 'لا توجد قوائم بعد. ارفع ملف PDF لأول مادة.' : 'لم تُعتمد قائمة نواتج تعلم بعد.'}</p> : <div className="rounded-2xl border border-border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">المادة<select aria-label="مادة القائمة" value={selected} onChange={(e) => { setSelected(e.target.value); setDomain(''); }} className={`${inp} mt-1`}>{lists.map((l) => <option key={l.id} value={l.id}>{l.subject}{l.approved_at ? '' : ' (غير معتمدة)'}</option>)}</select></label>
        <label className="block text-sm">المجال<select aria-label="مجال الناتج" value={domain} onChange={(e) => setDomain(e.target.value)} className={`${inp} mt-1`}><option value="">كل المجالات</option>{domains.map((d) => <option key={d} value={d}>{d}</option>)}</select></label>
        <label className="block text-sm">بحث<span className="relative mt-1 block"><Search className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted-foreground" /><input aria-label="بحث في النواتج" value={q} onChange={(e) => setQ(e.target.value)} className={`${inp} ps-9`} /></span></label>
      </div>
      {list && <div className="mt-3 flex flex-wrap items-center gap-2">
        <span data-testid="lo-count" className="text-sm font-bold">{list.approved_at ? `${ar(active.length)} ناتجًا معتمدًا` : 'لم تُعتمد قائمة هذه المادة بعد'}</span>
        {list.file_path && <Button variant="outline" size="sm" onClick={() => openFile(list.file_path!)}><FileText />فتح ملف PDF الأصلي</Button>}
        {canManage && list.approved_at && !draft && <Button variant="outline" size="sm" onClick={() => void openEditor(list, active.map(({ number, text, domain: d }) => ({ number, text, domain: d })), null, null)}><Pencil />تعديل القائمة</Button>}
      </div>}
      {canManage && list && draft && <div className="mt-3 grid gap-2 border-s-4 border-gold bg-muted p-3 text-sm sm:flex sm:items-center sm:justify-between"><span>مسودة بانتظار الاعتماد{draft.file_name ? ` من الملف «${draft.file_name}»` : ''}؛ لا يراها غير المدير والوكيل.</span><Button size="sm" onClick={() => void openEditor(list, readOutcomeRows(draft.items), draft.file_path, draft.file_name)}>مراجعة المسودة والفروق</Button></div>}
      {list?.approved_at && <div className="mt-4 overflow-x-auto"><table aria-label="جدول نواتج التعلم" className="w-full border-collapse text-sm">
        <thead><tr>{['رقم الناتج', 'نص الناتج', 'المجال', 'الصفوف ومستوى العمق'].map((h) => <th key={h} scope="col" className="border-b border-border bg-muted/60 px-3 py-3 text-start font-bold">{h}</th>)}</tr></thead>
        <tbody>{shown.map((o) => <tr key={o.id}><td className="w-24 border-b border-border px-3 py-3 align-top font-bold tabular-nums">{o.number}</td><td className="min-w-64 border-b border-border px-3 py-3 align-top leading-7">{o.text}</td><td className="min-w-32 border-b border-border px-3 py-3 align-top text-muted-foreground">{o.domain || '—'}</td><td className="min-w-44 border-b border-border px-3 py-3 align-top"><button type="button" aria-label={`رحلة الناتج ${o.number}`} onClick={() => setJourney(o)} className="flex flex-wrap gap-1 text-start">{o.learning_outcome_grades.length ? depthSummary(o.learning_outcome_grades).map((d) => <span key={d.grade} className={`rounded-full px-2 py-0.5 text-xs font-bold ${depthTone(o.learning_outcome_grades.find((x) => x.grade === d.grade)?.depth ?? null)}`}>{d.text}</span>) : <span className="text-xs text-primary underline">{canManage ? 'ربط بالدروس' : 'غير مرتبط بدروس'}</span>}</button></td></tr>)}</tbody>
      </table>{!shown.length && <p className="py-4 text-sm text-muted-foreground">لا توجد نواتج مطابقة.</p>}</div>}
      {canManage && stopped.length > 0 && <details className="mt-4 border-t border-border pt-3"><summary className="cursor-pointer text-sm font-bold">نواتج موقوفة ({ar(stopped.length)})</summary><p className="my-2 text-xs text-muted-foreground">موقوفة لأنها مرتبطة ببيانات سابقة؛ لا تظهر للمعلمين ولا تُستخدم في جديد، وتبقى سجلاتها السابقة سليمة.</p><ul className="space-y-1 text-sm">{stopped.map((o) => <li key={o.id}><b>{o.number}</b> — {o.text}</li>)}</ul></details>}
    </div>}

    {journey && <OutcomeJourney outcome={journey} canManage={canManage} onClose={() => setJourney(null)} onSaved={() => { setJourney(null); setTick((t) => t + 1); }} />}

    {editor && diff && <div role="dialog" aria-modal="true" aria-label="مراجعة نواتج التعلم" className="fixed inset-0 z-50 overflow-auto bg-foreground/40 p-3 sm:p-8">
      <div className="mx-auto max-w-5xl rounded-2xl border border-border bg-card p-4 sm:p-5" dir="rtl">
        <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><h2 className="min-w-0 font-display text-lg font-bold">مراجعة نواتج التعلم — {editor.list.subject}</h2><Button variant="ghost" size="icon" aria-label="إغلاق المراجعة" onClick={() => setEditor(null)}><X /></Button></div>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">{editor.filePath && <Button variant="outline" size="sm" onClick={() => openFile(editor.filePath!)}><FileText />فتح الملف المرفوع</Button>}<span className="text-xs text-muted-foreground">راجع الرقم والنص والمجال وعدّلها؛ لا يُعتمد شيء حتى تضغط «اعتماد القائمة».</span></div>
        <div aria-label="الفروق عن القائمة الحالية" role="group" className="mb-4 rounded-xl border border-border p-3">
          <h3 className="mb-2 text-sm font-bold">الفروق عن القائمة الحالية</h3>
          <div className="flex flex-wrap gap-2 text-xs font-bold">
            <span data-testid="lo-added" className="rounded-full bg-primary/10 px-3 py-1 text-primary">جديدة {ar(diff.added.length)}</span>
            <span data-testid="lo-changed" className="rounded-full bg-gold/20 px-3 py-1">معدلة {ar(diff.changed.length)}</span>
            <span data-testid="lo-removed" className="rounded-full bg-destructive/10 px-3 py-1 text-destructive">محذوفة {ar(diff.removed.length)}</span>
            {diff.restored.length > 0 && <span className="rounded-full bg-muted px-3 py-1">يُعاد تفعيلها {ar(diff.restored.length)}</span>}
            <span className="rounded-full bg-muted px-3 py-1">دون تغيير {ar(diff.unchanged)}</span>
          </div>
          {(diff.added.length > 0 || diff.changed.length > 0 || diff.removed.length > 0) && <details className="mt-3 text-sm"><summary className="cursor-pointer font-bold">عرض التفاصيل</summary><div className="mt-2 max-h-64 space-y-3 overflow-auto">
            {diff.added.length > 0 && <div><b className="text-primary">نواتج جديدة</b><ul className="mt-1 space-y-1">{diff.added.map((r) => <li key={`a${r.number}`}><b>{r.number}</b> — {r.text}</li>)}</ul></div>}
            {diff.changed.length > 0 && <div><b>نواتج معدلة</b><ul className="mt-1 space-y-2">{diff.changed.map((c) => <li key={`c${c.before.id}`}><b>{c.after.number}</b><div className="text-muted-foreground line-through">{c.before.text}{c.before.domain ? ` — ${c.before.domain}` : ''}</div><div>{c.after.text}{c.after.domain ? ` — ${c.after.domain}` : ''}</div></li>)}</ul></div>}
            {diff.removed.length > 0 && <div><b className="text-destructive">نواتج محذوفة</b><ul className="mt-1 space-y-1">{diff.removed.map((r) => <li key={`r${r.id}`}><b>{r.number}</b> — {r.text}</li>)}</ul></div>}
          </div></details>}
          {diff.removed.length > 0 && <p className="mt-2 text-xs text-muted-foreground">الناتج المحذوف المرتبط ببيانات سابقة لا يُحذف عند الاعتماد، بل يُوقف فقط.</p>}
        </div>
        <div className="max-h-[50vh] space-y-2 overflow-auto">{editor.rows.map((r, i) => <div key={r.uid} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-border pb-2 sm:grid-cols-[6rem_minmax(0,1fr)_11rem_auto] sm:items-start">
          <input aria-label={`رقم الناتج ${i + 1}`} value={r.number} onChange={(e) => setRow(r.uid, 'number', e.target.value)} placeholder="الرقم" className={inp} />
          <Button className="sm:order-last" variant="ghost" size="icon" aria-label={`حذف الناتج ${i + 1}`} onClick={() => setEditor((e) => e ? { ...e, rows: e.rows.filter((x) => x.uid !== r.uid) } : e)}><Trash2 /></Button>
          <textarea aria-label={`نص الناتج ${i + 1}`} value={r.text} rows={2} onChange={(e) => setRow(r.uid, 'text', e.target.value)} placeholder="نص الناتج" className={`${inp} col-span-2 sm:col-span-1`} />
          <input aria-label={`مجال الناتج ${i + 1}`} value={r.domain} onChange={(e) => setRow(r.uid, 'domain', e.target.value)} placeholder="المجال" className={`${inp} col-span-2 sm:col-span-1`} />
        </div>)}</div>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => setEditor((e) => e ? { ...e, rows: [...e.rows, { uid: crypto.randomUUID(), number: '', text: '', domain: e.rows.at(-1)?.domain ?? '' }] } : e)}><Plus />إضافة ناتج</Button>
        {problems.length > 0 && <ul role="alert" className="mt-3 list-disc space-y-1 ps-5 text-sm text-destructive">{problems.slice(0, 6).map((p) => <li key={p}>{p}</li>)}{problems.length > 6 && <li>و{ar(problems.length - 6)} ملاحظات أخرى</li>}</ul>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          {drafts.some((d) => d.list_id === editor.list.id) && <Button variant="ghost" disabled={saving} onClick={() => void discard()}>تجاهل المسودة</Button>}
          <Button variant="outline" disabled={saving || !editor.rows.length} onClick={() => void saveDraft()}>حفظ المسودة</Button>
          <Button disabled={saving || problems.length > 0} onClick={() => void approve()}>{saving && <Loader2 className="animate-spin" />}اعتماد القائمة ({ar(editor.rows.length)} ناتجًا)</Button>
        </div>
      </div>
    </div>}
  </section>;
}
