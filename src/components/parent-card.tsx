import { useEffect, useRef, useState } from "react";
import { supabase } from '@/integrations/supabase/client';
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check, Copy, Download, FileText, HeartHandshake, MessageCircle, Save, Share2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Plan, PStudent } from "@/components/results-plans";
import { parentMessage, proposedCard, studentMeasurement, automaticCardMeasurement, cardSnapshot, mayShareParentCard, type CardApproval, type ParentCardDraft } from "@/lib/parent-cards";
import type { SuccessAnalysis } from "@/lib/student-success";
import { getCardApproval, approveParentCard } from "@/lib/parent-card-approval.functions";
import { SignaturePad } from "@/components/signature-pad";
import { MOTIVATION, excellenceCard, excellenceMessage, waPhone, singleCardTeacher } from "@/lib/parent-cards";
import { gradeSectionLabel } from "@/lib/grade-order";
import { successGrade, successSection } from '@/lib/student-success';
import { createParentFollowup } from '@/lib/parent-followup.functions';
import { followupMessage, type ParentFollowup } from '@/lib/parent-followup';
import { ParentFollowupDoc } from '@/components/parent-followup-doc';

type Info = { subject: string; grade?: string; school?: string; teacher?: string; whole?: { score: number; max: number } | undefined };
export function ParentCards({ plan, students, max, info, analysisId, analyses = [], studentSection, onClose, onSave }: {
  plan: Plan; students: PStudent[]; max: number; info: Info; onClose: () => void;
  analysisId?: string | undefined;
  analyses?: SuccessAnalysis[] | undefined; studentSection?: string;
  onSave: (name: string, draft: ParentCardDraft) => Promise<void> | void;
}) {
  const names = [...new Set(plan.students)];
  const [name, setName] = useState(names[0] ?? "");
  const [draft, setDraft] = useState<ParentCardDraft>(() => plan.parentCards?.[names[0] ?? ""] ?? (plan.type === "enr" ? excellenceCard() : proposedCard(plan.skills, plan.end)));
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [approval, setApproval] = useState<CardApproval | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const readApproval = useServerFn(getCardApproval);
  const approve = useServerFn(approveParentCard);
  const createLink = useServerFn(createParentFollowup);
  const [shared,setShared] = useState<{url:string;id:string;qr:string;value:ParentFollowup;expires:string}|null>(null);
  const [showFollowup,setShowFollowup] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const measured = automaticCardMeasurement(analyses, analysisId ?? "", name, studentSection, draft.kind === "excellence");
  const progressText = measured.before === null ? "لا توجد درجة اختبار موثقة للطالب." : measured.after === null ? `الاختبار المتاح: ${measured.before} من ${measured.beforeMax}؛ بانتظار اختبار آخر لقياس التقدم.` : `تقدم الاختبارات: ${measured.before} من ${measured.beforeMax} ← ${measured.after} من ${measured.afterMax}؛ ${measured.delta === 0 ? "ثبات" : (measured.delta ?? 0) > 0 ? "تحسّن" : "تراجع"} ${Math.abs(measured.delta ?? 0)} نقطة مئوية.`;
  const excellence = draft.kind === "excellence";
  const messageText = shared ? followupMessage(shared.value,shared.url) : message ?? (excellence ? excellenceMessage(name, info.school ?? "", draft.encouragement) : `${parentMessage(name, info.subject, draft)}\n${progressText}`);
  const [teacherOptions, setTeacherOptions] = useState<string[]>(() => (info.teacher ?? '').split(/[،,]/).map(v => v.trim()).filter(Boolean));
  const teacherName = excellence ? singleCardTeacher(draft.teacherName ?? info.teacher ?? '') : info.teacher;
  useEffect(() => {
    if (plan.type !== 'enr') return;
    void supabase.from('teachers').select('full_name').order('full_name').then(({ data }) => setTeacherOptions(old => [...new Set([...old, ...(data ?? []).map(t => t.full_name)])]));
  }, [plan.type]);
  const snapshot = cardSnapshot(plan, name, draft, studentMeasurement(students, name, plan.post ?? {}, max), max, info);
  const approvalSnapshot = JSON.stringify({ card: snapshot, tests: measured });
  const approved = mayShareParentCard(draft.kind, approval, approvalSnapshot) && message === null;
  useEffect(() => {
    setShared(null);setShowFollowup(false);
    setApproval(null); setSignature(null); setReviewed(false);
    if (!analysisId || !name || plan.type === "enr") return;
    let active = true;
    void readApproval({ data: { analysisId, planId: plan.id, student: name } }).then((value) => { if (active) setApproval(value); }).catch(() => {});
    return () => { active = false; };
  }, [analysisId, plan.id, name]);
  const choose = (value: string) => { setName(value); setDraft(plan.parentCards?.[value] ?? (plan.type === "enr" ? excellenceCard() : proposedCard(plan.skills, plan.end))); setMessage(null); };
  const update = (next: ParentCardDraft) => { setDraft(next); setMessage(null); setShared(null); };
  const download = (blob: Blob, extension: string) => {
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = `بطاقة-${name.replace(/[\\/:*?"<>|]/g, "-")}.${extension}`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };
  const exportCard = async (mode: "image" | "pdf" | "share") => {
    if (!ref.current || !name || !approved) return;
    setBusy(true);
    try {
      await document.fonts.ready;
      const { toBlob } = await import("html-to-image");
      const blob = await toBlob(ref.current, { pixelRatio: 2, cacheBust: false });
      if (!blob) throw new Error("تعذّر إنشاء الصورة");
      if (mode === "pdf") {
        const { jsPDF } = await import("jspdf");
        const url = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("تعذّر قراءة الصورة")); reader.onerror = reject; reader.readAsDataURL(blob); });
        const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
        const ratio = ref.current.offsetHeight / ref.current.offsetWidth;
        const width = Math.min(190, 277 / ratio); const height = width * ratio;
        doc.addImage(url, "PNG", (210 - width) / 2, 10, width, height);
        download(doc.output("blob"), "pdf");
      } else if (mode === "share") {
        const file = new File([blob], `بطاقة-${name}.png`, { type: "image/png" });
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: "بطاقة دعم التعلّم" });
        else { download(blob, "png"); toast.success("تم تنزيل الصورة؛ يمكنك إرفاقها في واتساب لولي الأمر."); }
      } else download(blob, "png");
    } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) toast.error("تعذّر إخراج البطاقة، حاول مرة أخرى."); }
    finally { setBusy(false); }
  };
  return <div role="dialog" aria-modal="true" aria-label="بطاقات ولي الأمر" className="fixed inset-0 z-50 overflow-auto bg-foreground/40 p-3 sm:p-6" dir="rtl">
    <div className="mx-auto max-w-5xl rounded-lg bg-card p-4 shadow-xl sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-3"><div><h2 className="flex items-center gap-2 text-xl font-extrabold text-primary"><HeartHandshake /> بطاقات ولي الأمر</h2><p className="mt-1 text-sm text-muted-foreground">خطوات صغيرة… نجاح يستحق الاحتفاء</p></div><Button variant="ghost" size="icon" onClick={onClose} aria-label="إغلاق البطاقات"><X /></Button></div>
      {!names.length ? <p>لا يوجد طلاب في هذه الخطة.</p> : <>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <label className="block space-y-1 text-sm font-bold">الطالب<select className="h-10 w-full rounded-md border border-input bg-background px-2" value={name} onChange={(e) => choose(e.target.value)}>{names.map((n) => <option key={n}>{n}</option>)}</select></label>
          {measured.ambiguous && <p className="text-sm text-destructive">الاسم مكرر في أكثر من فصل؛ لا تُعرض درجاته حتى تتم مراجعة الهوية في التحليل.</p>}
          {excellence && <label className="block space-y-1 text-sm font-bold">معلم البطاقة<select aria-label="معلم البطاقة" className="h-10 w-full rounded-md border border-input bg-background px-2" value={teacherName} onChange={e => update({ ...draft, teacherName: singleCardTeacher(e.target.value) })}><option value="">بدون اسم معلم</option>{[...new Set([...teacherOptions, ...(teacherName ? [teacherName] : [])])].map(n => <option key={n}>{n}</option>)}</select></label>}
          {!excellence && <>
          <label className="block space-y-1 text-sm font-bold">هدف هذا الأسبوع<textarea rows={2} maxLength={240} className="w-full rounded-md border border-input bg-background p-2" value={draft.goal} onChange={(e) => update({ ...draft, goal: e.target.value })} /></label>
          <h3 className="flex items-center gap-2 font-bold text-primary"><Sparkles /> التحدّي الأسبوعي</h3>
          <p className="text-xs text-muted-foreground">أنشطة مقترحة؛ راجع ملاءمتها للطالب وتدريبات الخطة قبل المشاركة.</p>
          {draft.tasks.map((task, i) => <div key={i} className="flex items-start gap-2"><label className="flex-1 text-xs font-bold">المهمة {i + 1}<textarea rows={2} maxLength={260} className="mt-1 w-full rounded-md border border-input bg-background p-2 text-sm font-normal" value={task} onChange={(e) => update({ ...draft, tasks: draft.tasks.map((t, j) => i === j ? e.target.value : t) })} /></label><label className="mt-6 flex shrink-0 items-center gap-1 text-xs"><input type="checkbox" checked={draft.completed[i] ?? false} onChange={(e) => update({ ...draft, completed: draft.tasks.map((_, j) => j === i ? e.target.checked : draft.completed[j] ?? false) })} /> أُنجزت</label></div>)}
          </>}
          <label className="block space-y-1 text-sm font-bold">جوال ولي الأمر<input inputMode="tel" dir="ltr" placeholder="05xxxxxxxx" className="h-10 w-full rounded-md border border-input bg-background px-2 text-end" value={draft.parentPhone ?? ""} onChange={(e) => update({ ...draft, parentPhone: e.target.value })} />{draft.parentPhone && !waPhone(draft.parentPhone) && <span className="text-xs font-normal text-destructive">رقم غير صحيح</span>}</label>
          <label className="block space-y-1 text-sm font-bold">رسالة التشجيع<textarea rows={2} maxLength={220} className="w-full rounded-md border border-input bg-background p-2" value={draft.encouragement} onChange={(e) => update({ ...draft, encouragement: e.target.value })} /></label>
          {excellence && <select aria-label="عبارات تحفيزية" className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value="" onChange={(e) => { if (e.target.value) update({ ...draft, encouragement: e.target.value }); }}><option value="">اختر عبارة تحفيزية</option>{MOTIVATION.map((v) => <option key={v}>{v}</option>)}</select>}
          {!excellence && <label className="block space-y-1 text-sm font-bold">موعد المتابعة<input type="date" className="h-10 w-full rounded-md border border-input bg-background px-2" value={draft.followup} onChange={(e) => update({ ...draft, followup: e.target.value })} /></label>}
          <Button disabled={busy} onClick={async () => { setBusy(true); try { await onSave(name, draft); } catch { toast.error("تعذّر حفظ البطاقة"); } finally { setBusy(false); } }}><Save /> حفظ البطاقة</Button>
          {!excellence && <div className="space-y-3 border-t border-border pt-4">
            <h3 className="font-bold text-primary">اعتماد معلم المادة</h3>
            {approved ? <p className="text-sm font-bold text-success">معتمدة وموقّعة بواسطة {approval?.teacher_name}</p> : <>
              <p className="text-xs text-muted-foreground">المشاركة متاحة بعد مراجعة المعلم وتوقيعه؛ تعديل البطاقة يتطلب اعتمادًا جديدًا.</p>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} /> راجعت الأنشطة وملاءمتها للطالب وأعتمد البطاقة</label>
              <SignaturePad key={`${name}-${approved}`} onChange={setSignature} />
              <Button disabled={busy || !reviewed || !signature || !analysisId} onClick={async () => {
                if (!analysisId || !signature) return;
                setBusy(true);
                try { await onSave(name, draft); setMessage(null); const result = await approve({ data: { analysisId, planId: plan.id, student: name, signature, snapshot: approvalSnapshot } }); setApproval(result); toast.success("اعتمد المعلم البطاقة وأصبحت جاهزة للمشاركة"); }
                catch (e) { toast.error(e instanceof Error ? e.message : "تعذّر الاعتماد"); }
                finally { setBusy(false); }
              }}><Check /> اعتماد وتوقيع البطاقة</Button>
              {!analysisId && <p className="text-xs text-muted-foreground">احفظ التحليل أولًا ثم افتح البطاقة لاعتمادها.</p>}
            </>}
          </div>}
        </div>
        <div className="space-y-3">
          {!excellence && <div className="flex flex-wrap gap-2"><Button disabled={busy||!approved||!analysisId} onClick={async()=>{if(!analysisId)return;setBusy(true);try{const link=await createLink({data:{analysisId,planId:plan.id,student:name}});const url=`${window.location.origin}/parent-followup/${link.token}`;const q=await import('qrcode');const qr=await q.toDataURL(url,{width:180,margin:1});setShared({url,id:link.id,qr,value:link.snapshot,expires:link.expiresAt});setShowFollowup(true);toast.success('أُنشئ رابط خاص بالطالب صالح لمدة ٣٠ يومًا');}catch(e){toast.error(e instanceof Error?e.message:'تعذّر إنشاء الرابط');}finally{setBusy(false);}}}><Share2/>إنشاء رابط المتابعة ورمز QR</Button>{shared&&<Button variant="outline" onClick={()=>setShowFollowup(v=>!v)}><FileText/>معاينة المتابعة</Button>}</div>}
          {shared&&<div className="flex flex-wrap items-center gap-3 border-y border-border py-3"><img src={shared.qr} alt="رمز QR لرابط متابعة الخطة" className="size-24"/><div className="min-w-0 flex-1"><a href={shared.url} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-primary underline">رابط متابعة {name}</a><p className="mt-1 text-xs text-muted-foreground">صالح حتى {new Date(shared.expires).toLocaleDateString('ar-SA')}</p><Button size="sm" variant="ghost" onClick={async()=>{const {error}=await supabase.from('parent_followup_links').update({revoked_at:new Date().toISOString()}).eq('id',shared.id);if(error){toast.error('تعذّر إلغاء الرابط');return;}setShared(null);setShowFollowup(false);toast.success('أُلغي الرابط');}}>إلغاء الرابط</Button></div></div>}
          {showFollowup&&shared&&<ParentFollowupDoc value={shared.value} qr={shared.qr}/>}
          {excellence ? <div ref={ref} data-parent-card className="relative overflow-hidden rounded-2xl border-4 border-gold bg-primary p-1 text-primary-foreground">
            <div className="relative overflow-hidden rounded-xl border border-gold/60 px-6 py-7 text-center" style={{ background: "radial-gradient(circle at 50% 0%, color-mix(in oklab, var(--gold) 35%, transparent), transparent 60%)" }}>
              <span aria-hidden className="absolute start-4 top-4 text-2xl text-gold">✦</span><span aria-hidden className="absolute end-5 top-10 text-lg text-gold">✧</span><span aria-hidden className="absolute bottom-6 start-6 text-lg text-gold">✧</span><span aria-hidden className="absolute bottom-10 end-4 text-2xl text-gold">✦</span>
              <p className="text-xs tracking-wide text-gold">{info.school || "منصة السلطان الذكية"}</p>
              <div className="mx-auto mt-4 grid size-20 place-items-center rounded-full border-4 border-gold bg-gold text-4xl shadow-lg">🏆</div>
              <p className="mt-4 text-sm text-gold">شهادة فخر واعتزاز</p>
              <h3 className="mt-1 font-display text-2xl font-extrabold">بطلٌ متميّز</h3>
              <div className="mx-auto my-4 h-px w-32 bg-gold" />
              <h4 className="text-3xl font-extrabold text-gold [overflow-wrap:anywhere]">{name}</h4>
              <p className="mt-1 text-xs opacity-80">{gradeSectionLabel(successGrade(info.grade ?? ''), successSection(measured.section))}</p>
              {(info.whole ?? (measured.total !== null && measured.totalMax ? { score: measured.total, max: measured.totalMax } : null)) ? <div className="mx-auto mt-5 inline-flex items-center gap-2 rounded-full border border-gold bg-primary-foreground/10 px-5 py-2"><span className="text-xs">مجموعه في جميع المواد</span><b className="text-xl text-gold">{info.whole?.score ?? measured.total} من {info.whole?.max ?? measured.totalMax}</b></div> : null}
              <p className="mx-auto mt-5 max-w-xs whitespace-pre-wrap text-lg font-bold leading-relaxed">«{draft.encouragement}»</p>
              <p className="mt-4 text-sm text-gold">⭐ ⭐ ⭐ ⭐ ⭐</p>
              <div className="mt-5 flex justify-between gap-2 border-t border-gold/50 pt-3 text-xs opacity-90"><span className="w-full text-center font-bold">وكيل المدرسة / سلطان الخيبري</span></div>
            </div>
          </div> :           <div ref={ref} data-parent-card className="overflow-hidden rounded-lg border border-gold bg-card text-card-foreground">
            <div className="border-b-4 border-gold bg-primary p-5 text-primary-foreground"><p className="text-xs">{info.school || "منصة السلطان الذكية"}</p><h3 className="mt-2 text-xl font-extrabold">{excellence ? "تميّزك يضيء المستقبل" : "معًا نحو خطوة أجمل"}</h3><p className="mt-1 text-sm">{excellence ? "بطاقة تحفيز وتميّز" : "بطاقة دعم التعلّم"} · {info.subject}</p></div>
            <div className="space-y-5 p-5 text-sm [overflow-wrap:anywhere]">
              <div><p className="text-xs text-muted-foreground">نجم هذا الأسبوع</p><h4 className="mt-1 text-xl font-extrabold text-primary">{name}</h4><p className="mt-1 text-xs text-muted-foreground">{excellence ? gradeSectionLabel(successGrade(info.grade ?? ''),successSection(measured.section)) : gradeSectionLabel(info.grade ?? "", measured.section)}</p></div>
              <div className="border-s-4 border-gold ps-3"><b className="text-primary">هدفي</b><p className="mt-1 whitespace-pre-wrap">{draft.goal || "لم يحدد الهدف بعد"}</p></div>
              <div><b className="text-primary">تحدّي الأسبوع</b><ol className="mt-3 space-y-3">{draft.tasks.map((t, i) => <li key={i} className="flex gap-2"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gold-soft font-bold text-primary">{draft.completed[i] ? <Check className="h-4 w-4" /> : i + 1}</span><span className="whitespace-pre-wrap">{t}</span></li>)}</ol></div>
              <div className="border-y border-border py-3"><b className="text-primary">رحلة تقدّمي في الاختبارات</b><div className="mt-3 grid grid-cols-2 gap-2 text-center"><div><p className="text-xs text-muted-foreground">الاختبار الأول</p><b className="text-lg">{measured.before === null ? "غير متاح" : `${measured.before} / ${measured.beforeMax}`}</b><p className="mt-1 text-xs text-muted-foreground">{measured.beforeLabel} {measured.beforeDate}</p></div><div><p className="text-xs text-muted-foreground">أحدث اختبار</p><b className="text-lg">{measured.after === null ? "بانتظار اختبار آخر" : `${measured.after} / ${measured.afterMax}`}</b><p className="mt-1 text-xs text-muted-foreground">{measured.afterLabel} {measured.afterDate}</p></div></div>{measured.total !== null && measured.totalMax ? <p className="mt-3 rounded-md border border-gold bg-gold-soft/50 px-2 py-2 text-center text-sm"><b className="text-primary">مجموع درجاتي الكلية:</b> {measured.total} من {measured.totalMax} <span className="text-muted-foreground">· في {measured.testCount} {measured.testCount === 1 ? "اختبار" : "اختبارات"}</span></p> : null}{measured.delta !== null && <p className={`mt-2 text-center font-bold ${measured.delta < 0 ? "text-destructive" : "text-primary"}`}>{measured.delta > 0 ? `تحسّن ${measured.delta}` : measured.delta < 0 ? `تراجع ${Math.abs(measured.delta)}` : "ثبات: 0"} نقطة مئوية</p>}</div>
              <p className="whitespace-pre-wrap font-bold text-primary">{draft.encouragement}</p>
              {approved && approval && <div className="border-t border-border pt-3 text-center"><p className="text-xs font-bold text-primary">اعتماد معلم المادة: {approval.teacher_name}</p><img src={approval.signature} alt="توقيع معلم المادة" className="mx-auto h-16 max-w-full object-contain" /></div>}
              <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">{draft.followup && <span>المتابعة: {draft.followup}</span>}{teacherName && <span>معلم المادة: {teacherName}</span>}</div>
            </div>
          </div>}
          <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy || !approved} onClick={() => void exportCard("image")}><Download /> صورة</Button><Button variant="outline" disabled={busy || !approved} onClick={() => void exportCard("pdf")}><FileText /> PDF</Button><Button disabled={busy || !approved} onClick={() => void exportCard("share")}><Share2 /> مشاركة الصورة</Button></div>
        </div>
      </div>
      <div className="mt-6 border-t border-border pt-4"><h3 className="mb-2 font-bold text-primary">رسالة ولي الأمر</h3><textarea aria-label="رسالة ولي الأمر" readOnly rows={5} className="w-full rounded-md border border-input bg-background p-3 text-sm" value={messageText} /><div className="mt-2 flex flex-wrap gap-2"><Button variant="outline" disabled={!approved} onClick={async () => { try { await navigator.clipboard.writeText(messageText); toast.success("نُسخت الرسالة"); } catch { toast.error("تعذّر النسخ؛ يمكنك تحديد النص ونسخه."); } }}><Copy /> نسخ الرسالة</Button><Button disabled={!approved} onClick={() => { const ph = waPhone(draft.parentPhone ?? ""); if (ph) void Promise.resolve(onSave(name, draft)).catch(() => {}); window.open(`https://wa.me/${ph ?? ""}?text=${encodeURIComponent(messageText)}`, "_blank", "noopener,noreferrer"); }}><MessageCircle /> {waPhone(draft.parentPhone ?? "") ? "إرسال لولي الأمر بواتساب" : "فتح واتساب"}</Button></div><p className="mt-2 text-xs text-muted-foreground">اختر ولي الأمر الصحيح قبل الإرسال؛ لا تُرسل المنصة الرسائل تلقائيًا.</p></div>
      </>}
    </div>
  </div>;
}