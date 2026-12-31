import { ServiceTile } from "@/components/record-presentation";
import { StrategyReportBuilder } from "@/components/strategy-report-builder";
import { LessonKitBuilder } from "@/components/lesson-kit-builder";
import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowRight, BookOpen, Folder, FolderOpen, Download, Eye, FileText, LibraryBig, Pencil, Printer, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PdfPages } from "@/components/pdf-pages";
import { EvidenceThumbnail } from "@/components/evidence-thumbnail";
import { LibraryImport } from "@/components/library-import";
import { GRADES, SUBJECTS, validClassification, worksheetSelectionReady, type LibraryKind } from "@/lib/educational-library";
import type { Database } from "@/integrations/supabase/types";
import { printLibraryPdf } from "@/lib/library-pdf";
import { openPreparedUrl, reservePrintWindow } from "@/lib/print";

type Resource = Database["public"]["Tables"]["educational_resources"]["Row"];
const resourcesQuery = queryOptions({queryKey:["educational-library"],queryFn:async()=>{
  const rows:Resource[]=[];
  for(let from=0;;from+=500){const {data,error}=await supabase.from("educational_resources").select("*").order("created_at",{ascending:false}).order("id").range(from,from+499);if(error)throw error;rows.push(...(data??[]));if(!data||data.length<500)break;}
  return rows;
}});
export const Route = createFileRoute("/_authenticated/educational-library")({
  head:()=>({meta:[{title:"المكتبة التعليمية الذكية | منصة السلطان"},{name:"description",content:"بنك المصادر التعليمي المشترك: استراتيجيات تدريس لجميع الصفوف وأوراق عمل للصفوف الابتدائية."},{property:"og:title",content:"المكتبة التعليمية الذكية | منصة السلطان"},{property:"og:description",content:"استراتيجيات تدريس عامة وأوراق عمل مصنفة حسب الصف والفصل الدراسي."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"}]}),
  loader:({context})=>context.queryClient.ensureQueryData(resourcesQuery),
  component:EducationalLibrary,
});
function EducationalLibrary(){
  const {isAdmin}=Route.useRouteContext();
  const {data:resources,refetch}=useSuspenseQuery(resourcesQuery);
  const [kind,setKind]=useState<LibraryKind>("strategy");
  const [subject,setSubject]=useState<string|null>(null);
  const [grade,setGrade]=useState<number|null>(null);
  const [semester,setSemester]=useState<number|null>(null);
  const [search,setSearch]=useState("");
  const [importOpen,setImportOpen]=useState(false);
  const [reviewCount,setReviewCount]=useState(0);
  const [view,setView]=useState<{item:Resource;url:string}|null>(null);
  const [edit,setEdit]=useState<Resource|null>(null);
  const [working,setWorking]=useState(false);
  const [folder,setFolder]=useState<string|null>(null);
  const [picked,setPicked]=useState<Set<string>>(new Set());
  const folderOf=(r:Resource)=>r.folder||"أوراق عمل بدون مجلد";
  const selectionReady=kind==="strategy"||worksheetSelectionReady(grade,semester,subject);
  const filtered=selectionReady?resources.filter(r=>r.kind===kind&&(kind!=="worksheet"||r.subject===subject&&r.grade===grade&&r.semester===semester)&&`${r.title} ${r.subject??""} ${r.grade?GRADES[r.grade-1]:""} ${r.grade??""} ${r.semester===1?"الأول":"الثاني"}`.includes(search.trim())):[];
  async function url(r:Resource){const {data,error}=await supabase.storage.from("educational-library").createSignedUrl(r.file_path,3600);if(error||!data)throw new Error("تعذر فتح المصدر");return data.signedUrl;}
  async function open(r:Resource,action:"preview"|"open"|"download"|"print"){
    if(action==="open"){try{await openPreparedUrl(()=>url(r),"فتح المصدر");}catch(e){toast.error(e instanceof Error?e.message:"تعذر فتح المصدر");}return;}
    const tab=action==="print"?reservePrintWindow():null;
    try{
      const signed=await url(r);
      if(action==="preview")setView({item:r,url:signed});
      else if(action==="download") {const response=await fetch(signed);if(!response.ok)throw new Error("تعذر التحميل");const object=URL.createObjectURL(await response.blob());const a=document.createElement("a");a.href=object;a.download=`${r.title}.pdf`;a.click();setTimeout(()=>URL.revokeObjectURL(object),10000);}
      else if(tab!==null){const response=await fetch(signed);if(!response.ok)throw new Error("تعذر تجهيز الطباعة");await printLibraryPdf(await response.blob(),tab);}
      else toast.error("اسمح بفتح نافذة المصدر لعرضه وطباعته");
    }catch(e){tab?.close();toast.error(e instanceof Error?e.message:"تعذر فتح المصدر");}
  }
  const folders=kind==="worksheet"?[...new Map(filtered.map(r=>[folderOf(r),filtered.filter(x=>folderOf(x)===folderOf(r))])).entries()]:[];
  const shown=kind==="worksheet"?(folder?filtered.filter(r=>folderOf(r)===folder).sort((a,b)=>a.title.localeCompare(b.title,"ar",{numeric:true})):[]):filtered;
  async function printPicked(){
    const list=shown.filter(r=>picked.has(r.id)); if(!list.length){toast.error("اختر الأوراق المطلوبة للطباعة");return;}
    const tab=reservePrintWindow(); if(tab===null){toast.error("اسمح بفتح نافذة الطباعة");return;}
    setWorking(true);
    try{const {PDFDocument}=await import("pdf-lib");const out=await PDFDocument.create();
      for(const r of list){const res=await fetch(await url(r));if(!res.ok)throw new Error("تعذر تجهيز الطباعة");const src=await PDFDocument.load(await res.arrayBuffer());for(const pg of await out.copyPages(src,src.getPageIndices()))out.addPage(pg);}
      await printLibraryPdf(new Blob([new Uint8Array(await out.save())],{type:"application/pdf"}),tab);
    }catch(e){tab?.close();toast.error(e instanceof Error?e.message:"تعذرت الطباعة");}finally{setWorking(false);}
  }
  async function saveEdit(){if(!edit)return;if(!edit.title.trim()||!validClassification(edit.kind as LibraryKind,edit.subject,edit.grade,edit.semester)){toast.error("أكمل العنوان والتصنيف");return;}setWorking(true);try{const {data,error}=await supabase.from("educational_resources").update({title:edit.title.trim(),subject:edit.kind==="worksheet"?edit.subject:null,grade:edit.kind==="worksheet"?edit.grade:null,semester:edit.kind==="worksheet"?edit.semester:null}).eq("id",edit.id).eq("updated_at",edit.updated_at).select("id");if(error)throw error;if(!data?.length)throw new Error("تغير المصدر أثناء التعديل؛ افتحه مجددًا");setEdit(null);await refetch();toast.success("حُفظ العنوان والتصنيف");}catch(e){toast.error(e instanceof Error?e.message:"تعذر التعديل");}finally{setWorking(false);}}
  async function remove(r:Resource){if(!confirm(`حذف «${r.title}» من المكتبة؟`))return;try{const {error}=await supabase.storage.from("educational-library").remove([r.file_path]);if(error)throw error;const {error:rowError}=await supabase.from("educational_resources").delete().eq("id",r.id);if(rowError)throw rowError;await refetch();toast.success("حُذف المصدر");}catch{toast.error("تعذر إكمال الحذف؛ أعد المحاولة");}}
  return <main dir="rtl" className="min-h-screen bg-background text-foreground">
    <header className="border-b border-border bg-card"><div className="mx-auto max-w-7xl px-4 py-5 sm:px-8"><Link to="/dashboard" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowRight className="h-4 w-4"/>الرئيسية</Link><div className="mt-5 flex items-center gap-4"><div className="section-nav-glyph h-14 w-14 shrink-0"><LibraryBig className="h-7 w-7"/></div><div className="min-w-0"><h1 className="text-2xl sm:text-3xl font-extrabold leading-relaxed">المكتبة التعليمية الذكية</h1><div className="mt-1 text-sm text-muted-foreground">منصة السلطان المدرسية</div></div></div></div></header>
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 space-y-6">
      <div className="grid grid-cols-2 gap-3">{([{id:"strategy" as const,title:"استراتيجيات التدريس",icon:BookOpen},{id:"worksheet" as const,title:"أوراق العمل",icon:FileText}]).map(s=><ServiceTile asChild legacy key={s.id}><Button key={s.id} variant="ghost" aria-pressed={kind===s.id} onClick={()=>{setKind(s.id);setSearch("");setFolder(null);setPicked(new Set());}} className={`section-nav-card h-auto min-h-28 p-3 sm:p-5 flex-col sm:flex-row whitespace-normal text-center sm:text-start ${kind===s.id?"border-primary ring-1 ring-primary":""}`}><s.icon className="h-7 w-7 shrink-0 text-primary"/><div><h2 className="font-bold text-base sm:text-xl">{s.title}</h2><span className="text-sm text-muted-foreground">{resources.filter(r=>r.kind===s.id).length} مصدر</span></div></Button></ServiceTile>)}</div>
      {kind==="worksheet"&&<div className="grid gap-4 sm:grid-cols-3"><label className="space-y-2 text-sm font-bold"><span>الصف</span><select aria-label="اختيار الصف" className="w-full h-11 rounded-md border border-input bg-background px-3" value={grade??""} onChange={e=>{setGrade(Number(e.target.value)||null);setSemester(null);setSubject(null);}}><option value="">اختر الصف</option>{GRADES.map((g,i)=><option key={g} value={i+1}>الصف {g}</option>)}</select></label><label className="space-y-2 text-sm font-bold"><span>الفصل الدراسي</span><select aria-label="اختيار الفصل الدراسي" disabled={!grade} className="w-full h-11 rounded-md border border-input bg-background px-3 disabled:opacity-50" value={semester??""} onChange={e=>{setSemester(Number(e.target.value)||null);setSubject(null);}}><option value="">اختر الفصل الدراسي</option><option value="1">الأول</option><option value="2">الثاني</option></select></label><label className="space-y-2 text-sm font-bold"><span>المادة</span><select aria-label="اختيار المادة" disabled={!semester} className="w-full h-11 rounded-md border border-input bg-background px-3 disabled:opacity-50" value={subject??""} onChange={e=>{setSubject(e.target.value||null);setFolder(null);setPicked(new Set());}}><option value="">اختر المادة</option>{SUBJECTS.map(sub=><option key={sub} value={sub}>{sub}</option>)}</select></label></div>}
      <LessonKitBuilder/>
      {kind==="strategy"&&<StrategyReportBuilder/>}
      <div className="flex flex-wrap gap-3 items-center"><div className="relative min-w-0 flex-1 basis-64"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground"/><Input aria-label="البحث في المكتبة" className="pr-10" placeholder="ابحث باسم الاستراتيجية أو الدرس أو المادة أو الصف" value={search} onChange={e=>setSearch(e.target.value)}/></div>{isAdmin&&<><Button variant="outline" onClick={()=>setImportOpen(!importOpen)}>{importOpen?<X className="h-4 w-4"/>:<Eye className="h-4 w-4"/>}{importOpen?"إغلاق المراجعة":`المراجعة (${reviewCount})`}</Button><Button disabled={!selectionReady} onClick={()=>setImportOpen(true)}><LibraryBig className="h-4 w-4"/>إضافة مصادر</Button></>}</div>
      {isAdmin&&<div className={importOpen?"":"hidden"}><LibraryImport kind={kind} subject={subject} grade={grade} semester={semester} onSaved={()=>void refetch()} onReviewCount={setReviewCount}/></div>}
      <div className="flex justify-between items-center border-b border-border pb-3"><h2 className="font-bold text-lg">{kind==="strategy"?"استراتيجيات التدريس":`أوراق العمل${subject?` · ${subject}`:""}${grade?` · الصف ${GRADES[grade-1]}`:""}`}</h2><span className="text-sm text-muted-foreground">{filtered.length} مصدر</span></div>
      {kind==="worksheet"&&selectionReady&&!folder&&filtered.length>0&&<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{folders.map(([name,list])=><ServiceTile asChild legacy key={name}><button key={name} onClick={()=>{setFolder(name);setPicked(new Set());}} className="section-nav-card group min-h-0 p-4 text-right"><div className="section-nav-glyph h-10 w-10"><Folder className="h-5 w-5"/></div><div className="min-w-0 flex-1"><h3 className="text-lg font-extrabold leading-7 break-words">{name}</h3><p className="text-xs text-muted-foreground">{list.length} ورقة</p></div></button></ServiceTile>)}</div>}
      {kind==="worksheet"&&folder&&<div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-3"><Button variant="outline" size="sm" onClick={()=>{setFolder(null);setPicked(new Set());}}><ArrowRight className="h-4 w-4"/>المجلدات</Button><FolderOpen className="h-5 w-5 text-primary"/><b className="min-w-0 flex-1 break-words">{folder}</b><Button variant="outline" size="sm" onClick={()=>setPicked(picked.size===shown.length?new Set():new Set(shown.map(r=>r.id)))}>{picked.size===shown.length?"إلغاء التحديد":"تحديد الكل"}</Button><Button size="sm" disabled={working||!picked.size} onClick={()=>void printPicked()}><Printer className="h-4 w-4"/>طباعة المحدد ({picked.size})</Button></div>}
      {kind==="worksheet"&&selectionReady&&!folder&&filtered.length>0?null:!shown.length?<div className="py-16 text-center text-muted-foreground"><LibraryBig className="mx-auto h-14 w-14 text-gold mb-4"/><p>{!selectionReady?"الصف ← الفصل الدراسي ← المادة":search?"لا توجد مصادر تطابق البحث":"لا توجد مصادر محفوظة في هذا القسم حتى الآن"}</p></div>:<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{shown.map(r=><article key={r.id} className={`relative rounded-lg overflow-hidden border bg-card transition-shadow hover:shadow-md ${picked.has(r.id)?"border-primary ring-2 ring-primary":"border-border"}`}>{folder&&<label className="absolute right-2 top-2 z-10 flex items-center gap-1 rounded-md bg-card px-2 py-1 text-xs font-bold shadow"><input type="checkbox" aria-label={`اختيار ${r.title}`} checked={picked.has(r.id)} onChange={()=>setPicked(prev=>{const n=new Set(prev);if(n.has(r.id))n.delete(r.id);else n.add(r.id);return n;})}/>اختيار</label>}<div className="aspect-[4/3] bg-muted overflow-hidden"><EvidenceThumbnail path={r.file_path} name={`${r.title}.pdf`} mime="application/pdf" bucket="educational-library" onOpen={()=>void open(r,"preview")}/></div><div className="p-4"><h3 className="font-bold leading-7 break-words">{r.title}</h3><p className="mt-1 text-xs text-muted-foreground">{r.kind==="worksheet"?`الصف ${GRADES[(r.grade??1)-1]} · الفصل الدراسي ${r.semester===1?"الأول":"الثاني"} · ${r.subject??"بدون مادة"}`:"استراتيجية تدريس"} · {r.page_count} صفحة</p><div className="mt-4 flex flex-wrap gap-1">{([{action:"preview" as const,icon:Eye,label:"معاينة"},{action:"open" as const,icon:BookOpen,label:"فتح"},{action:"download" as const,icon:Download,label:"تحميل"},{action:"print" as const,icon:Printer,label:"طباعة"}]).map(a=><Button key={a.action} size="icon" variant="outline" title={a.label} aria-label={`${a.label} ${r.title}`} onClick={()=>void open(r,a.action)}><a.icon className="h-4 w-4"/></Button>)}{isAdmin&&<><Button size="icon" variant="ghost" title="تعديل" aria-label={`تعديل ${r.title}`} onClick={()=>setEdit({...r})}><Pencil className="h-4 w-4"/></Button><Button size="icon" variant="ghost" title="حذف" aria-label={`حذف ${r.title}`} onClick={()=>void remove(r)}><Trash2 className="h-4 w-4"/></Button></>}</div></div></article>)}</div>}
    </div>
    <Dialog open={!!view} onOpenChange={o=>{if(!o)setView(null);}}><DialogContent dir="rtl" className="max-w-4xl max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{view?.item.title}</DialogTitle></DialogHeader>{view&&<PdfPages url={view.url} title={view.item.title}/>}</DialogContent></Dialog>
    <Dialog open={!!edit} onOpenChange={o=>{if(!o)setEdit(null);}}><DialogContent dir="rtl"><DialogHeader><DialogTitle>تعديل المصدر</DialogTitle></DialogHeader>{edit&&<><label className="text-sm">العنوان<Input aria-label="عنوان المصدر" value={edit.title} onChange={e=>setEdit({...edit,title:e.target.value})}/></label>{edit.kind==="worksheet"&&<div className="grid grid-cols-2 gap-3"><label className="text-sm">الصف<select className="w-full h-10 border border-input rounded-md bg-background px-2" aria-label="صف المصدر" value={edit.grade??""} onChange={e=>setEdit({...edit,grade:Number(e.target.value)})}><option value="">اختر الصف</option>{GRADES.map((g,i)=><option key={g} value={i+1}>{g}</option>)}</select></label><label className="text-sm">الفصل الدراسي<select className="w-full h-10 border border-input rounded-md bg-background px-2" aria-label="فصل المصدر" value={edit.semester??""} onChange={e=>setEdit({...edit,semester:Number(e.target.value)})}><option value="">اختر الفصل</option><option value="1">الأول</option><option value="2">الثاني</option></select></label><label className="text-sm col-span-2">المادة<select className="w-full h-10 border border-input rounded-md bg-background px-2" aria-label="مادة المصدر" value={edit.subject??""} onChange={e=>setEdit({...edit,subject:e.target.value||null})}><option value="">اختر المادة</option>{SUBJECTS.map(sub=><option key={sub} value={sub}>{sub}</option>)}</select></label></div>}<Button disabled={working} onClick={()=>void saveEdit()}>حفظ التعديل</Button></>}</DialogContent></Dialog>
  </main>;
}