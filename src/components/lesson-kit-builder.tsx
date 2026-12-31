import { useEffect, useMemo, useState } from "react";
import { CalendarCheck, ClipboardList, Download, Printer, Save, Sparkles, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

const subjects = ["لغتي", "الرياضيات", "العلوم", "الدراسات الإسلامية", "الدراسات الاجتماعية", "اللغة الإنجليزية", "المهارات الرقمية", "التربية الفنية", "التربية البدنية"];
const grades = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"];
const strategies = ["فكر–زاوج–شارك", "التعلم التعاوني", "التعلم باللعب", "المحطات التعليمية", "التعلم بالاستقصاء", "التعلم بالأقران", "العصف الذهني", "خرائط المفاهيم"];
const DRAFT_KEY = "alsultan-lesson-kit-draft-v2";
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
type Plan = { stage: string; minutes: number; activity: string; teacher: string; evidence: string };
type Draft = {subject:string;grade:string;lesson:string;duration:string;outcome:string;strategy:string;notes:string;ready:boolean};

export function LessonKitBuilder() {
  const [subject,setSubject] = useState(subjects[0]);
  const [grade,setGrade] = useState("الثالث");
  const [lesson,setLesson] = useState("");
  const [durationInput,setDurationInput] = useState("40");
  const [outcome,setOutcome] = useState("");
  const [strategy,setStrategy] = useState(strategies[0]);
  const [notes,setNotes] = useState("");
  const [ready,setReady] = useState(false);
  const [hydrated,setHydrated] = useState(false);
  const [savedAt,setSavedAt] = useState("");
  const durationNumber = Number(durationInput);
  const duration = Number.isFinite(durationNumber) && durationNumber >= 20 && durationNumber <= 60 ? Math.round(durationNumber) : 40;

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Partial<Draft>;
        if (d.subject && subjects.includes(d.subject)) setSubject(d.subject);
        if (d.grade && grades.includes(d.grade)) setGrade(d.grade);
        if (typeof d.lesson === "string") setLesson(d.lesson);
        if (typeof d.duration === "string") setDurationInput(d.duration);
        if (typeof d.outcome === "string") setOutcome(d.outcome);
        if (d.strategy && strategies.includes(d.strategy)) setStrategy(d.strategy);
        if (typeof d.notes === "string") setNotes(d.notes);
        if (typeof d.ready === "boolean") setReady(d.ready);
        setSavedAt("تم استعادة المسودة المحفوظة");
      }
    } catch { toast.error("تعذرت استعادة المسودة المحفوظة"); }
    finally { setHydrated(true); }
  }, []);

  const plan = useMemo<Plan[]>(() => {
    const weights = [12.5,25,37.5,15,10];
    const raw = weights.map(w => duration*w/100);
    const parts = raw.map(Math.floor);
    const order = raw.map((v,i)=>({i,rest:v-Math.floor(v)})).sort((a,b)=>b.rest-a.rest || a.i-b.i);
    let remaining = duration-parts.reduce((a,b)=>a+b,0);
    for (let i=0;i<remaining;i++) parts[order[i].i]++;
    const title = lesson.trim() || "موضوع الدرس";
    return [
      {stage:"التهيئة والتحفيز",minutes:parts[0],activity:`اعرض صورة أو موقفًا قصيرًا مرتبطًا بـ «${title}»، واطرح سؤالًا يثير الفضول.`,teacher:"يربط خبرات الطلاب السابقة بموضوع الدرس ويستقبل التوقعات.",evidence:"مشاركة شفهية وتوقعات أولية."},
      {stage:"عرض المفهوم والنمذجة",minutes:parts[1],activity:"قدّم المفهوم على خطوات قصيرة، ثم نفّذ مثالًا محلولًا وفكّر بصوت مرتفع.",teacher:"يوضح المفردات الأساسية ويعرض نموذج أداء واضحًا.",evidence:"إجابات شفوية وملاحظة فهم الخطوات."},
      {stage:"التطبيق النشط",minutes:parts[2],activity:`نفّذ استراتيجية «${strategy}» بمهمة مرتبطة بـ «${title}»، ثم اطلب من الطلاب عرض مخرجاتهم.`,teacher:"يوزع الأدوار، ويتابع المجموعات، ويقدم تغذية راجعة محددة.",evidence:"نتاج فردي أو جماعي قابل للملاحظة."},
      {stage:"التقويم والتحقق",minutes:parts[3],activity:"اطرح سؤال تحقق قصيرًا، واطلب من كل طالب إظهار إجابته أو تفسيرها.",teacher:"يرصد الإجابات ويحدد من يحتاج إلى دعم أو إثراء.",evidence:"استجابة كل طالب ودرجة تحقق الناتج."},
      {stage:"الإغلاق وبطاقة الخروج",minutes:parts[4],activity:"اطلب من الطلاب إكمال: تعلمت اليوم… وما زلت أتساءل عن…",teacher:"يلخص الفكرة الرئيسة ويجمع بطاقات الخروج.",evidence:"بطاقة خروج تحدد الخطوة التالية."}
    ];
  },[duration,lesson,strategy]);

  const title = lesson.trim() || "موضوع الدرس";
  const questions = [`ما الفكرة الرئيسة التي تعلمناها في درس «${title}»؟`,"اذكر مثالًا يوضح فهمك للمفهوم.","ما الخطوة أو الفكرة التي احتجت إلى توضيح إضافي؟"];
  const draft = (): Draft => ({subject,grade,lesson,duration:durationInput,outcome,strategy,notes,ready});
  const saveDraft = () => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft()));
      setSavedAt("حُفظت المسودة على هذا الجهاز");
      toast.success("تم حفظ بيانات الخطة على هذا الجهاز");
    } catch { toast.error("تعذر الحفظ في هذا المتصفح؛ تحقق من إعدادات التخزين"); }
  };

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft()));
        setSavedAt("حفظ تلقائي");
      } catch { /* explicit save reports storage errors */ }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [hydrated,subject,grade,lesson,durationInput,outcome,strategy,notes,ready]);

  const html = () => {
    const rows = plan.map(p=>`<tr><td>${escapeHtml(p.stage)}</td><td>${p.minutes} دقيقة</td><td>${escapeHtml(p.activity)}</td><td>${escapeHtml(p.evidence)}</td></tr>`).join("");
    return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>خطة تنفيذ درس - ${escapeHtml(title)}</title><style>body{font-family:Arial,sans-serif;margin:28px;color:#17212b;line-height:1.7}h1,h2{color:#087f83}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccd5d8;padding:9px;text-align:right;vertical-align:top}th{background:#e8f5f4}.meta{background:#f3f7f7;padding:12px;border-radius:8px}@media print{body{margin:12mm}tr{break-inside:avoid}}</style></head><body><h1>خطة تنفيذ الدرس</h1><div class="meta">المادة: ${escapeHtml(subject)} | الصف: ${escapeHtml(grade)} | الدرس: ${escapeHtml(title)} | الزمن: ${duration} دقيقة<br>ناتج التعلم: ${escapeHtml(outcome||"يحدد المعلم ناتج التعلم")}<br>الاستراتيجية: ${escapeHtml(strategy)}</div><h2>سير الحصة</h2><table><thead><tr><th>المرحلة</th><th>الزمن</th><th>إجراء التنفيذ</th><th>دليل التعلم</th></tr></thead><tbody>${rows}</tbody></table><h2>أسئلة التقويم</h2><ol>${questions.map(q=>`<li>${escapeHtml(q)}</li>`).join("")}</ol><h2>مراعاة الفروق الفردية</h2><p><b>دعم علاجي:</b> مثال محلول مع تلميحات متدرجة وتقليل عدد الخطوات.</p><p><b>مستوى أساسي:</b> تطبيق مستقل على مثال مشابه.</p><p><b>إثراء:</b> مسألة جديدة تتطلب تفسيرًا أو أكثر من طريقة للحل.</p><h2>ملاحظات المعلم</h2><p>${escapeHtml(notes||"—")}</p></body></html>`;
  };

  const print = () => {
    const popup = window.open("", "_blank");
    if (!popup) { toast.error("المتصفح منع نافذة الطباعة. اسمح بالنوافذ المنبثقة ثم أعد المحاولة."); return; }
    try {
      popup.document.open();
      popup.document.write(html());
      popup.document.close();
      popup.focus();
      window.setTimeout(() => {
        try { popup.focus(); popup.print(); }
        catch { toast.error("تعذرت الطباعة؛ استخدم زر حفظ HTML ثم اطبع الملف."); }
      }, 800);
    } catch {
      popup.close();
      toast.error("تعذر تجهيز صفحة الطباعة.");
    }
  };

  const download = () => {
    try {
      const blob = new Blob([html()],{type:"text/html;charset=utf-8"});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = "خطة-تنفيذ-الدرس.html";
      document.body.appendChild(a); a.click(); a.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      toast.success("تم تنزيل ملف الخطة");
    } catch { toast.error("تعذر تنزيل الخطة"); }
  };

  return <section className="rounded-2xl border border-primary/20 bg-card p-4 sm:p-6 space-y-4">
    <div className="flex flex-wrap items-center gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><Sparkles className="h-6 w-6"/></div><div className="min-w-0 flex-1"><h2 className="text-xl font-extrabold">جهّز حصتي</h2><p className="text-sm text-muted-foreground">إعداد وحفظ خطة الدرس محليًا دون خدمات ذكاء اصطناعي مدفوعة.</p></div><span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-700">بدون API مدفوع</span></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="space-y-1 text-sm font-semibold">المادة<select className="h-10 w-full rounded-md border border-input bg-background px-3" value={subject} onChange={e=>setSubject(e.target.value)}>{subjects.map(s=><option key={s}>{s}</option>)}</select></label>
      <label className="space-y-1 text-sm font-semibold">الصف<select className="h-10 w-full rounded-md border border-input bg-background px-3" value={grade} onChange={e=>setGrade(e.target.value)}>{grades.map(g=><option key={g}>{g}</option>)}</select></label>
      <label className="space-y-1 text-sm font-semibold">زمن الحصة (20–60 دقيقة)<Input type="number" inputMode="numeric" min={20} max={60} step={1} value={durationInput} onChange={e=>setDurationInput(e.target.value)} onBlur={()=>{const n=Number(durationInput);setDurationInput(String(Number.isFinite(n)?Math.max(20,Math.min(60,Math.round(n))):40));}}/></label>
      <label className="space-y-1 text-sm font-semibold sm:col-span-2 lg:col-span-3">عنوان الدرس<Input value={lesson} onChange={e=>setLesson(e.target.value)} placeholder="اكتب عنوان الدرس"/></label>
      <label className="space-y-1 text-sm font-semibold sm:col-span-2 lg:col-span-3">ناتج التعلم المتوقع<Textarea value={outcome} onChange={e=>setOutcome(e.target.value)} placeholder="مثال: أن يميز الطالب بين..." rows={2}/></label>
      <label className="space-y-1 text-sm font-semibold sm:col-span-2 lg:col-span-3">استراتيجية التدريس<select className="h-10 w-full rounded-md border border-input bg-background px-3" value={strategy} onChange={e=>setStrategy(e.target.value)}>{strategies.map(s=><option key={s}>{s}</option>)}</select></label>
    </div>
    <div className="flex flex-wrap items-center gap-2"><Button onClick={()=>setReady(true)}><CalendarCheck className="h-4 w-4"/>إعداد خطة الحصة</Button><Button variant="outline" onClick={saveDraft}><Save className="h-4 w-4"/>حفظ المسودة</Button><span className="text-xs text-muted-foreground" aria-live="polite">{savedAt}</span></div>
    {ready&&<div className="space-y-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-bold"><Target className="h-5 w-5 text-primary"/>خطة درس: {title}</h3><div className="flex gap-2"><Button variant="outline" onClick={download}><Download className="h-4 w-4"/>تنزيل الخطة</Button><Button onClick={print}><Printer className="h-4 w-4"/>طباعة / PDF</Button></div></div>
      <p className="text-xs font-semibold text-primary">مجموع أزمنة المراحل: {plan.reduce((sum,p)=>sum+p.minutes,0)} من {duration} دقيقة</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{plan.map((p,i)=><article key={p.stage} className="rounded-xl border border-border bg-background p-3"><div className="flex items-center justify-between gap-2"><b>{i+1}. {p.stage}</b><span className="text-xs font-bold text-primary">{p.minutes} د</span></div><p className="mt-2 text-sm">{p.activity}</p><p className="mt-2 text-xs text-muted-foreground">دور المعلم: {p.teacher}</p><p className="mt-1 text-xs text-muted-foreground">دليل التعلم: {p.evidence}</p></article>)}</div>
      <div className="grid gap-3 md:grid-cols-2"><div className="rounded-xl bg-muted/40 p-3"><h4 className="mb-2 font-bold"><ClipboardList className="ms-1 inline h-4 w-4"/>أسئلة تقويم مقترحة</h4><ol className="list-inside list-decimal space-y-2 text-sm">{questions.map(q=><li key={q}>{q}</li>)}</ol></div><div className="rounded-xl bg-muted/40 p-3"><h4 className="mb-2 font-bold">مراعاة الفروق الفردية</h4><p className="text-sm"><b>علاجي:</b> مثال محلول وتلميحات متدرجة.</p><p className="mt-2 text-sm"><b>أساسي:</b> تطبيق مستقل على مثال مشابه.</p><p className="mt-2 text-sm"><b>إثرائي:</b> تحدٍ جديد يتطلب تفسيرًا أو أكثر من طريقة.</p></div></div>
      <label className="block space-y-1 text-sm font-semibold">ملاحظات المعلم<Textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="أضف ملاحظاتك قبل الطباعة"/></label>
    </div>}
  </section>;
}
