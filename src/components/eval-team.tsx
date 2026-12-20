import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Printer, RefreshCw, Users } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { deliverFile } from '@/lib/circulars';
import { printPageWithOptions } from '@/lib/print';
import { sortTeam, teamAlerts, teamCsv, teamDate, TEAM_COLUMNS, type EvalTeamRow, type TeamSort } from '@/lib/eval-team';

const PRINT_CSS = `@page{size:A4 landscape;margin:10mm 10mm 16mm}.et-doc{direction:rtl;color:var(--print-ink);background:var(--print-paper);font-size:9pt}.et-doc h2{font-size:16pt;text-align:center;margin:12px 0}.et-doc table{width:100%;table-layout:fixed;border-collapse:collapse;font-size:8pt}.et-doc th,.et-doc td{border:1px solid var(--print-rule);padding:5px 3px;text-align:center;overflow-wrap:anywhere}.et-doc th:first-child,.et-doc td:first-child{width:17%;text-align:right}.et-doc th:last-child,.et-doc td:last-child{width:13%}.et-doc th{background:var(--royal-100)}.et-doc tr{break-inside:avoid}.et-doc thead{display:table-header-group}.et-doc td *{min-width:0!important;white-space:normal!important}.et-doc .et-note{font-size:8pt;margin:8px 0}`;
export function EvalTeam({ isAdmin, onPerson }: { isAdmin: boolean; onPerson: (id: string) => void }) {
  const [rows, setRows] = useState<EvalTeamRow[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState(false);
  const [sort, setSort] = useState<TeamSort>('name');
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const [q, setQ] = useState('');
  const [preview, setPreview] = useState(false);
  const printRef = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => {
    if (!isAdmin) return;
    setBusy(true); setError(false);
    const { data, error: failure } = await supabase.rpc('eval_team_overview');
    if (failure) { setError(true); toast.error('تعذر تحميل لوحة الفريق؛ حاول التحديث'); } else setRows(data ?? []);
    setBusy(false);
  }, [isAdmin]);
  useEffect(() => { void load(); }, [load]);
  const sorted = useMemo(() => sortTeam(rows.filter(r => `${r.name} ${r.job_title}`.includes(q.trim())), sort, direction), [rows, q, sort, direction]);
  if (!isAdmin) return null;
  const change = (key: TeamSort) => { setSort(key); setDirection(sort === key && direction === 'asc' ? 'desc' : 'asc'); };
  const table = (paper: boolean) => <table aria-label={paper ? 'جدول الفريق للطباعة' : 'جدول لوحة الفريق'} className="w-full border-collapse text-sm">
    <thead><tr>{TEAM_COLUMNS.map(([key, label]) => <th key={key} scope="col" aria-sort={sort === key ? direction === 'asc' ? 'ascending' : 'descending' : 'none'} className="border-b border-border bg-muted/60 px-3 py-3 text-start">{paper ? label : <button className="whitespace-nowrap font-bold" onClick={() => change(key)}>{label}{sort === key ? direction === 'asc' ? ' ↑' : ' ↓' : ''}</button>}</th>)}<th scope="col" className="border-b border-border px-3 py-3 text-start">التنبيهات</th></tr></thead>
    <tbody>{sorted.map(r => <tr key={r.user_id} data-testid={`team-${r.user_id}`} className={r.files === 0 ? 'bg-destructive/5' : ''}>
      {TEAM_COLUMNS.map(([key]) => <td key={key} className="border-b border-border px-3 py-3 align-top tabular-nums">{key === 'name' ? <div className="min-w-40">{paper ? <b>{r.name}</b> : <button onClick={() => onPerson(r.user_id)} className="text-start font-bold text-primary underline underline-offset-4">{r.name}</button>}<div className="text-xs text-muted-foreground">{r.job_title}</div></div> : key === 'last_activity' || key === 'last_entry' ? <span className="block min-w-28 text-xs">{teamDate(r[key])}</span> : r[key].toLocaleString('ar-SA')}</td>)}
      <td className="min-w-48 border-b border-border px-3 py-3">{teamAlerts(r).map(t => <span key={t} className="mb-1 block rounded-md border border-destructive/25 px-2 py-1 text-xs font-bold text-destructive">{t}</span>)}{!teamAlerts(r).length && '—'}</td>
    </tr>)}</tbody>
  </table>;
  return <section aria-label="لوحة الفريق" className="mt-5 rounded-2xl border border-border bg-card p-4 sm:p-5" dir="rtl">
    <div className="mb-3 grid gap-3 sm:flex sm:items-center sm:justify-between"><h3 className="flex items-center gap-2 font-display text-lg font-bold"><Users className="size-5 text-primary" />لوحة الفريق</h3><div className="flex flex-wrap gap-2">
      <Button variant="outline" disabled={busy} onClick={() => void load()} aria-label="تحديث لوحة الفريق"><RefreshCw className="size-4" /></Button>
      <Button variant="outline" disabled={busy || error || !sorted.length} onClick={() => void deliverFile(new Blob([teamCsv(sorted)], { type: 'text/csv;charset=utf-8' }), 'لوحة-فريق-التقويم-الخارجي.csv').catch(() => toast.error('تعذر تصدير لوحة الفريق'))}><Download className="size-4" />تصدير CSV</Button>
      <Button variant="outline" disabled={busy || error || !sorted.length} onClick={() => setPreview(true)}><Printer className="size-4" />معاينة وطباعة الفريق</Button>
    </div></div>
    <p className="mb-3 text-xs leading-6 text-muted-foreground">الإحصاءات للمتطلبات غير المؤرشفة. «ما بدأه» يشمل كل ما تجاوز «لم يبدأ»، و«بشواهد» يحسب المتطلبات ذات شاهد حالي واحد على الأقل، و«عدد الملفات» يحسب الملفات الحالية التي رفعها الموظف دون تكرار الملف المرتبط بأكثر من متطلب. آخر نشاط هو آخر رفع أو إجراء سجّله الموظف في التقويم.</p>
    <p className="mb-3 text-xs text-muted-foreground">آخر دخول: آخر زيارة مرصودة للمنصة، أو آخر تسجيل دخول للبيانات السابقة؛ بدأ رصد الزيارات مع إضافة هذه اللوحة.</p>
    <label className="mb-3 block text-sm">بحث باسم الموظف أو الوظيفة<input value={q} onChange={e => setQ(e.target.value)} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2 sm:max-w-sm" /></label>
    {busy ? <p role="status" className="py-4 text-sm">جارٍ تحميل لوحة الفريق…</p> : error ? <p role="alert" className="py-4 text-sm text-destructive">تعذر تحميل الإحصاءات. اضغط تحديث لوحة الفريق.</p> : <><div className="overflow-x-auto">{table(false)}</div><p className="mt-3 text-xs text-muted-foreground">{sorted.length.toLocaleString('ar-SA')} موظف · اضغط اسم الموظف لفتح سجلاته كاملة. التصدير والطباعة يتبعان البحث والترتيب الحاليين.</p>{!sorted.length && <p className="py-4 text-sm">لا يوجد موظفون مطابقون.</p>}</>}
    {preview && <div role="dialog" aria-modal="true" aria-label="معاينة طباعة لوحة الفريق" className="fixed inset-0 z-[100] overflow-auto bg-background p-4">
      <div className="mb-4 flex flex-wrap gap-2"><Button variant="outline" onClick={() => setPreview(false)}>إغلاق معاينة الفريق</Button><Button onClick={() => { if (printRef.current) void printPageWithOptions({ source: printRef.current, printCss: PRINT_CSS }).catch(() => toast.error('تعذر تجهيز الطباعة')); }}>طباعة الفريق / حفظ PDF</Button></div>
      <style>{PRINT_CSS}</style><div className="overflow-auto"><div ref={printRef} className="et-doc mx-auto w-[277mm] p-4"><PrintHeader /><h2>لوحة فريق التقويم الخارجي — ١٤٤٨هـ</h2><p className="et-note">{sorted.length.toLocaleString('ar-SA')} موظف · مرتبة حسب {TEAM_COLUMNS.find(([key]) => key === sort)?.[1]} {direction === 'asc' ? 'تصاعديًا' : 'تنازليًا'}</p>{table(true)}<p className="et-note">المتطلبات غير المؤرشفة فقط؛ عدد الملفات لا يكرر الملف المشترك. آخر نشاط: إجراء الموظف في التقويم. آخر دخول: زيارة مرصودة أو آخر تسجيل دخول للبيانات السابقة.</p></div></div>
    </div>}
  </section>;
}
