import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useHydrated } from '@tanstack/react-router';
import { Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { PrintHeader } from '@/components/print-header';
import { displayPhone } from '@/lib/communication';
import { printPageWithOptions } from '@/lib/print';
import { studentRegisterPages } from '@/lib/student-register';
import type { DirectoryStudent } from '@/lib/student-directory';

const columns = ['م', 'اسم الطالب', 'الصف والفصل', 'جوال ولي الأمر', 'المتابعة', 'الملاحظات', 'التوقيع'];
async function fitStudentRegister() {
  await document.fonts.ready;
  for (const sheet of document.querySelectorAll<HTMLElement>('.student-register-sheet')) {
    await Promise.all(Array.from(sheet.querySelectorAll('img')).map(img => img.decode().catch(() => undefined)));
    const content = sheet.querySelector<HTMLElement>('.student-register-content');
    if (!content) continue;
    const fits = () => content.scrollHeight <= sheet.clientHeight - 4;
    for (let size = 11; size >= 7; size -= .25) {
      content.style.fontSize = `${size}pt`;
      content.style.setProperty('--student-cell-pad', `${Math.max(.3, size - 9)}mm`);
      if (fits()) break;
    }
    if (!fits()) throw new Error('لا يتسع السجل؛ قلّل عدد الأعمدة أو طول عناوينها.');
  }
}
export function StudentRegisterPrint({ rows, scope, onClose, initialTitle = 'سجل متابعة الطلاب', valueColumns = [] }: { rows: (DirectoryStudent & { className: string; values?: Record<string, string> })[]; scope: string; onClose: () => void; initialTitle?: string; valueColumns?: string[] }) {
  const availableColumns = [...columns, ...valueColumns];
  const hydrated = useHydrated();
  const [title, setTitle] = useState(initialTitle);
  const [selected, setSelected] = useState(valueColumns.length ? ['م', 'اسم الطالب', 'الصف والفصل', ...valueColumns] : ['م', 'اسم الطالب', 'المتابعة', 'الملاحظات', 'التوقيع']);
  const [custom, setCustom] = useState('');
  const [preview, setPreview] = useState(false);
  const [printing, setPrinting] = useState(false);
  const extra = custom.split(/[,،\n]/).map(s => s.trim()).filter(Boolean).slice(0, 6);
  const active = [...availableColumns.filter(c => selected.includes(c)), ...extra];
  if (!preview) return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto"><DialogTitle>طباعة سجل الطلاب</DialogTitle><DialogDescription>{scope} · {rows.length.toLocaleString('ar-SA')} طالب. حتى ٤٠ طالبًا في الصفحة، دون حذف أي اسم.</DialogDescription>
    <label className="space-y-2"><span>عنوان السجل</span><Input aria-label="عنوان السجل" maxLength={120} value={title} onChange={e => setTitle(e.target.value)}/></label>
    <fieldset className="grid grid-cols-2 gap-3"><legend className="mb-3 font-bold">الأعمدة المطلوبة</legend>{availableColumns.map(c => <label key={c} className="flex items-center gap-2"><input type="checkbox" checked={selected.includes(c)} disabled={c === 'اسم الطالب'} onChange={e => setSelected(e.target.checked ? [...selected, c] : selected.filter(x => x !== c))}/>{c}</label>)}</fieldset>
    <label className="space-y-2"><span>أعمدة متابعة إضافية</span><Input aria-label="أعمدة متابعة إضافية" placeholder="مثل: الأسبوع الأول، الأسبوع الثاني" maxLength={180} value={custom} onChange={e => setCustom(e.target.value)}/><p className="text-xs text-muted-foreground">حتى ٦ أعمدة، افصل بينها بفاصلة. تُترك خانات المتابعة فارغة للرصد.</p></label>
    <div className="flex gap-2"><Button disabled={!title.trim() || !rows.length} onClick={() => setPreview(true)}>معاينة السجل</Button><Button variant="outline" onClick={onClose}>إلغاء</Button></div>
  </DialogContent></Dialog>;
  if (!hydrated) return null;
  const pages = studentRegisterPages(rows);
  return createPortal(<div role="dialog" aria-modal="true" aria-label="معاينة سجل الطلاب" dir="rtl" className="student-register-preview fixed inset-0 z-50 overflow-auto bg-background">
    <style>{`
      .student-register-sheet{box-sizing:border-box;width:186mm;height:269mm;margin:16px auto;background:var(--print-paper);color:var(--print-ink)}
      .student-register-content{font-size:11pt;line-height:1.25;overflow-wrap:anywhere;--student-cell-pad:2mm}
      .student-register-content table{width:100%;border-collapse:collapse;table-layout:fixed}
      .student-register-content th,.student-register-content td{border:1px solid var(--print-rule);padding:var(--student-cell-pad) 1mm;text-align:center;min-height:4mm}
      .student-register-content td{height:4mm}
      .student-register-content th{background:var(--royal-100);font-weight:700}
      .student-register-content .ph-hint{display:none}
      .student-register-content .ph-logo{height:18mm}
      .student-register-content .ph-row{padding:0 0 1mm;gap:12px}
      .student-register-content .ph-div{min-height:18mm}
      .student-register-content .ph-side{font-size:9pt;line-height:1.4}
      .student-register-content .ph-title{font-size:1.2em;margin:1mm 0}
      .student-register-content .ph-rule{margin:1mm 0 2mm}
      .student-register-meta{display:flex;justify-content:space-between;font-size:.85em;margin:2mm 0}
      @media print{
        @page{size:A4 portrait;margin:12mm}
        body > *:not(.student-register-preview):not(#sultan-print-footer){display:none!important}
        body *{visibility:hidden!important}
        .student-register-sheets,.student-register-sheets *{visibility:visible!important}
        .student-register-preview{position:static!important;overflow:visible!important}
        .student-register-toolbar{display:none!important}
        .student-register-sheets{position:absolute!important;inset:0;width:186mm}
        .student-register-sheet{margin:0;break-inside:avoid;break-after:page}
        .student-register-sheet:last-child{break-after:auto}
        .student-register-content tr{break-inside:avoid}
      }
    `}</style>
    <div className="student-register-toolbar sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-border bg-background p-3"><h2 className="min-w-0 flex-1 font-bold">معاينة سجل الطلاب</h2><Button disabled={printing} onClick={() => { setPrinting(true); void printPageWithOptions({ separateWindow: true, beforePrint: fitStudentRegister }).catch(error => toast.error(error instanceof Error ? error.message : 'تعذرت الطباعة؛ أعد المحاولة.')).finally(() => setPrinting(false)); }}><Printer/>طباعة المستند</Button><Button variant="outline" onClick={() => setPreview(false)}>تغيير الخيارات</Button><Button variant="outline" onClick={onClose}>إغلاق المعاينة</Button></div>
    <div className="student-register-sheets">{pages.map((page, index) => <section className="student-register-sheet" key={index}><div data-school-stamp-target className="student-register-content"><PrintHeader title={title.trim()}/><div className="student-register-meta"><span>{scope} · {rows.length.toLocaleString('ar-SA')} طالب</span><span>صفحة {(index + 1).toLocaleString('ar-SA')} من {pages.length.toLocaleString('ar-SA')}</span></div><table><colgroup>{active.map((c, i) => <col key={i} style={{ width: c === 'اسم الطالب' ? '34%' : c === 'م' ? '6%' : undefined }}/>)}</colgroup><thead><tr>{active.map((c, i) => <th key={i}>{c}</th>)}</tr></thead><tbody>{page.map((s, i) => <tr key={s.id}>{active.map((c, j) => <td key={j}>{c === 'م' ? (index * 40 + i + 1).toLocaleString('ar-SA') : c === 'اسم الطالب' ? s.student_name : c === 'الصف والفصل' ? s.className : c === 'جوال ولي الأمر' ? <span dir="ltr">{displayPhone(s.phone)}</span> : s.values?.[c] ?? '\u00a0'}</td>)}</tr>)}</tbody></table></div></section>)}</div>
  </div>, document.body);
}