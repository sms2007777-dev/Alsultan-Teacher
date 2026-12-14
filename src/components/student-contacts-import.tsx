import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { FileSpreadsheet, Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from './ui/dialog';
import { communicationCenterOptions } from '@/lib/communication-queries';
import { importStudentContacts } from '@/lib/communication.functions';
import { parseStudentGrid, gradeLabel, type StudentImportPreview } from '@/lib/student-contacts-import';
import { compareGradeLabels } from '@/lib/grade-order';

export function StudentContactsImport({onClose}:{onClose:()=>void}) {
  const save=useServerFn(importStudentContacts); const qc=useQueryClient();
  const [preview,setPreview]=useState<StudentImportPreview|null>(null); const [busy,setBusy]=useState(false); const [fileName,setFileName]=useState('');
  const read=async(file:File)=>{ if(file.size>5_000_000){toast.error('الملف أكبر من ٥ ميجابايت.');return;} setBusy(true); try{ const XLSX=await import('xlsx'); const wb=XLSX.read(await file.arrayBuffer(),{type:'array'}); const first=wb.SheetNames[0]; const ws=first?wb.Sheets[first]:undefined; if(!ws) throw new Error('الملف فارغ.'); const grid=XLSX.utils.sheet_to_json<unknown[]>(ws,{header:1,raw:false,defval:''}); setPreview(parseStudentGrid(grid)); setFileName(file.name);}catch(e){toast.error(e instanceof Error?e.message:'تعذر قراءة الملف.');setPreview(null);}finally{setBusy(false);} };
  const groups=preview?Object.entries(preview.valid.reduce<Record<string,number>>((a,r)=>{const k=gradeLabel(r);a[k]=(a[k]??0)+1;return a;},{})):[];
  const confirm=()=>{ if(!preview?.valid.length) return; setBusy(true); void save({data:{rows:preview.valid}}).then(async r=>{await qc.invalidateQueries({queryKey:communicationCenterOptions.queryKey});toast.success(`أُضيف ${r.saved} طالبًا إلى مركز التواصل`);onClose();}).catch(e=>toast.error(e.message)).finally(()=>setBusy(false)); };
  return <Dialog open onOpenChange={o=>{if(!o&&!busy)onClose();}}><DialogContent dir="rtl" className="max-h-[85dvh] max-w-2xl overflow-y-auto"><DialogTitle>رفع ملف الطلاب</DialogTitle><DialogDescription>ملف إكسل بالأعمدة: رقم الطالب، اسم الطالب، رقم الصف، رقم الفصل، رقم الجوال. الطالب الموجود مسبقًا يُحدَّث رقمه وصفه فقط.</DialogDescription>
  <label className="block"><span className="sr-only">ملف الطلاب</span><input aria-label="ملف الطلاب" type="file" accept=".xlsx,.xls" disabled={busy} onChange={e=>{const f=e.target.files?.[0]; if(f) void read(f);}} className="block w-full text-sm"/></label>
  {busy&&!preview&&<p className="flex items-center gap-2 text-sm"><Loader2 className="animate-spin"/>جارٍ قراءة الملف…</p>}
  {preview&&<div className="space-y-4"><p className="text-sm font-bold">{fileName}: {preview.valid.length} طالبًا جاهزًا للإضافة، {preview.problems.length} لن يُضاف.</p>
  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{groups.sort(([a],[b])=>compareGradeLabels(a,b)).map(([k,n])=><div key={k} className="rounded-[var(--radius-field)] border border-border p-2 text-sm"><b>{k}</b><span className="ms-2 text-muted-foreground">{n}</span></div>)}</div>
  {preview.problems.length>0&&<div className="rounded-[var(--radius-field)] border border-destructive/40 p-3 text-sm"><h3 className="mb-2 font-bold text-destructive">لن يُضاف</h3><ul className="space-y-1">{preview.problems.map(p=><li key={p.row}>السطر {p.row}: {p.name} — {p.reason}</li>)}</ul></div>}
  <Button disabled={busy||!preview.valid.length} onClick={confirm}>{busy?<Loader2 className="animate-spin"/>:<Save/>}تأكيد إضافة {preview.valid.length} طالبًا</Button></div>}
  </DialogContent></Dialog>;
}
export function StudentContactsImportButton() { const [open,setOpen]=useState(false); return <><Button variant="outline" size="sm" type="button" onClick={()=>setOpen(true)}><FileSpreadsheet/>رفع ملف الطلاب</Button>{open&&<StudentContactsImport onClose={()=>setOpen(false)}/>}</>; }
