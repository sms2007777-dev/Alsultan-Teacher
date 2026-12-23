import { useCallback,useEffect,useMemo,useRef,useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import QRCode from 'qrcode';
import { Camera,FileUp,Printer,Save,Trash2,X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { PrintHeader } from '@/components/print-header';
import { SheetsPrint } from '@/components/omr-grading';
import { printPageWithOptions } from '@/lib/print';
import { fiducialCenters,pageRows,paginateParts } from '@/lib/omr-layout';
import { readBubbles,scanRaster,type ReadAnswer } from '@/lib/omr-reader';
import { gradeName } from '@/lib/textbook-lessons';
import { yearLabel,formatMarks,testDetail,type TestDetail } from '@/lib/diagnostic-tests';
import { applicationDetail,configProblems,deliveryPart,METHODS,methodLabel,scoreSummary,type ApplicationDetail,type QuestionConfig } from '@/lib/diagnostic-delivery';
import { createDiagnosticStudentCodes } from '@/lib/diagnostic-delivery.functions';
const inp='w-full rounded-lg border border-border bg-background px-3 py-2 text-sm';
const ar=(n:number)=>n.toLocaleString('ar-SA');
const err=(message:string|undefined,fallback:string)=>message&&/[\u0600-\u06FF]/.test(message)?message:fallback;
const PRINT_CSS=`@page{size:A4 portrait;margin:12mm}.da-doc{direction:rtl;color:var(--print-ink);background:var(--print-paper);font-size:12pt;line-height:1.8}.da-doc h2{text-align:center;font-size:17pt;font-weight:800}.da-doc li{margin:12px 0;break-inside:avoid}.da-doc .da-essay{height:26mm;border-bottom:1px solid var(--print-ink)}.da-doc table{width:100%;border-collapse:collapse}.da-doc td,.da-doc th{border:1px solid var(--print-ink);padding:4px 6px;text-align:right}`;

type Props={testId:string;onClose:()=>void};
/** تطبيق اختبار بالطرق الثلاث: لقطة أسئلة ثابتة، نتائج واحدة، منع الإجابة الثانية عبر كل طريقة. */
export function DiagnosticApplication({testId,onClose}:Props){
 const [detail,setDetail]=useState<ApplicationDetail|null>(null);
 const [test,setTest]=useState<TestDetail|null>(null);
 const [failed,setFailed]=useState(false);
 const [methods,setMethods]=useState<string[]>(['paper','electronic','manual']);
 const [config,setConfig]=useState<QuestionConfig[]>([]);
 const [busy,setBusy]=useState('');
 const [codes,setCodes]=useState<{id:string;code:string}[]>([]);
 const [qr,setQr]=useState('');
 const [print,setPrint]=useState('');
 const [markStudent,setMarkStudent]=useState('');
 const [scan,setScan]=useState<{student:string;page:number;items:{q:string;answer:number|null;state:ReadAnswer['state']}[]}|null>(null);
 const [scanError,setScanError]=useState('');
 const printRef=useRef<HTMLDivElement>(null);
 const makeCodes=useServerFn(createDiagnosticStudentCodes);
 const load=useCallback(async()=>{
  const [a,t]=await Promise.all([supabase.rpc('diagnostic_application_detail',{_test:testId}),supabase.rpc('diagnostic_test_detail',{_id:testId})]);
  const parsed=testDetail.safeParse(t.data);
  if(a.error||t.error||!parsed.success){setFailed(true);return;}
  setTest(parsed.data);
  if(a.data){const p=applicationDetail.safeParse(a.data);if(!p.success){setFailed(true);return;}setDetail(p.data);}
  else {setDetail(null);setConfig((x)=>x.length?x:parsed.data.questions.map((q)=>({id:q.id,type:q.qtype==='choice'?'choice':q.qtype==='truefalse'?'truefalse':'essay',options:q.qtype==='truefalse'?['صح','خطأ']:['','','',''],correct:null})));}
 },[testId]);
 useEffect(()=>{void load();},[load]);
 const app=detail?.application;
 const part=useMemo(()=>app?deliveryPart(app.questions,app.subject):null,[app]);
 const students=detail?.students??[];
 const optionCount=Math.min(5,Math.max(2,...(app?.questions??[]).map((q)=>q.options.length)));
 const chosen=students.find((s)=>s.id===markStudent);
 const url=`https://sultan-vision-platform.lovable.app/answer/diagnostic?test=${testId}`;
 useEffect(()=>{let live=true;void QRCode.toDataURL(url,{width:256,margin:1}).then((q)=>{if(live)setQr(q);});return()=>{live=false;};},[url]);
 const ready=async()=>{
  if(configProblems(config).length)return;
  if(!confirm('تجهيز التطبيق؟ تثبت الأسئلة والإجابات الصحيحة ولا تُعدّل بعد بدء إجابات الطلاب.'))return;
  setBusy('جارٍ تجهيز التطبيق…');const r=await supabase.rpc('prepare_diagnostic_application',{_test:testId,_methods:methods,_config:config});setBusy('');
  if(r.error){toast.error(err(r.error.message,'تعذر تجهيز التطبيق'));return;}toast.success('التطبيق جاهز');await load();
 };
 const issueCodes=async()=>{
  if(!students.length)return;
  if(!confirm('إنشاء أرقام مشاركة خاصة للطلاب؟ الأرقام الجديدة تُلغي الأرقام السابقة، ولا تحذف إجاباتهم.'))return;
  setBusy('جارٍ إنشاء أرقام المشاركة…');
  try{setCodes(await makeCodes({data:{test:testId,students:students.map((s)=>s.id)}}));toast.success('أرقام المشاركة جاهزة؛ اطبعها ووزع لكل طالب رقمه فقط');}
  catch(e){toast.error(err(e instanceof Error?e.message:undefined,'تعذر إنشاء أرقام المشاركة'));}finally{setBusy('');}
 };
 const remove=async(id:string,version:number)=>{
  if(!confirm('حذف إجابة الطالب؟ يصبح بإمكانه الإجابة مرة جديدة بأي طريقة مفعلة.'))return;
  const r=await supabase.rpc('delete_diagnostic_attempt',{_test:testId,_student:id,_expected:version});
  if(r.error){toast.error(err(r.error.message,'تعذر حذف الإجابة'));return;}toast.success('حُذفت الإجابة');await load();
 };
 const readFile=async(file:File)=>{
  if(!app||!part||!part.question_count)return;
  setScanError('');setBusy('جارٍ قراءة الورقة…');
  try{
   const {fileRasters}=await import('@/lib/omr-files');
   let result=false;
   for await(const raster of fileRasters(file)){
    const pages=paginateParts([part],optionCount,false);
    const {aligned,identity}=await scanRaster(raster,{fiducials:(id)=>fiducialCenters(id.examId===testId?pageRows(pages[id.pageIndex]):undefined),candidates:pages.map((p)=>fiducialCenters(pageRows(p)))});
    if(identity.examId!==testId)throw new Error('الورقة تخص اختبارًا آخر');
    if(!students.some((s)=>s.id===identity.contactId))throw new Error('الطالب ليس ضمن فصولك في هذا الاختبار');
    const items=readBubbles(aligned,[part],optionCount,false,identity.pageIndex);
    const qs=app.questions.filter((q)=>q.type!=='essay');
    setScan({student:identity.contactId,page:identity.pageIndex,items:items.flatMap((i)=>{const q=qs[i.localIndex];return q?[i.answer!==null&&i.answer>=q.options.length?{q:q.id,answer:null,state:'uncertain' as const}:{q:q.id,answer:i.answer,state:i.state}]:[];})});result=true;break;
   }
   if(!result)throw new Error('لم تظهر ورقة قابلة للقراءة');
  }catch(e){setScanError(err(e instanceof Error?e.message:undefined,'تعذرت قراءة الورقة؛ استخدم صورة أوضح'));}finally{setBusy('');}
 };
 const saveScan=async()=>{
  if(!scan)return;
  setBusy('جارٍ حفظ القراءة…');const r=await supabase.rpc('save_diagnostic_paper',{_test:testId,_student:scan.student,_page:scan.page,_answers:scan.items.map((i)=>({id:i.q,answer:i.answer,state:i.state}))});setBusy('');
  if(r.error){toast.error(err(r.error.message,'تعذر حفظ القراءة'));return;}setScan(null);toast.success('حُفظت القراءة في النتائج الموحدة');await load();
 };
 if(failed)return <p role="alert" className="text-sm text-destructive">تعذر فتح تطبيق الاختبار.</p>;
 if(!test)return <p role="status" className="text-sm">جارٍ تحميل تطبيق الاختبار…</p>;
 return <section aria-label="تطبيق الاختبار" dir="rtl" className="space-y-4">
  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3"><div className="min-w-0"><h2 className="font-display text-xl font-bold">تطبيق الاختبار — {test.test.title}</h2><p className="mt-1 text-sm text-muted-foreground">{test.test.subject} · {gradeName(test.test.grade)} · {yearLabel(test.test.academic_year)}</p></div><Button variant="outline" size="sm" onClick={onClose}>رجوع للاختبارات</Button></div>
  {!app?<div className="space-y-4 rounded-2xl border border-border bg-card p-4">
   <p className="text-sm leading-7">حدد طرق الإجابة وإعداد تصحيح كل سؤال. الموضوعي يحتاج الخيارات والإجابة الصحيحة، والمقالي يكمل المعلم درجته. يبقى الطالب بإجابة واحدة مهما تعددت الطرق.</p>
   <fieldset><legend className="font-bold text-sm">طرق الإجابة</legend><div className="mt-2 flex flex-wrap gap-3">{METHODS.map((m)=><label key={m.value} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={methods.includes(m.value)} onChange={()=>setMethods((x)=>x.includes(m.value)?x.filter((v)=>v!==m.value):[...x,m.value])}/>{m.label}</label>)}</div></fieldset>
   {test.questions.map((q,i)=>{const c=config[i];if(!c)return null;const set=(p:Partial<QuestionConfig>)=>setConfig((x)=>x.map((r,n)=>n===i?{...r,...p}:r));return <div key={q.id} className="space-y-2 rounded-xl border border-border p-3 text-sm">
    <p className="whitespace-pre-wrap"><b>{ar(i+1)}.</b> {q.text} <b>({formatMarks(Math.round(q.marks*100))} د)</b></p>
    <select aria-label={`تصحيح السؤال ${i+1}`} value={c.type} onChange={(e)=>set({type:e.target.value,options:e.target.value==='truefalse'?['صح','خطأ']:['','','',''],correct:null})} className={inp}><option value="essay">مقالي / رصد المعلم</option><option value="choice">اختيار من متعدد — تصحيح آلي</option><option value="truefalse">صح وخطأ — تصحيح آلي</option></select>
    {c.type!=='essay'&&<><div className="grid gap-2 sm:grid-cols-2">{c.options.map((o,n)=><input key={n} aria-label={`السؤال ${i+1} الخيار ${n+1}`} value={o} maxLength={500} onChange={(e)=>set({options:c.options.map((v,j)=>j===n?e.target.value:v)})} placeholder={`الخيار ${n+1}`} className={inp}/>)}</div><select aria-label={`الإجابة الصحيحة للسؤال ${i+1}`} value={c.correct??''} onChange={(e)=>set({correct:e.target.value===''?null:Number(e.target.value)})} className={inp}><option value="">اختر الإجابة الصحيحة</option>{c.options.map((o,n)=><option key={n} value={n}>{String.fromCharCode(65+n)} — {o||`الخيار ${n+1}`}</option>)}</select></>}
   </div>;})}
   {configProblems(config).length>0&&<p role="alert" className="text-sm text-destructive">{configProblems(config).join(' · ')}</p>}
   <Button disabled={!!busy||!methods.length||configProblems(config).length>0} onClick={()=>void ready()}>{busy||'تجهيز طرق الإجابة'}</Button>
  </div>:<>
   <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
    <p className="text-sm leading-7">الطرق المفعّلة: {app.methods.map(methodLabel).join(' · ')}. الإجابة الأولى تحجز نتيجة الطالب؛ يمنع الورقي والإلكتروني واليدوي أي إجابة ثانية حتى حذف السابقة.</p>
    <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>setPrint('questions')}><Printer/>ورقة الأسئلة</Button>{app.methods.includes('paper')&&part&&part.question_count>0&&<Button variant="outline" onClick={()=>setPrint('sheets')}><Printer/>ورقة الإجابة OMR</Button>}{app.methods.includes('electronic')&&<Button disabled={!!busy} variant="outline" onClick={()=>void issueCodes()}>أرقام المشاركة الخاصة</Button>}</div>
    {app.methods.includes('electronic')&&<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]"><div className="min-w-0"><p className="text-sm font-bold">الرابط الإلكتروني والباركود</p><input aria-label="رابط الاختبار الإلكتروني" readOnly value={url} className={`${inp} mt-2`} dir="ltr"/><p className="mt-1 text-xs leading-6 text-muted-foreground">أرسل الرابط والباركود، ووزّع رقمًا خاصًا لكل طالب. الرابط وحده لا يعرض أسماء الطلاب أو نتائجهم. احفظ الأرقام الآن؛ لا تظهر بعد إغلاق الشاشة.</p><Button variant="ghost" size="sm" onClick={()=>void navigator.clipboard.writeText(url).then(()=>toast.success('نُسخ الرابط'))}>نسخ الرابط</Button></div>{qr&&<img src={qr} alt="باركود الاختبار الإلكتروني" width={140} height={140} className="h-36 w-36"/>}</div>}
    {!!codes.length&&<><div className="max-h-72 overflow-auto"><table aria-label="أرقام المشاركة الخاصة" className="w-full text-sm"><thead><tr><th className="text-start">الطالب</th><th className="text-start">الفصل</th><th className="text-start">رقم المشاركة</th></tr></thead><tbody>{codes.map((r)=>{const s=students.find((x)=>x.id===r.id);return <tr key={r.id}><td className="p-2">{s?.name}</td><td>{s?.section}</td><td dir="ltr" className="p-2 font-mono text-xs">{r.code}</td></tr>;})}</tbody></table></div><Button variant="outline" size="sm" onClick={()=>setPrint('codes')}><Printer/>طباعة أرقام المشاركة</Button></>}
   </div>
   {app.methods.includes('paper')&&part&&part.question_count>0&&<div className="space-y-3 rounded-2xl border border-border bg-card p-4"><h3 className="font-bold">قراءة ورقة الإجابة — OMR الموجود</h3><p className="text-xs leading-6 text-muted-foreground">تُقرأ الورقة بالمحرك نفسه. نواتج الأسئلة ودرجاتها تنتقل تلقائيًا، والمقالي يكمل المعلم درجته في النتيجة نفسها. راجع التظليل غير الواضح قبل الحفظ.</p><div className="flex flex-wrap gap-2"><Button asChild variant="outline"><label className="cursor-pointer"><FileUp/>رفع ورقة الإجابة<input type="file" aria-label="رفع ورقة الإجابة" hidden accept="application/pdf,image/*" disabled={!!busy} onChange={(e)=>{const f=e.target.files?.[0];e.target.value='';if(f)void readFile(f);}}/></label></Button><Button asChild variant="outline"><label className="cursor-pointer"><Camera/>تصوير ورقة الإجابة<input type="file" aria-label="تصوير ورقة الإجابة" hidden accept="image/*" capture="environment" disabled={!!busy} onChange={(e)=>{const f=e.target.files?.[0];e.target.value='';if(f)void readFile(f);}}/></label></Button></div>{scanError&&<p role="alert" className="text-sm text-destructive">{scanError}</p>}{scan&&<div className="space-y-2"><p className="font-bold text-sm">{students.find((s)=>s.id===scan.student)?.name} — الصفحة {ar(scan.page+1)}</p>{scan.items.map((r,i)=><label key={r.q} className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-2 text-sm"><span>{i+1}. {app.questions.find((q)=>q.id===r.q)?.text}{r.state==='uncertain'||r.state==='multiple'?<b className="block text-gold">تحتاج مراجعة</b>:null}</span><select aria-label={`مراجعة إجابة السؤال ${i+1}`} value={r.answer??''} onChange={(e)=>setScan((s)=>s?{...s,items:s.items.map((x,j)=>j===i?{...x,answer:e.target.value===''?null:Number(e.target.value),state:e.target.value===''?'blank':'marked'}:x)}:s)} className={inp}><option value="">فارغة</option>{app.questions.find((q)=>q.id===r.q)?.options.map((o,n)=><option key={n} value={n}>{String.fromCharCode(65+n)} — {o}</option>)}</select></label>)}<Button disabled={!!busy||scan.items.some((r)=>r.state==='multiple'||r.state==='uncertain')} onClick={()=>void saveScan()}>حفظ القراءة</Button><Button variant="ghost" onClick={()=>setScan(null)}>إلغاء القراءة</Button></div>}</div>}
   {busy&&<p role="status" className="text-sm">{busy}</p>}
   <div className="rounded-2xl border border-border bg-card p-4"><h3 className="font-bold">النتائج الموحدة والرصد اليدوي</h3><p className="mt-1 text-xs leading-6 text-muted-foreground">{ar(students.filter((s)=>s.attempt).length)} من {ar(students.length)} طالبًا أجابوا. لا يظهر مجموع نهائي حتى تكتمل درجات جميع الأسئلة.</p><div className="mt-3 overflow-auto"><table aria-label="نتائج الاختبار الموحدة" className="w-full text-sm"><thead><tr>{['الطالب','الفصل','الطريقة','الدرجة','المتبقي','الإجراءات'].map((h)=><th key={h} className="border-b border-border p-2 text-start">{h}</th>)}</tr></thead><tbody>{students.map((s)=>{const sum=scoreSummary(s.attempt?.scores??{},app.questions);return <tr key={s.id} data-testid="delivery-student"><td className="min-w-40 border-b border-border p-2">{s.name}</td><td className="p-2">{s.section}</td><td className="p-2">{s.attempt?methodLabel(s.attempt.method):'لم يجب'}</td><td className="p-2">{s.attempt?`${formatMarks(Math.round(sum.total*100))} / ${formatMarks(Math.round(sum.maximum*100))}`:'—'}</td><td className="p-2">{s.attempt?(sum.missing?`${ar(sum.missing)} أسئلة — غير مكتمل`:'مكتمل'):'—'}</td><td className="min-w-36 p-2"><div className="flex flex-wrap gap-1">{(s.attempt||app.methods.includes('manual'))&&<Button size="sm" variant="outline" onClick={()=>setMarkStudent(s.id)}>{s.attempt?'فتح الإجابة / إكمال':'رصد الدرجات'}</Button>}{s.attempt&&<Button variant="ghost" size="sm" aria-label={`حذف إجابة ${s.name}`} onClick={()=>{if(s.attempt)void remove(s.id,s.attempt.version);}}><Trash2/></Button>}</div></td></tr>;})}</tbody></table></div></div>
   {chosen&&<MarksDialog student={chosen} questions={app.questions} testId={testId} onClose={()=>setMarkStudent('')} onSaved={()=>{setMarkStudent('');void load();}}/>}
   {print==='sheets'&&part&&<SheetsPrint exam={{id:app.id,title:app.title,subject:app.subject,grade:gradeName(app.grade).replace('الصف ',''),section:'',teacher_id:null,teacher_name:'',academic_year:String(app.academic_year),question_count:part.question_count,option_count:optionCount,answer_key:part.answer_key,locked:true,parts:[part],restart_numbering:false,essay_questions:[]}} mode="students" students={students.map((s)=>({id:s.id,name:s.name,grade:gradeName(app.grade),section:s.section}))} onDone={()=>setPrint('')}/>}
   {(print==='questions'||print==='codes')&&<div role="dialog" aria-modal="true" aria-label="طباعة الاختبار" className="fixed inset-0 z-[100] overflow-auto bg-background p-4"><div className="mb-4 flex gap-2"><Button variant="outline" onClick={()=>setPrint('')}>إغلاق الطباعة</Button><Button onClick={()=>{if(printRef.current)void printPageWithOptions({source:printRef.current,printCss:PRINT_CSS}).catch(()=>toast.error('تعذر تجهيز الطباعة'));}}>طباعة / حفظ PDF</Button></div><style>{PRINT_CSS}</style><div className="overflow-auto"><div ref={printRef} className="da-doc mx-auto w-[186mm] p-4"><PrintHeader/><h2>{app.title}</h2><p className="text-center">{app.subject} — {gradeName(app.grade)} — {yearLabel(app.academic_year)}</p>{print==='questions'?<><p>اسم الطالب: .................................... الفصل: ............</p><ol>{app.questions.map((q,i)=><li key={q.id}><p className="whitespace-pre-wrap"><b>{ar(i+1)}.</b> {q.text} ({formatMarks(Math.round(q.marks*100))} درجات)</p>{q.type==='essay'?<div className="da-essay"/>:<div className="grid grid-cols-2">{q.options.map((o,n)=><p key={n}>{String.fromCharCode(65+n)}. {o}</p>)}</div>}</li>)}</ol><p className="text-sm">في ورقة OMR: الأسئلة الموضوعية فقط وبترتيبها في هذه الورقة؛ يكتب الطالب إجابة المقالي هنا.</p></>:<><p>أرقام خاصة: يوزّع المعلم لكل طالب رقمه وحده. {url}</p><table><thead><tr><th>الطالب</th><th>الفصل</th><th>رقم المشاركة</th></tr></thead><tbody>{codes.map((r)=><tr key={r.id}><td>{students.find((s)=>s.id===r.id)?.name}</td><td>{students.find((s)=>s.id===r.id)?.section}</td><td dir="ltr">{r.code}</td></tr>)}</tbody></table></>}</div></div></div>}
  </>}
 </section>;
}
function MarksDialog({student,questions,testId,onClose,onSaved}:{student:ApplicationDetail['students'][number];questions:ApplicationDetail['application']['questions'];testId:string;onClose:()=>void;onSaved:()=>void}){
 const [scores,setScores]=useState<Record<string,string>>(Object.fromEntries(questions.map((q)=>[q.id,student.attempt?.scores[q.id]==null?'':String(student.attempt.scores[q.id])])));
 const [busy,setBusy]=useState(false);
 const invalid=questions.some((q)=>scores[q.id]!==''&&(!Number.isFinite(Number(scores[q.id]))||Number(scores[q.id])<0||Number(scores[q.id])>q.marks));
 const save=async()=>{setBusy(true);const r=await supabase.rpc('save_diagnostic_marks',{_test:testId,_student:student.id,_expected:student.attempt?.version??0,_scores:Object.fromEntries(questions.map((q)=>[q.id,scores[q.id]===''?null:Number(scores[q.id])]))});setBusy(false);if(r.error){toast.error(err(r.error.message,'تعذر حفظ الدرجات'));return;}toast.success('حُفظت الدرجات في النتيجة نفسها');onSaved();};
 return <div role="dialog" aria-modal="true" aria-label="رصد درجات الطالب" className="fixed inset-0 z-50 overflow-auto bg-foreground/40 p-3 sm:p-8"><div className="mx-auto max-w-4xl space-y-3 rounded-2xl border border-border bg-card p-4" dir="rtl"><h2 className="font-display text-lg font-bold">{student.name} — رصد درجات الأسئلة</h2><p className="text-xs text-muted-foreground">{student.attempt?`إكمال الإجابة السابقة (${methodLabel(student.attempt.method)})، وليس إجابة ثانية.`:'إجابة يدوية جديدة.'} تُترك الدرجة غير المرصودة فارغة ولا تُعتبر صفرًا.</p><div className="overflow-auto"><table aria-label="درجات الطالب لكل سؤال" className="w-full text-sm"><thead><tr>{['السؤال','إجابة الطالب','الدرجة','الحد الأعلى'].map((h)=><th key={h} className="p-2 text-start">{h}</th>)}</tr></thead><tbody>{questions.map((q,i)=><tr key={q.id}><td className="min-w-64 border-b border-border p-2 leading-7">{i+1}. {q.text}</td><td className="min-w-36 p-2">{(()=>{const a=student.attempt?.answers[q.id];return typeof a==='number'?q.options[a]??'—':typeof a==='string'?a:'—';})()}</td><td className="p-2"><input aria-label={`رصد درجة السؤال ${i+1}`} inputMode="decimal" value={scores[q.id]??''} onChange={(e)=>setScores((s)=>({...s,[q.id]:e.target.value}))} className={`${inp} w-24`}/></td><td className="p-2">{q.marks}</td></tr>)}</tbody></table></div>{invalid&&<p role="alert" className="text-sm text-destructive">يجب أن تكون الدرجة بين صفر ودرجة السؤال.</p>}<div className="flex justify-end gap-2"><Button disabled={busy} variant="outline" onClick={onClose}>إغلاق</Button><Button disabled={busy||invalid} onClick={()=>void save()}><Save/>حفظ الدرجات</Button></div></div></div>;
}
