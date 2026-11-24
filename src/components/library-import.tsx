import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, CopyPlus, LoaderCircle, Pause, Play, Plus, Save, Scissors, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { analyzeLibraryPage } from "@/lib/educational-library.functions";
import { draftStore, digest, GRADES, SUBJECTS, splitRegion, librarySaveIssues, libraryDraftsForKind, libraryProcessingPages, type LibraryReadingMode, type DraftSheet, type LibraryDraft, type LibraryKind, type Region } from "@/lib/educational-library";
import { cropThumbnail, exportLibrarySheet, openLibraryPdf, renderLibraryPage } from "@/lib/library-pdf";

const selectCls = "h-10 min-w-0 w-full rounded-md border border-input bg-background px-2 text-sm";
export function LibraryImport({ kind, subject, grade, semester, onSaved, onReviewCount }: { kind: LibraryKind; subject: string | null; grade: number | null; semester: number | null; onSaved: () => void; onReviewCount: (count: number) => void }) {
  const analyze = useServerFn(analyzeLibraryPage);
  const [drafts, setDrafts] = useState<LibraryDraft[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [readingMode, setReadingMode] = useState<LibraryReadingMode>("local");
  const [folderName, setFolderName] = useState("");
  const folderInput = useRef<HTMLInputElement>(null);
  const folderFor = (file: File) => folderName.trim() || file.name.replace(/\.pdf$/i, "");
  const [status, setStatus] = useState("");
  const [crop, setCrop] = useState<{ draft: LibraryDraft; sheet: DraftSheet; region: Region; image: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const stop = useRef(false);
  const latest = useRef<LibraryDraft[]>([]);
  const [restored, setRestored] = useState(false);
  useEffect(() => { draftStore("read").then(rows => { latest.current=rows; setDrafts(rows); }).catch(e => toast.error(e.message)); }, []);
  useEffect(() => {
    const rows = libraryDraftsForKind(drafts, kind);
    onReviewCount(rows.length);
    if (!rows.some(d => d.id === active)) setActive(rows[0]?.id ?? null);
    setRestored(true);
  }, [drafts, kind, active, onReviewCount]);
  async function commit(draft: LibraryDraft) {
    const rows=latest.current;
    const next=rows.some(x=>x.id===draft.id)?rows.map(x=>x.id===draft.id?draft:x):[...rows,draft];
    latest.current=next;
    setDrafts(next);
    await draftStore("write", draft);
  }
  async function run(draft: LibraryDraft, mode: LibraryReadingMode) {
    const doc = await openLibraryPdf(draft.file);
    let next = { ...draft, sheets: [...draft.sheets], total: doc.numPages, readingMode:mode };
    try {
      await commit(next);
      const pages = libraryProcessingPages(next,mode);
      for (const p of pages) {
        if (stop.current) break;
        setStatus(`${draft.file.name} · الصفحة ${p} من ${doc.numPages}`);
        const { canvas, image, text } = await renderLibraryPage(doc,p,mode!=="local");
        if (mode === "local") {
          const region = {page:p,x:0,y:0,width:1,height:1};
          next = {...next,processed:Math.max(next.processed,p),readingError:"",sheets:[...next.sheets,{
            id:crypto.randomUUID(),title:"",subject:next.subject,grade:next.grade,semester:next.semester,
            regions:[region],thumbnail:cropThumbnail(canvas,region),selected:true,warning:"عنوان بانتظار المراجعة",
          }]};
          await commit(next);
          (await doc.getPage(p)).cleanup();
          continue;
        }
        const result = await analyze({ data: { image, text, kind: next.kind, previousTitle: next.sheets.filter(s=>s.regions.every(r=>r.page<p)).at(-1)?.title ?? "" } });
        // Replace only unresolved placeholders after a successful analysis; never discard manual or saved sheets.
        const unresolved = (s: DraftSheet) => s.selected && !s.saved && !s.title.trim() && s.regions.some(r=>r.page===p);
        const hasReviewedSheet = next.sheets.some(s=>!unresolved(s) && s.regions.some(r=>r.page===p));
        if (hasReviewedSheet) {
          next.sheets = next.sheets.map(s=>{
            if (!unresolved(s)) return s;
            const region=s.regions.find(r=>r.page===p);
            const detected=result.sheets.find(r=>region && r.x<=region.x+region.width/2 && r.x+r.width>=region.x+region.width/2 && r.y<=region.y+region.height/2 && r.y+r.height>=region.y+region.height/2);
            return detected?{...s,title:detected.title,subject:s.subject??detected.subject,grade:s.grade??detected.grade,semester:s.semester??detected.semester,warning:detected.title?"":"لم يُستخرج العنوان"}:s;
          });
        } else next.sheets = next.sheets.filter(s=>!unresolved(s));
        if (!hasReviewedSheet && (result.cover || !result.sheets.length)) {
          next.sheets.push({id:crypto.randomUUID(),title:"",subject:next.subject,grade:next.grade,semester:next.semester,regions:[{page:p,x:0,y:0,width:1,height:1}],thumbnail:cropThumbnail(canvas,{page:p,x:0,y:0,width:1,height:1}),selected:false,warning:"غلاف أو صفحة فارغة — مستبعدة من الحفظ"});
        } else {
          for (const s of result.sheets) {
            const region = {page:p,x:s.x,y:s.y,width:s.width,height:s.height};
            if (hasReviewedSheet) continue;
            const previous = next.sheets.at(-1);
            if (s.continuation && previous && previous.selected && !previous.saved) previous.regions = [...previous.regions,region];
            else next.sheets.push({ id:crypto.randomUUID(),title:s.title,subject:next.subject ?? s.subject,grade:next.grade ?? s.grade,semester:next.semester ?? s.semester,regions:[region],thumbnail:cropThumbnail(canvas,region),selected:true,warning:!s.title ? "لم يُستخرج العنوان" : "" });
          }
        }
        next = {...next, processed:Math.max(next.processed,p), sheets:[...next.sheets], readingError:""};
        await commit(next);
        (await doc.getPage(p)).cleanup();
      }
    } catch (e) {
      next={...next,readingError:e instanceof Error?e.message:"تعذرت القراءة؛ المراجعة محفوظة"};
      await commit(next);
      throw e;
    } finally { await doc.loadingTask.destroy(); }
  }
  async function upload(files: File[]) {
    if (!files.length || busy) return;
    setBusy(true); stop.current = false;
    try {
      const queue: LibraryDraft[] = [];
      const known = new Set(latest.current.map(d => d.sourceHash));
      for (const file of files) {
        if (!file.name.toLowerCase().endsWith(".pdf")) { toast.error(`${file.name}: يُقبل PDF فقط`); continue; }
        const sourceHash = await digest(await file.arrayBuffer());
        if (known.has(sourceHash)) { const existing=latest.current.find(d=>d.sourceHash===sourceHash); if(existing?.kind===kind)setActive(existing.id); toast.info(`${file.name}: فُتحت المراجعة السابقة؛ لا حاجة لإعادة رفعه`); continue; }
        known.add(sourceHash);
        const d: LibraryDraft = {id:crypto.randomUUID(),file,sourceHash,kind,subject,grade,semester,processed:0,total:0,sheets:[],readingMode};
        await commit(d); queue.push(d);
      }
      for (const d of queue) { if (stop.current) break; setActive(d.id); await run(d,readingMode); }
    } catch(e) { toast.error(e instanceof Error ? e.message : "تعذر معالجة الملفات؛ المسودات السابقة محفوظة"); }
    finally { setBusy(false); setStatus(""); }
  }
  async function uploadFolder(files: File[]) {
    if (!files.length || busy || kind !== "worksheet") return;
    if (!subject || !grade || !semester) { toast.error("اختر الصف والفصل والمادة أولًا"); return; }
    setBusy(true); stop.current = false; let count = 0, duplicates = 0;
    try {
      for (const file of files) {
        if (!file.name.toLowerCase().endsWith(".pdf")) { toast.error(`${file.name}: يُقبل PDF فقط`); continue; }
        const folder = folderFor(file), sourceHash = await digest(await file.arrayBuffer());
        const doc = await openLibraryPdf(file); const total = doc.numPages; await doc.loadingTask.destroy();
        for (let p = 1; p <= total; p++) {
          if (stop.current) break;
          setStatus(`${folder} · حفظ الصفحة ${p} من ${total}`);
          const { blob, hash } = await exportLibrarySheet(file, [{ page: p, x: 0, y: 0, width: 1, height: 1 }]);
          const { data: exists, error: lookupError } = await supabase.from("educational_resources").select("id").eq("content_hash", hash).maybeSingle();
          if (lookupError) throw lookupError;
          if (exists) { duplicates++; continue; }
          const path = `${crypto.randomUUID()}.pdf`;
          const { error: uploadError } = await supabase.storage.from("educational-library").upload(path, blob, { contentType: "application/pdf" });
          if (uploadError) throw uploadError;
          const { error } = await supabase.from("educational_resources").insert({ title: `ورقة ${p}`, kind: "worksheet", subject, grade, semester, file_path: path, content_hash: hash, source_hash: sourceHash, source_name: file.name, page_count: 1, folder });
          if (error) { await supabase.storage.from("educational-library").remove([path]); if (error.code === "23505") duplicates++; else throw error; } else count++;
        }
      }
      toast.success(`حُفظت ${count} ورقة في المجلد${duplicates ? `؛ استُبعد ${duplicates} مكرر` : ""}`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "تعذر رفع المجلد؛ ما حُفظ يبقى كما هو"); }
    finally { onSaved(); setBusy(false); setStatus(""); }
  }
  async function resumeAll() {
    if (busy) return;
    setBusy(true); stop.current = false;
    try {
      for (const draft of libraryDraftsForKind(latest.current,kind)) {
        if (stop.current) break;
        if (!draft.total || libraryProcessingPages(draft,readingMode).length || draft.readingError) { setActive(draft.id); await run(draft,readingMode); }
      }
    } catch(e) { toast.error(e instanceof Error ? e.message : "تعذر الاستكمال؛ المراجعة محفوظة"); }
    finally { setBusy(false); setStatus(""); }
  }
  async function patchSheet(d: LibraryDraft, id: string, patch: Partial<DraftSheet>) {
    const current=latest.current.find(x=>x.id===d.id)??d;
    await commit({...current,sheets:current.sheets.map(s=>s.id===id?{...s,...patch}:s)});
  }
  async function save(d: LibraryDraft) {
    const chosen = d.sheets.filter(s=>s.selected && !s.saved);
    if (!chosen.length) { toast.error("اختر أوراقًا لحفظها"); return; }
    const issues = librarySaveIssues(d.kind, d.sheets);
    if (issues.missingTitles.length) { toast.error(`أدخل عنوان ${d.kind === "strategy" ? "الاستراتيجية" : "الورقة"} للأوراق رقم: ${issues.missingTitles.join("، ")}`); return; }
    if (issues.missingClassification.length) { toast.error(`أكمل تصنيف أوراق العمل رقم: ${issues.missingClassification.join("، ")} (الصف، الفصل الدراسي، المادة)`); return; }
    setBusy(true); let count=0, duplicates=0;
    let next = {...d,sheets:[...d.sheets]};
    try {
      for (const s of chosen) {
        setStatus(`حفظ ${count+duplicates+1} من ${chosen.length} · ${s.title}`);
        const {blob,hash} = await exportLibrarySheet(d.file,s.regions);
        const {data:exists,error:lookupError}=await supabase.from("educational_resources").select("id").eq("content_hash",hash).maybeSingle();
        if (lookupError) throw lookupError;
        if (exists) duplicates++;
        else {
          const path = `${crypto.randomUUID()}.pdf`;
          const {error:uploadError}=await supabase.storage.from("educational-library").upload(path,blob,{contentType:"application/pdf"});
          if(uploadError) throw uploadError;
          const {error}=await supabase.from("educational_resources").insert({title:s.title.trim(),kind:d.kind,subject:d.kind==="worksheet"?s.subject:null,grade:d.kind==="worksheet"?s.grade:null,semester:d.kind==="worksheet"?s.semester:null,file_path:path,content_hash:hash,source_hash:d.sourceHash,source_name:d.file.name,page_count:s.regions.length,folder:d.kind==="worksheet"?folderFor(d.file):null});
          if(error) {
            const {error:cleanupError}=await supabase.storage.from("educational-library").remove([path]);
            if(cleanupError) throw new Error("تعذر حفظ المصدر وتنظيف الملف؛ أعد المحاولة لاحقًا");
            if(error.code==="23505") duplicates++; else throw error;
          } else count++;
        }
        next={...next,sheets:next.sheets.map(x=>x.id===s.id?{...x,saved:true,selected:false}:x)};
        await commit(next);
      }
      toast.success(`حُفظ ${count} مصدر${duplicates ? `؛ استُبعد ${duplicates} مكرر` : ""}`);
    } catch(e) { toast.error(e instanceof Error ? e.message : "تعذر الحفظ؛ احتُفظ بالمراجعة"); }
    finally { onSaved(); setBusy(false); setStatus(""); }
  }
  async function editCrop(d: LibraryDraft,s: DraftSheet) {
    const region=s.regions[0]; if(!region) return;
    const doc=await openLibraryPdf(d.file);
    try { const {image}=await renderLibraryPage(doc,region.page); setCrop({draft:d,sheet:s,region:{...region},image}); }
    finally { await doc.loadingTask.destroy(); }
  }
  async function applyCrop() {
    if(!crop || crop.region.x+crop.region.width>1 || crop.region.y+crop.region.height>1) { toast.error("تأكد أن الحدود داخل الصفحة"); return; }
    const doc=await openLibraryPdf(crop.draft.file);
    try {const {canvas}=await renderLibraryPage(doc,crop.region.page);await patchSheet(crop.draft,crop.sheet.id,{regions:[crop.region,...crop.sheet.regions.slice(1)],thumbnail:cropThumbnail(canvas,crop.region)});setCrop(null);}
    finally { await doc.loadingTask.destroy(); }
  }
  async function split(d: LibraryDraft,s: DraftSheet,axis:"horizontal"|"vertical") {
    const region=s.regions[0];if(!region || s.regions.length!==1) return;
    const doc=await openLibraryPdf(d.file);
    try {
      const {canvas}=await renderLibraryPage(doc,region.page);
      const halves=splitRegion(region,axis).map(r=>({...s,id:crypto.randomUUID(),title:"",regions:[r],thumbnail:cropThumbnail(canvas,r),warning:"أدخل عنوان الورقة بعد التقسيم"}));
      await commit({...d,sheets:d.sheets.flatMap(x=>x.id===s.id?halves:[x])});
    } finally { await doc.loadingTask.destroy(); }
  }
  const visibleDrafts=libraryDraftsForKind(drafts,kind);
  const current=visibleDrafts.find(d=>d.id===active);
  const pending = visibleDrafts.some(d=>!d.total || libraryProcessingPages(d,readingMode).length>0 || d.readingError);
  return <section className="border-y border-border py-5 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-bold text-lg">إضافة المصادر ومراجعتها</h2><Button onClick={()=>input.current?.click()} disabled={busy}><Upload className="h-4 w-4"/>رفع ملفات PDF</Button><input ref={input} type="file" accept="application/pdf" multiple className="hidden" onChange={e=>{void upload(Array.from(e.target.files??[]));e.target.value="";}}/></div>
    <div className="flex flex-wrap gap-2" role="group" aria-label="طريقة معالجة الملفات">
      <Button variant={readingMode==="local"?"default":"outline"} aria-pressed={readingMode==="local"} disabled={busy} onClick={()=>setReadingMode("local")}><Scissors className="h-4 w-4"/>تقسيم على الجهاز — دون ذكاء اصطناعي</Button>
      <Button variant={readingMode==="smart"?"default":"outline"} aria-pressed={readingMode==="smart"} disabled={busy} onClick={()=>setReadingMode("smart")}><Play className="h-4 w-4"/>قراءة ذكية — تستهلك الرصيد</Button>
    </div>
    {kind==="worksheet"&&<div className="flex flex-wrap items-end gap-2 rounded-md border border-border p-3"><label className="min-w-0 flex-1 basis-56 text-sm">اسم المجلد<Input aria-label="اسم مجلد أوراق العمل" placeholder="يُستخدم اسم الملف إن تُرك فارغًا" value={folderName} onChange={e=>setFolderName(e.target.value)}/></label><Button variant="outline" disabled={busy} onClick={()=>folderInput.current?.click()}><Upload className="h-4 w-4"/>رفع الملف كمجلد — كل صفحة ورقة</Button><input ref={folderInput} type="file" accept="application/pdf" multiple className="hidden" onChange={e=>{void uploadFolder(Array.from(e.target.files??[]));e.target.value="";}}/></div>}
    {kind==="worksheet"&&<div className="grid gap-3 sm:grid-cols-3"><label className="text-sm">الصف<Input readOnly value={grade?`الصف ${GRADES[grade-1]}`:"غير محدد"}/></label><label className="text-sm">الفصل الدراسي<Input readOnly value={semester===1?"الأول":semester===2?"الثاني":"غير محدد"}/></label><label className="text-sm">المادة<Input readOnly value={subject??"غير محددة"}/></label></div>}
    <div className="flex flex-wrap items-center gap-3"><h3 className="font-bold">المراجعة · {visibleDrafts.length} ملف</h3>{pending&&<Button variant="outline" disabled={busy} onClick={()=>void resumeAll()}><Play className="h-4 w-4"/>{readingMode==="local"?"استكمال التقسيم لجميع الملفات":"استكمال القراءة لجميع الملفات"}</Button>}</div>
    {restored&&!visibleDrafts.length&&<p className="text-sm text-muted-foreground">لا توجد ملفات بانتظار المراجعة</p>}
    {busy && <div className="flex items-center gap-3 rounded-md bg-muted p-3 text-sm" role="status"><LoaderCircle className="h-4 w-4 shrink-0 animate-spin"/><span className="min-w-0 flex-1 break-words">{status || "تجهيز الملفات…"}</span><Button size="icon" variant="outline" title="إيقاف بعد الصفحة الحالية" aria-label="إيقاف بعد الصفحة الحالية" onClick={()=>{stop.current=true;}}><Pause className="h-4 w-4"/></Button></div>}
    <div className="flex flex-wrap gap-2">{visibleDrafts.map(d=><Button key={d.id} variant={active===d.id?"default":"outline"} className="max-w-full h-auto text-start whitespace-normal" onClick={()=>setActive(d.id)}>{d.file.name} · {d.processed}/{d.total||"—"}</Button>)}</div>
    {current && <>
      {current.readingError&&<p role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive break-words">{current.readingError}</p>}
      <div className="flex flex-wrap items-center gap-2"><span className="flex-1 text-sm text-muted-foreground">{current.sheets.filter(s=>s.selected&&!s.saved).length} ورقة محددة</span><Button disabled={busy} onClick={()=>void save(current)}><Save className="h-4 w-4"/>حفظ المحدد نهائيًا</Button><Button variant="ghost" size="icon" disabled={busy} aria-label="حذف المسودة" title="حذف المسودة" onClick={async()=>{if(!confirm("حذف هذه المراجعة من الجهاز؟ المصادر المحفوظة لن تتغير."))return;await draftStore("delete",current);latest.current=latest.current.filter(x=>x.id!==current.id);setDrafts(latest.current);setActive(null);}}><Trash2 className="h-4 w-4"/></Button></div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{current.sheets.map((s,i)=><article key={s.id} className="overflow-hidden rounded-lg border border-border bg-card">
        <div className="relative aspect-[4/3] bg-muted overflow-hidden"><img src={s.thumbnail} alt={s.title||`الورقة ${i+1}`} className="h-full w-full object-contain"/><label className="absolute top-2 right-2 flex items-center gap-2 rounded-md bg-card px-2 py-1 text-xs"><input type="checkbox" checked={s.selected} disabled={busy||s.saved} onChange={e=>void patchSheet(current,s.id,{selected:e.target.checked})}/>{s.saved?<><Check className="h-3 w-3"/>محفوظة</>:"تضمين"}</label></div>
        <div className="p-3 space-y-3"><Input aria-label={`عنوان الورقة ${i+1}`} placeholder="عنوان الاستراتيجية أو الدرس" value={s.title} disabled={busy||s.saved} onChange={e=>void patchSheet(current,s.id,{title:e.target.value})}/>
          {current.kind==="worksheet"&&<div className="grid grid-cols-2 gap-2"><select aria-label={`صف الورقة ${i+1}`} className={selectCls} value={s.grade??""} disabled={busy||s.saved} onChange={e=>void patchSheet(current,s.id,{grade:Number(e.target.value)||null})}><option value="">الصف</option>{GRADES.map((g,j)=><option value={j+1} key={g}>{g}</option>)}</select><select aria-label={`فصل الورقة ${i+1}`} className={selectCls} value={s.semester??""} disabled={busy||s.saved} onChange={e=>void patchSheet(current,s.id,{semester:Number(e.target.value)||null})}><option value="">الفصل الدراسي</option><option value="1">الأول</option><option value="2">الثاني</option></select><select aria-label={`مادة الورقة ${i+1}`} className={selectCls} value={s.subject??""} disabled={busy||s.saved} onChange={e=>void patchSheet(current,s.id,{subject:e.target.value||null})}><option value="">المادة</option>{SUBJECTS.map(sub=><option value={sub} key={sub}>{sub}</option>)}</select></div>}
          <div className="text-xs text-muted-foreground">صفحات المصدر: {s.regions.map(r=>r.page).join("، ")}</div>{s.warning&&<p className="text-xs text-gold">{s.warning}</p>}
          {!s.saved&&<div className="flex flex-wrap gap-1"><Button size="icon" variant="outline" disabled={busy} aria-label={`ضبط حدود الورقة ${i+1}`} title="ضبط حدود الورقة" onClick={()=>void editCrop(current,s)}><Scissors className="h-4 w-4"/></Button>{s.regions.length===1&&<><Button size="icon" variant="outline" disabled={busy} title="تقسيم إلى ورقتين أعلى وأسفل" aria-label={`تقسيم أفقي ${i+1}`} onClick={()=>void split(current,s,"horizontal")}><CopyPlus className="h-4 w-4"/></Button><Button size="icon" variant="outline" disabled={busy} title="تقسيم إلى ورقتين يمين ويسار" aria-label={`تقسيم عمودي ${i+1}`} onClick={()=>void split(current,s,"vertical")}><Plus className="h-4 w-4"/></Button></>}{i>0&&!current.sheets[i-1]?.saved&&<Button variant="outline" size="sm" disabled={busy} onClick={async()=>{const prev=current.sheets[i-1];if(!prev)return;await commit({...current,sheets:current.sheets.filter(x=>x.id!==s.id).map(x=>x.id===prev.id?{...x,regions:[...x.regions,...s.regions]}:x)});}}>دمج مع السابقة</Button>}</div>}
        </div></article>)}</div>
    </>}
    <Dialog open={!!crop} onOpenChange={o=>{if(!o)setCrop(null);}}><DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto" dir="rtl"><DialogHeader><DialogTitle>ضبط حدود الورقة</DialogTitle></DialogHeader>{crop&&<><div className="relative w-fit mx-auto"><img src={crop.image} className="max-h-[45dvh] max-w-full" alt="صفحة المصدر"/><svg className="absolute inset-0 h-full w-full text-destructive pointer-events-none" viewBox="0 0 1 1" preserveAspectRatio="none"><rect x={crop.region.x} y={crop.region.y} width={crop.region.width} height={crop.region.height} fill="none" stroke="currentColor" strokeWidth="0.005"/></svg></div><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{(["x","y","width","height"] as const).map((key,i)=><label key={key} className="text-xs">{["من اليسار ٪","من الأعلى ٪","العرض ٪","الارتفاع ٪"][i]}<Input type="number" min={key==="width"||key==="height"?1:0} max={100} step="0.1" value={Number((crop.region[key]*100).toFixed(1))} onChange={e=>setCrop({...crop,region:{...crop.region,[key]:Number(e.target.value)/100}})}/></label>)}</div><Button onClick={()=>void applyCrop()}><Check className="h-4 w-4"/>اعتماد الحدود</Button></>}</DialogContent></Dialog>
  </section>;
}