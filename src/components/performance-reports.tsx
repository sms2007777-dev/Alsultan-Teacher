import { useCallback, useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { ArrowDown, ArrowUp, ArrowRight, Check, Eye, FileText, Loader2, Pencil, Plus, Save, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { extractReportOutline, generateReportGoals } from '@/lib/report-outline.functions';
import { mergeReportOutline, moveReportEntry, reportNumber, reportPdfPages, type Report, type ReportFile, type ReportItem } from '@/lib/performance-reports';
import { compareGradeLabels } from '@/lib/grade-order';
import { ReportDocument, REPORT_COVERS } from './report-document';

const inputClass = 'w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm';
const newItem = (): ReportItem => ({ id: crypto.randomUUID(), title: 'بند رئيسي جديد', sections: [] });
const explain = (e: unknown) => e instanceof Error ? e.message : 'تعذّر إتمام العملية';
function Tools({ index, count, move, remove, label }: { index: number; count: number; move: (direction: number) => void; remove: () => void; label: string }) {
  return <div className="flex shrink-0 gap-1"><Button size="icon" variant="ghost" title={`رفع ${label}`} aria-label={`رفع ${label}`} disabled={!index} onClick={() => move(-1)}><ArrowUp /></Button><Button size="icon" variant="ghost" title={`خفض ${label}`} aria-label={`خفض ${label}`} disabled={index === count - 1} onClick={() => move(1)}><ArrowDown /></Button><Button size="icon" variant="ghost" className="text-destructive" title={`حذف ${label}`} aria-label={`حذف ${label}`} onClick={remove}><Trash2 /></Button></div>;
}

export function PerformanceReports({ uid, name, readOnly = false }: { uid: string; name: string; readOnly?: boolean }) {
  const [list, setList] = useState<Report[]>([]), [report, setReport] = useState<Report | null>(null), [files, setFiles] = useState<ReportFile[]>([]);
  const [busy, setBusy] = useState(''), [loaded, setLoaded] = useState(false), [dirty, setDirty] = useState(false), [selected, setSelected] = useState<string[]>([]);
  const [draft, setDraft] = useState<ReportItem[] | null>(null), [preview, setPreview] = useState(false), [filePreview, setFilePreview] = useState<{ url: string; mime: string; name: string } | null>(null);
  const [editingFile, setEditingFile] = useState<ReportFile | null>(null), [fileName, setFileName] = useState('');
  const sourceInput = useRef<HTMLInputElement>(null), attachmentInput = useRef<HTMLInputElement>(null), target = useRef(''), replacing = useRef<ReportFile | null>(null);
  const extract = useServerFn(extractReportOutline), genGoals = useServerFn(generateReportGoals);
  const [idea, setIdea] = useState(''), [grades, setGrades] = useState<{ grade: string; sections: string[] }[]>([]), [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [picker, setPicker] = useState(false), [sel, setSel] = useState<{ full: string[]; parts: string[] }>({ full: [], parts: [] });
  const imageInput = useRef<HTMLInputElement>(null);
  useEffect(() => { void supabase.from('classes').select('grade,name,section').order('grade').then(({ data }) => { const map = new Map<string, string[]>(); for (const c of data ?? []) { const arr = map.get(c.grade) ?? []; arr.push(c.name ? `${c.name}` : `فصل ${c.section}`); map.set(c.grade, arr); } setGrades([...map].map(([grade, sections]) => ({ grade, sections: sections.sort(compareGradeLabels) })).sort((a, b) => compareGradeLabels(a.grade, b.grade))); }); }, []);
  useEffect(() => { let on = true; void (async () => { const next: Record<string, string> = {}; for (const f of files.filter(f => f.mime.startsWith('image/'))) { if (thumbs[f.id]) { next[f.id] = thumbs[f.id]!; continue; } const r = await supabase.storage.from('performance-reports').createSignedUrl(f.path, 3600); if (r.data) next[f.id] = r.data.signedUrl; } if (on) setThumbs(next); })(); return () => { on = false; }; }, [files]);
  const load = useCallback(async () => {
    const rows: Report[] = [];
    for (let offset = 0; ; offset += 1000) {
      const result = await supabase.from('performance_reports').select('*').eq('user_id', uid).order('created_at', { ascending: false }).range(offset, offset + 999);
      if (result.error) throw result.error;
      rows.push(...result.data.map(row => ({ ...row, outline: row.outline as unknown as ReportItem[] })));
      if (result.data.length < 1000) break;
    }
    setList(rows); setLoaded(true);
  }, [uid]);
  useEffect(() => { void load().catch(e => toast.error(explain(e))); }, [load]);
  useEffect(() => { const prevent = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); }; window.addEventListener('beforeunload', prevent); return () => window.removeEventListener('beforeunload', prevent); }, [dirty]);
  useEffect(() => () => { if (filePreview) URL.revokeObjectURL(filePreview.url); }, [filePreview]);
  const change = (patch: Partial<Report>) => { setReport(row => row ? { ...row, ...patch } : row); setDirty(true); };
  const changeItems = (outline: ReportItem[]) => change({ outline });
  const save = async () => {
    if (!report || readOnly) return false;
    if (!report.title.trim()) { toast.error('اكتب اسم التقرير'); return false; }
    setBusy('حفظ التقرير');
    try {
      const { data, error } = await supabase.from('performance_reports').update({ title: report.title, teacher_name: report.teacher_name, school_name: report.school_name, academic_year: report.academic_year, goals: report.goals, grade_class: report.grade_class, exec_date: report.exec_date, target_count: report.target_count, cover: report.cover, outline: JSON.parse(JSON.stringify(report.outline)), revision: report.revision + 1, updated_at: new Date().toISOString() }).eq('id', report.id).select().maybeSingle();
      if (error) throw new Error(`تعذّر حفظ التقرير: ${error.message}`);
      if (!data) throw new Error('تعذّر حفظ التقرير؛ الحفظ متاح لصاحب التقرير فقط.');
      setReport({ ...data, outline: data.outline as unknown as ReportItem[] }); setDirty(false); toast.success('تم حفظ التقرير'); await load(); return true;
    } catch (e) { toast.error(explain(e)); return false; } finally { setBusy(''); }
  };
  const openReport = async (row: Report) => {
    if (dirty && !window.confirm('توجد تعديلات لم تحفظ؛ هل تريد تجاهلها؟')) return;
    setBusy('تحميل التقرير');
    try {
      const all: ReportFile[] = [];
      for (let offset = 0; ; offset += 1000) { const result = await supabase.from('performance_report_files').select('*').eq('report_id', row.id).order('created_at').range(offset, offset + 999); if (result.error) throw result.error; all.push(...result.data); if (result.data.length < 1000) break; }
      setReport(row); setFiles(all); setSelected(row.outline.map(i => i.id)); setDirty(false);
    } catch (e) { toast.error(explain(e)); } finally { setBusy(''); }
  };
  const create = async () => {
    if (dirty && !window.confirm('تجاهل التعديلات غير المحفوظة؟')) return;
    setBusy('إنشاء التقرير');
    try {
      const cv = await supabase.from('perf_cv').select('data').eq('user_id', uid).maybeSingle();
      const values = cv.data?.data as { school_name?: string; display_name?: string } | undefined;
      const result = await supabase.from('performance_reports').insert({ user_id: uid, teacher_name: values?.display_name || name, school_name: values?.school_name || '', exec_date: new Date().toLocaleDateString('en-CA') }).select().single();
      if (result.error) throw result.error; await load(); await openReport({ ...result.data, outline: [] });
    } catch (e) { toast.error(explain(e)); } finally { setBusy(''); }
  };
  const removeReport = async () => {
    if (!report || !window.confirm('حذف التقرير وجميع شواهده نهائيًا؟')) return;
    setBusy('حذف التقرير');
    try {
      for (let i = 0; i < files.length; i += 100) { const removed = await supabase.storage.from('performance-reports').remove(files.slice(i, i + 100).map(f => f.path)); if (removed.error) throw removed.error; }
      const result = await supabase.from('performance_reports').delete().eq('id', report.id); if (result.error) throw result.error;
      setReport(null); setDirty(false); await load(); toast.success('تم حذف التقرير');
    } catch (e) { toast.error(explain(e)); } finally { setBusy(''); }
  };
  const deleteFile = async (file: ReportFile, ask = true) => {
    if (ask && !window.confirm(`حذف الشاهد «${file.name}»؟`)) return false;
    const removed = await supabase.storage.from('performance-reports').remove([file.path]); if (removed.error) throw removed.error;
    const result = await supabase.from('performance_report_files').delete().eq('id', file.id); if (result.error) throw result.error;
    setFiles(rows => rows.filter(f => f.id !== file.id)); return true;
  };
  const removeOutlineEntry = async (itemId: string, sectionId?: string) => {
    if (!report || !window.confirm('حذف هذا القسم وشواهده؟')) return;
    const ids = sectionId ? [sectionId] : (report.outline.find(i => i.id === itemId)?.sections.map(s => s.id) ?? []);
    setBusy('حذف القسم');
    try { for (const file of files.filter(f => ids.includes(f.section_id))) await deleteFile(file, false);
      changeItems(sectionId ? report.outline.map(i => i.id === itemId ? { ...i, sections: i.sections.filter(s => s.id !== sectionId) } : i) : report.outline.filter(i => i.id !== itemId));
    } catch (e) { toast.error(explain(e)); } finally { setBusy(''); }
  };
  const upload = async (chosen: FileList | null) => {
    if (!report || !chosen?.length) return;
    if (dirty && !await save()) return;
    setBusy('رفع الشواهد');
    try {
      for (const file of Array.from(chosen)) {
        if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif'].includes(file.type)) throw new Error('الملفات المقبولة: PDF أو الصور');
        const path = `${uid}/${report.id}/${crypto.randomUUID()}.${file.type === 'application/pdf' ? 'pdf' : file.type.split('/')[1]}`;
        const uploaded = await supabase.storage.from('performance-reports').upload(path, file, { contentType: file.type }); if (uploaded.error) throw uploaded.error;
        const result = await supabase.from('performance_report_files').insert({ report_id: report.id, section_id: target.current, name: file.name, path, mime: file.type, size: file.size }).select().single();
        if (result.error) { await supabase.storage.from('performance-reports').remove([path]); throw result.error; }
        setFiles(rows => [...rows, result.data]);
        if (replacing.current) { await deleteFile(replacing.current, false); replacing.current = null; }
      }
      toast.success('تم رفع الشواهد وحفظها');
    } catch (e) { toast.error(explain(e)); } finally { setBusy(''); if (attachmentInput.current) attachmentInput.current.value = ''; if (imageInput.current) imageInput.current.value = ''; replacing.current = null; }
  };
  const importPdf = async (file?: File) => {
    if (!file || !report) return;
    setBusy('قراءة جميع صفحات PDF'); let collected: ReportItem[] = [];
    try {
      const pages = await reportPdfPages(file);
      for (let start = 0; start < pages.length; start += 4) {
        setBusy(`استخراج الصفحات ${reportNumber(start + 1)}–${reportNumber(Math.min(start + 4, pages.length))} من ${reportNumber(pages.length)}`);
        const result = await extract({ data: { reportId: report.id, images: pages.slice(start, start + 4), previousTitle: collected.at(-1)?.title || '' } });
        if (result.error) throw new Error(result.error);
        collected = mergeReportOutline(collected, result.items.filter(i => i.title.trim()).map(item => ({ id: crypto.randomUUID(), title: item.title, sections: item.sections.filter(s => s.title.trim()).map(s => ({ id: crypto.randomUUID(), title: s.title, body: '' })) })));
      }
      if (!collected.length) throw new Error('لم يُعثر على بنود واضحة؛ يمكنك إضافتها يدويًا.');
      setDraft(collected);
    } catch (e) { if (collected.length) { setDraft(collected); toast.warning('النتيجة جزئية؛ لم تكتمل قراءة الملف. راجع البنود قبل الاعتماد.'); } toast.error(explain(e)); }
    finally { setBusy(''); if (sourceInput.current) sourceInput.current.value = ''; }
  };
  const viewFile = async (file: ReportFile) => {
    setBusy('فتح الشاهد');
    try { const result = await supabase.storage.from('performance-reports').download(file.path); if (result.error) throw result.error; setFilePreview({ url: URL.createObjectURL(result.data), mime: file.mime, name: file.name }); }
    catch (e) { toast.error(explain(e)); } finally { setBusy(''); }
  };
  const renameFile = async () => {
    if (!editingFile || !fileName.trim()) return; setBusy('حفظ اسم الشاهد');
    const result = await supabase.from('performance_report_files').update({ name: fileName.trim() }).eq('id', editingFile.id).select().single();
    if (result.error) toast.error(explain(result.error)); else { setFiles(rows => rows.map(f => f.id === editingFile.id ? result.data : f)); setEditingFile(null); } setBusy('');
  };
  const renderOutline = (outline: ReportItem[], setOutline: (items: ReportItem[]) => void, reviewing = false) => outline.map((item, index) => <section key={item.id} className="border-b border-border py-6">
    <div className="flex flex-wrap items-center gap-2"><span className="text-sm font-bold text-gold">{reportNumber(index + 1)}</span>{!reviewing && <input aria-label={`تضمين ${item.title}`} type="checkbox" checked={selected.includes(item.id)} onChange={e => setSelected(ids => e.target.checked ? [...ids, item.id] : ids.filter(id => id !== item.id))} />}
      <input aria-label="عنوان البند الرئيسي" readOnly={readOnly} value={item.title} onChange={e => setOutline(outline.map(i => i.id === item.id ? { ...i, title: e.target.value } : i))} className={`${inputClass} flex-1 font-bold`} />
      {!readOnly && <Tools index={index} count={outline.length} label="البند" move={d => setOutline(moveReportEntry(outline, index, d))} remove={() => { if (reviewing) setOutline(outline.filter(i => i.id !== item.id)); else void removeOutlineEntry(item.id); }} />}
    </div>
    <div className="ms-3 mt-4 border-s-2 border-primary/20 ps-3 sm:ms-6 sm:ps-5">{item.sections.map((section, si) => <div key={section.id} className="border-b border-border/60 py-4 last:border-0"><div className="flex flex-wrap items-center gap-2"><input aria-label="عنوان القسم الفرعي" readOnly={readOnly} value={section.title} onChange={e => setOutline(outline.map(i => i.id === item.id ? { ...i, sections: i.sections.map(s => s.id === section.id ? { ...s, title: e.target.value } : s) } : i))} className={`${inputClass} flex-1`} />{!readOnly && <Tools index={si} count={item.sections.length} label="القسم الفرعي" move={d => setOutline(outline.map(i => i.id === item.id ? { ...i, sections: moveReportEntry(i.sections, si, d) } : i))} remove={() => { if (reviewing) setOutline(outline.map(i => i.id === item.id ? { ...i, sections: i.sections.filter(s => s.id !== section.id) } : i)); else void removeOutlineEntry(item.id, section.id); }} />}</div>
      {!reviewing && <><textarea aria-label="محتوى القسم" placeholder="محتوى التقرير" readOnly={readOnly} rows={3} value={section.body} onChange={e => setOutline(outline.map(i => i.id === item.id ? { ...i, sections: i.sections.map(s => s.id === section.id ? { ...s, body: e.target.value } : s) } : i))} className={`${inputClass} mt-3`} /><div className="mt-3 flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">الشواهد: {reportNumber(files.filter(f => f.section_id === section.id).length)}</span>{!readOnly && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { target.current = section.id; replacing.current = null; attachmentInput.current?.click(); }}><Upload />إرفاق شواهد</Button>}{!readOnly && <Button size="sm" variant="outline" disabled={!!busy} onClick={() => { target.current = section.id; replacing.current = null; imageInput.current?.click(); }}><Upload />إدراج صور</Button>}</div><ul className="mt-2 grid gap-2">{files.filter(f => f.section_id === section.id).map(file => <li key={file.id} className="flex min-w-0 items-center gap-1 border-b border-border py-2 text-xs">{thumbs[file.id] ? <img src={thumbs[file.id]} alt={file.name} className="size-16 shrink-0 rounded border border-border object-cover" /> : <FileText className="size-4 shrink-0 text-primary" />}<span className="min-w-0 flex-1 break-words">{file.name}</span><Button size="icon" variant="ghost" title="معاينة الشاهد" aria-label="معاينة الشاهد" disabled={!!busy} onClick={() => void viewFile(file)}><Eye /></Button>{!readOnly && <><Button size="icon" variant="ghost" title="تعديل اسم الشاهد" aria-label="تعديل اسم الشاهد" disabled={!!busy} onClick={() => { setEditingFile(file); setFileName(file.name); }}><Pencil /></Button><Button size="icon" variant="ghost" title="استبدال ملف الشاهد" aria-label="استبدال ملف الشاهد" disabled={!!busy} onClick={() => { target.current = section.id; replacing.current = file; attachmentInput.current?.click(); }}><Upload /></Button><Button size="icon" variant="ghost" title="حذف الشاهد" aria-label="حذف الشاهد" disabled={!!busy} onClick={() => void deleteFile(file).catch(e => toast.error(explain(e)))}><Trash2 /></Button></>}</li>)}</ul></>}
    </div>)}{!readOnly && <Button variant="ghost" size="sm" className="mt-3" onClick={() => setOutline(outline.map(i => i.id === item.id ? { ...i, sections: [...i.sections, { id: crypto.randomUUID(), title: 'قسم فرعي جديد', body: '' }] } : i))}><Plus />قسم فرعي</Button>}</div>
  </section>);
  return <div dir="rtl" className="grid gap-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-xl">التقارير</h2>{!readOnly && <Button disabled={!!busy} onClick={() => void create()}><Plus />تقرير جديد</Button>}</div>
    {busy && <div role="status" className="flex items-center gap-2 text-sm text-primary"><Loader2 className="size-4 animate-spin" />{busy}</div>}
    {!report ? <>{!loaded ? <Loader2 className="animate-spin" /> : !list.length ? <div className="border-y border-border py-12 text-center text-muted-foreground">لا توجد تقارير محفوظة.</div> : <div className="grid gap-3 sm:grid-cols-2">{list.map(row => <Button key={row.id} variant="outline" className="h-auto min-h-24 justify-start whitespace-normal px-5 text-right" onClick={() => void openReport(row)}><FileText /><span className="min-w-0 break-words"><strong className="block">{row.title}</strong><span className="mt-2 block text-xs text-muted-foreground">{reportNumber(row.outline.length)} بنود · {row.academic_year} هـ</span></span></Button>)}</div>}</> : <>
      <div className="flex flex-wrap gap-2"><Button variant="ghost" onClick={() => { if (!dirty || window.confirm('تجاهل التعديلات غير المحفوظة؟')) { setReport(null); setDirty(false); } }}><ArrowRight />التقارير المحفوظة</Button>{!readOnly && <><Button disabled={!!busy} onClick={() => void save()}><Save />حفظ</Button><Button variant="outline" disabled={!!busy} onClick={async () => { if (!await save()) return; if (!selected.some(id => report.outline.some(i => i.id === id))) setSelected(report.outline.map(i => i.id)); setPreview(true); }}><Eye />حفظ ومعاينة وطباعة</Button><Button variant="ghost" className="text-destructive" disabled={!!busy} onClick={() => void removeReport()}><Trash2 />حذف التقرير</Button></>}{dirty && <span className="self-center text-xs text-gold">تعديلات غير محفوظة</span>}</div>
      <fieldset disabled={!!busy} className="grid gap-4 border-y border-border py-5 sm:grid-cols-2">{([['title', 'اسم التقرير'], ['teacher_name', 'اسم المعلم / صاحب التقرير'], ['school_name', 'المدرسة'], ['academic_year', 'العام الدراسي']] as const).map(([key, label]) => <label key={key} className="grid gap-2 text-sm"><span>{label}</span><input className={inputClass} readOnly={readOnly} value={report[key]} onChange={e => change({ [key]: e.target.value })} /></label>)}<label className="grid gap-2 text-sm"><span>الصف والفصل</span><span className="flex gap-2"><input className={inputClass} readOnly={readOnly} placeholder="اختر أو اكتب" value={report.grade_class} onChange={e => change({ grade_class: e.target.value })} />{!readOnly && <Button type="button" variant="outline" className="shrink-0" disabled={!!busy} onClick={() => { const value = report.grade_class; setSel({ full: grades.filter(g => value.includes(`${g.grade} كامل`)).map(g => g.grade), parts: grades.flatMap(g => g.sections).filter(opt => value.includes(opt)) }); setPicker(true); }}><Plus />اختيار الصفوف</Button>}</span></label><label className="grid gap-2 text-sm"><span>تاريخ التنفيذ</span><input type="date" className={inputClass} readOnly={readOnly} value={report.exec_date ?? ''} onChange={e => change({ exec_date: e.target.value || null })} /></label><label className="grid gap-2 text-sm"><span>عدد المستهدفين</span><input type="number" min={0} inputMode="numeric" className={inputClass} readOnly={readOnly} value={report.target_count ?? ''} onChange={e => change({ target_count: e.target.value === '' ? null : Math.max(0, Math.floor(Number(e.target.value))) })} /></label><label className="grid gap-2 text-sm"><span>الغلاف</span><select className={inputClass} disabled={readOnly} value={report.cover} onChange={e => change({ cover: e.target.value })}>{REPORT_COVERS.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label></fieldset>
      <section className="grid gap-3 border-b border-border pb-5"><h3 className="font-display text-lg">أهداف التقرير</h3>{!readOnly && <div className="grid gap-2 rounded-md border border-dashed border-input p-3"><label className="grid gap-1 text-sm"><span>فكرة التقرير (للتوليد بالذكاء)</span><textarea className={inputClass} rows={2} maxLength={3000} placeholder="مثال: تقرير عن تفعيل استراتيجيات التعلم النشط في الصف الثالث" value={idea} onChange={e => setIdea(e.target.value)} /></label><Button type="button" size="sm" variant="outline" className="justify-self-start" disabled={!!busy || idea.trim().length < 2} onClick={async () => { if (report.goals.trim() && !window.confirm('ستُستبدل الأهداف الحالية بالأهداف المولدة. متابعة؟')) return; setBusy('جارٍ توليد الأهداف…'); try { const r = await genGoals({ data: { reportId: report.id, idea: idea.trim(), title: report.title } }); change({ goals: r.text }); toast.success('تم توليد الأهداف — راجعها ثم احفظ'); } catch (e) { toast.error(explain(e)); } finally { setBusy(''); } }}><Sparkles />توليد الأهداف بالذكاء</Button></div>}<textarea aria-label="أهداف التقرير" className={inputClass} rows={5} readOnly={readOnly} placeholder="اكتب أهداف التقرير، كل هدف في سطر" value={report.goals} onChange={e => change({ goals: e.target.value })} /></section>
      <section className="grid gap-3 border-b border-border pb-5"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-display text-lg">صور التقرير</h3>{!readOnly && <Button type="button" variant="outline" disabled={!!busy} onClick={() => { target.current = 'report-photos'; replacing.current = null; imageInput.current?.click(); }}><Upload />إدراج صور</Button>}</div><p className="text-xs text-muted-foreground">تظهر في التقرير بعد صفحة الأهداف، أربع صور في كل صفحة.</p><div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{files.filter(f => f.section_id === 'report-photos').map(file => <figure key={file.id} className="relative">{thumbs[file.id] ? <img src={thumbs[file.id]} alt={file.name} className="aspect-square w-full rounded border border-border object-cover" /> : <div className="aspect-square rounded border border-border" />}<figcaption className="truncate text-[11px]">{file.name}</figcaption>{!readOnly && <Button size="icon" variant="ghost" className="absolute end-0 top-0 bg-background/80" aria-label="حذف الصورة" disabled={!!busy} onClick={() => void deleteFile(file).catch(e => toast.error(explain(e)))}><Trash2 /></Button>}</figure>)}</div></section>
      <div className="flex flex-wrap gap-2">{!readOnly && <><Button variant="outline" disabled={!!busy} onClick={() => changeItems([...report.outline, newItem()])}><Plus />بند رئيسي</Button><Button variant="outline" disabled={!!busy} onClick={() => sourceInput.current?.click()}><Upload />استخراج البنود من PDF</Button></>}<Button variant="ghost" onClick={() => setSelected(report.outline.map(i => i.id))}>تحديد الكل</Button><Button variant="ghost" onClick={() => setSelected([])}>إلغاء التحديد</Button><Button disabled={!!busy} onClick={async () => { if (dirty && !await save()) return; setPreview(true); }}><Eye />إصدار التقرير المحدد</Button></div>
      <fieldset disabled={!!busy}>{renderOutline(report.outline, changeItems)}</fieldset>
    </>}
    <input ref={sourceInput} type="file" accept="application/pdf" className="hidden" onChange={e => void importPdf(e.target.files?.[0])} />
    <input ref={imageInput} type="file" multiple accept="image/*" className="hidden" onChange={e => void upload(e.target.files)} />
    <input ref={attachmentInput} type="file" multiple accept="application/pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={e => void upload(e.target.files)} />
    <Dialog open={draft !== null} onOpenChange={open => { if (!open) setDraft(null); }}><DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>مراجعة البنود المستخرجة قبل الاعتماد</DialogTitle></DialogHeader>{draft && renderOutline(draft, setDraft, true)}<div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setDraft(rows => [...(rows ?? []), newItem()])}><Plus />بند رئيسي</Button><Button disabled={!!busy} onClick={() => { if (report && draft) { const next = mergeReportOutline(report.outline, draft); changeItems(next); setSelected(next.map(i => i.id)); setDraft(null); toast.success('أضيفت البنود؛ اضغط حفظ التعديلات لاعتمادها'); } }}><Check />اعتماد وإضافة البنود</Button></div></DialogContent></Dialog>
    <Dialog open={!!filePreview} onOpenChange={open => { if (!open) setFilePreview(null); }}><DialogContent dir="rtl" className="max-h-[90dvh] sm:max-w-4xl"><DialogHeader><DialogTitle className="break-words">{filePreview?.name}</DialogTitle></DialogHeader>{filePreview?.mime === 'application/pdf' ? <iframe src={filePreview.url} title={filePreview.name} className="h-[70dvh] w-full" /> : filePreview && <img src={filePreview.url} alt={filePreview.name} className="max-h-[70dvh] w-full object-contain" />}</DialogContent></Dialog>
    <Dialog open={!!editingFile} onOpenChange={open => { if (!open) setEditingFile(null); }}><DialogContent dir="rtl"><DialogHeader><DialogTitle>تعديل اسم الشاهد</DialogTitle></DialogHeader><input aria-label="اسم الشاهد" className={inputClass} value={fileName} onChange={e => setFileName(e.target.value)} /><Button disabled={!!busy || !fileName.trim()} onClick={() => void renameFile()}><Save />حفظ</Button></DialogContent></Dialog>
    <Dialog open={picker} onOpenChange={setPicker}><DialogContent dir="rtl" className="max-h-[85dvh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>اختيار الصفوف</DialogTitle></DialogHeader>
      <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => setSel({ full: grades.map(g => g.grade), parts: [] })}>كل الصفوف كاملة</Button><Button size="sm" variant="ghost" onClick={() => setSel({ full: [], parts: [] })}>مسح التحديد</Button></div>
      <div className="grid gap-3">{grades.map(g => <div key={g.grade} className="rounded-md border border-border p-3">
        <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={sel.full.includes(g.grade)} onChange={e => setSel(s => e.target.checked ? { full: [...s.full, g.grade], parts: s.parts.filter(p => !p.startsWith(`${g.grade} / `)) } : { ...s, full: s.full.filter(x => x !== g.grade) })} />{g.grade} كامل</label>
        {g.sections.length > 0 && <div className="mt-2 flex flex-wrap gap-3 ps-6">{g.sections.map(sec => <label key={`${g.grade} / ${sec}`} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={sel.parts.includes(`${g.grade} / ${sec}`)} onChange={e => setSel(s => e.target.checked ? { full: s.full.filter(x => x !== g.grade), parts: [...s.parts, `${g.grade} / ${sec}`] } : { ...s, parts: s.parts.filter(p => p !== `${g.grade} / ${sec}`) })} />{sec}</label>)}</div>}
      </div>)}</div>
      <Button disabled={!!busy} onClick={() => { const value = [...sel.full.map(g => `${g} كامل`), ...sel.parts].join('، '); change({ grade_class: value }); setPicker(false); }}><Check />اعتماد الاختيار</Button>
    </DialogContent></Dialog>
    {preview && report && <ReportDocument report={report} files={files} selected={selected} onClose={() => setPreview(false)} />}
  </div>;
}