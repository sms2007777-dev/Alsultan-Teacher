import { useEffect, useMemo, useState } from "react";
import { CalendarCheck, ClipboardList, Download, Printer, Save, Sparkles, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

const subjects = ["لغتي", "الرياضيات", "العلوم", "الدراسات الإسلامية", "الدراسات الاجتماعية", "اللغة الإنجليزية", "المهارات الرقمية", "التربية الفنية", "التربية البدنية"];
const grades = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"];
const strategies = ["فكر–زاوج–شارك", "التعلم التعاوني", "التعلم باللعب", "المحطات التعليمية", "التعلم بالاستقصاء", "التعلم بالأقران", "العصف الذهني", "خرائط المفاهيم"];
const DRAFT_KEY = "alsultan-lesson-kit-draft-v1";
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
type Plan = { stage: string; minutes: number; activity: string; teacher: string; evidence: string };
export function LessonKitBuilder() {
  const [subject,setSubject] = useState(subjects[0]);
  const [grade,setGrade] = useState("الثالث");
  const [lesson,setLesson] = useState("");
  const [duration,setDuration] = useState(40);
  const [outcome,setOutcome] = useState("");
  const [strategy,setStrategy] = useState(strategies[0]);
  const [notes,setNotes] = useState("");
  const [ready,setReady] = useState(false);
  const [restored,setRestored] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<{subject:string;grade:string;lesson:string;duration:number;outcome:string;strategy:string;notes:string;ready:boolean}>;
        if (saved.subject && subjects.includes(saved.subject)) setSubject(saved.subject);
        if (saved.grade && grades.includes(saved.grade)) setGrade(saved.grade);
        if (typeof saved.lesson === "string") setLesson(saved.lesson);
        if (typeof saved.duration === "number" && Number.isFinite(saved.duration)) setDuration(Math.max(20,Math.min(60,Math.round(saved.duration))));
        if (typeof saved.outcome === "string") setOutcome(saved.outcome);
        if (saved.strategy && strategies.includes(saved.strategy)) setStrategy(saved.strategy);
        if (typeof saved.notes === "string") setNotes(saved.notes);
        if (typeof saved.ready === "boolean") setReady(saved.ready);
        setRestored(true);
      }
    } catch { toast.error("تعذر استعادة المسودة المحفوظة"); }
  }, []);
  const plan = useMemo<Plan[]>(() => {
    const d = Math.max(20,Math.min(60,Math.round(duration||40)));
    const weights = [12.5,25,37.5,15,10];
    const raw = weights.map(w => d*w/100);
    const parts = raw.map(Math.floor);
    const order = raw.map((v,i)=>({i,rest:v-Math.floor(v)})).sort((a,b)=>b.rest-a.rest || a.i-b.i);
    for (let i=0;i<d-parts.reduce((a,b)=>a+b,0);i++) parts[order[i].i]++;

    const title = lesson.trim() || "موضوع الدرس";
    return [
      {stage:"التهيئة والتحفيز",minutes:parts[0],activity:`اعرض صورة أو موقفًا قصيرًا مرتبطًا بـ «${title}»، واطرح سؤالًا يثير الفضول.`,teacher:"يربط خبرات الطلاب السابقة بموضوع الدرس ويستقبل التوقعات.",evidence:"مشاركة شفهية وتوقعات أولية."},
      {stage:"عرض المفهوم والنمذجة",minutes:parts[1],activity:`قدّم المفهوم على خطوات قصيرة، ثم نفّذ مثالًا محلولًا وفكّر بصوت مرتفع.`,teacher:"يوضح المفردات الأساسية ويعرض نموذج أداء واضحًا.",evidence:"إجابات شفوية وملاحظة فهم الخطوات."},
      {stage:"التطبيق النشط",minutes:parts[2],activity:`نفّذ استراتيجية «${strategy}» بمهمة مرتبطة بـ «${title}»، ثم اطلب من الطلاب عرض مخرجاتهم.`,teacher:"يوزع الأدوار، ويتابع المجموعات، ويقدم تغذية راجعة محددة.",evidence:"نتاج فردي أو جماعي قابل للملاحظة."},
      {stage:"التقويم والتحقق",minutes:parts[3],activity:"اطرح سؤال تحقق قصيرًا، واطلب من كل طالب إظهار إجابته أو تفسيرها.",teacher:"يرصد الإجابات ويحدد من يحتاج إلى دعم أو إثراء.",evidence:"استجابة كل طالب ودرجة تحقق الناتج."},
      {stage:"الإغلاق وبطاقة الخروج",minutes:parts[4],activity:"اطلب من الطلاب إكمال: تعلمت اليوم… وما زلت أتساءل عن…",teacher:"يلخص الفكرة الرئيسة ويجمع بطاقات الخروج.",evidence:"بطاقة خروج تحدد الخطوة التالية."}
    ];
  },[duration,lesson,strategy]);
  const title = lesson.trim() || "موضوع الدرس";
  const questions = [
    `ما الفكرة الرئيسة التي تعلمناها في درس «${title}»؟`,
    "اذكر مثالًا يوضح فهمك للمفهوم.",
    "ما الخطوة أو الفكرة التي احتجت إلى توضيح إضافي؟"
  ];
  const html = () => {
    const rows = plan.map(p=>`<tr><td>${escapeHtml(p.stage)}</td><td>${p.minutes} دقيقة</td><td>${escapeHtml(p.activity)}</td><td>${escapeHtml(p.evidence)}</td></tr>`).join("");
    return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>خطة تنفيذ درس - ${escapeHtml(title)}</title><style>body{font-family:Arial,sans-serif;margin:28px;color:#17212b;line-height:1.7}h1,h2{color:#087f83}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccd5d8;padding:9px;text-align:right;vertical-align:top}th{background:#e8f5f4}.meta{background:#f3f7f7;padding:12px;border-radius:8px}@media print{body{margin:12mm}}</style><h1>خطة تنفيذ الدرس</h1><div class="meta">المادة: ${escapeHtml(subject)} | الصف: ${escapeHtml(grade)} | الدرس: ${escapeHtml(title)} | الزمن: ${duration} دقيقة<br>ناتج التعلم: ${escapeHtml(outcome||"يحدد المعلم ناتج التعلم") }<br>الاستراتيجية: ${escapeHtml(strategy)}</div><h2>سير الحصة</h2><table><thead><tr><th>المرحلة</th><th>الزمن</th><th>إجراء التنفيذ</th><th>دليل التعلم</th></tr></thead><tbody>${rows}</tbody></table><h2>أسئلة التقويم</h2><ol>${questions.map(q=>`<li>${escapeHtml(q)}</li>`).join("")}</ol><h2>مراعاة الفروق الفردية</h2><p><b>دعم علاجي:</b> مثال محلول مع تلميحات متدرجة وتقليل عدد الخطوات.</p><p><b>مستوى أساسي:</b> تطبيق مستقل على مثال مشابه.</p><p><b>إثراء:</b> مسألة جديدة تتطلب تفسيرًا أو أكثر من طريقة للحل.</p><h2>ملاحظات المعلم</h2><p>${escapeHtml(notes||"—")}</p></html>`;
  };
  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({subject,grade,lesson,duration,outcome,strategy,notes,ready}));
      toast.success("حُفظت الخطة في هذا الجهاز ويمكن استعادتها عند العودة");
    } catch { toast.error("تعذر الحفظ؛ تحقق من مساحة التخزين وإعدادات المتصفح"); }
  }
  function print() {
    const w = window.open("", "_blank");
    if (!w) { toast.error("تعذر فتح نافذة الطباعة؛ اسمح بالنوافذ المنبثقة لهذا الموقع ثم أعد المحاولة"); return; }
    try {
      w.document.open(); w.document.write(html()); w.document.close(); w.focus();
      w.setTimeout(() => { try { w.print(); } catch { toast.error("تعذرت الطباعة من النافذة الجديدة"); } }, 600);
    } catch { w.close(); toast.error("تعذر تجهيز صفحة الطباعة"); }
  }
  function download() {
    const blob = new Blob([html()],{type:"text/html;charset=utf-8"});
    const url = URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download="خطة-تنفيذ-الدرس.html"; a.click(); URL.revokeObjectURL(url);
    toast.success("تم تجهيز ملف الخطة");
  }
  return <section className="rounded-2xl border border-primary/20 bg-card p-4 sm:p-6 space-y-4">
    <div className="flex flex-wrap items-center gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><Sparkles className="h-6 w-6"/></div><div className="min-w-0 flex-1"><h2 className="text-xl font-extrabold">جهّز حصتي</h2><p className="text-sm text-muted-foreground">منشئ خطة درس عملية يعمل محليًا دون اتصال بخدمات ذكاء اصطناعي مدفوعة.</p></div><span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-700">بدون API مدفوع</span></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="space-y-1 text-sm font-semibold">المادة<select className="h-10 w-full rounded-md border border-input bg-background px-3" value={subject} onChange={e=>{setSubject(e.target.value);setReady(false);}}>{subjects.map(s=><option key={s}>{s}</option>)}</select></label>
      <label className="space-y-1 text-sm font-semibold">الصف<select className="h-10 w-full rounded-md border border-input bg-background px-3" value={grade} onChange={e=>setGrade(e.target.value)}>{grades.map(g=><option key={g}>{g}</option>)}</select></label>
      <label className="space-y-1 text-sm font-semibold">زمن الحصة (دقيقة)<Input type="number" min={20} max={60} value={duration} onChange={e=>setDuration(Math.max(20,Math.min(60,Number(e.target.value)||40)))}/></label>
      <label className="space-y-1 text-sm font-semibold sm:col-span-2 lg:col-span-3">عنوان الدرس<Input value={lesson} onChange={e=>setLesson(e.target.value)} placeholder="اكتب عنوان الدرس"/></label>
      <label className="space-y-1 text-sm font-semibold sm:col-span-2 lg:col-span-3">ناتج التعلم المتوقع<Textarea value={outcome} onChange={e=>setOutcome(e.target.value)} placeholder="مثال: أن يميز الطالب بين..." rows={2}/></label>
      <label className="space-y-1 text-sm font-semibold sm:col-span-2 lg:col-span-3">استراتيجية التدريس<select className="h-10 w-full rounded-md border border-input bg-background px-3" value={strategy} onChange={e=>setStrategy(e.target.value)}>{strategies.map(s=><option key={s}>{s}</option>)}</select></label>
    </div>
    <div className="flex flex-wrap items-center gap-2"><div className="flex flex-wrap items-center gap-2"><div className="flex flex-wrap items-center gap-2"><Button onClick={()=>setReady(true)}><CalendarCheck className="h-4 w-4"/>إعداد خطة الحصة</Button><Button variant="outline" onClick={saveDraft}><Save className="h-4 w-4"/>حفظ المسودة</Button>{restored&&<span className="text-xs text-muted-foreground">تم استعادة مسودة محفوظة على هذا الجهاز</span>}</div><Button variant="outline" onClick={saveDraft}><Save className="h-4 w-4"/>حفظ المسودة</Button>{restored&&<span className="text-xs text-muted-foreground">تم استعادة مسودة محفوظة على هذا الجهاز</span>}</div><Button variant="outline" onClick={saveDraft}><Save className="h-4 w-4"/>حفظ المسودة</Button>{restored&&<span className="text-xs text-muted-foreground">توجد بيانات سابقة محفوظة على هذا الجهاز</span>}</div>
    {ready&&<div className="space-y-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="text-xs text-muted-foreground">مجموع أزمنة المراحل: {plan.reduce((sum,p)=>sum+p.minutes,0)} من {duration} دقيقة</div><h3 className="flex items-center gap-2 font-bold"><Target className="h-5 w-5 text-primary"/>خطة درس: {title}</h3><div className="flex gap-2"><Button variant="outline" onClick={download}><Download className="h-4 w-4"/>حفظ HTML</Button><Button onClick={print}><Printer className="h-4 w-4"/>طباعة / PDF</Button></div></div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{plan.map((p,i)=><article key={p.stage} className="rounded-xl border border-border bg-background p-3"><div className="flex items-center justify-between gap-2"><b>{i+1}. {p.stage}</b><span className="text-xs font-bold text-primary">{p.minutes} د</span></div><p className="mt-2 text-sm">{p.activity}</p><p className="mt-2 text-xs text-muted-foreground">دور المعلم: {p.teacher}</p><p className="mt-1 text-xs text-muted-foreground">دليل التعلم: {p.evidence}</p></article>)}</div>
      <div className="grid gap-3 md:grid-cols-2"><div className="rounded-xl bg-muted/40 p-3"><h4 className="mb-2 font-bold"><ClipboardList className="ms-1 inline h-4 w-4"/>أسئلة تقويم مقترحة</h4><ol className="list-inside list-decimal space-y-2 text-sm">{questions.map(q=><li key={q}>{q}</li>)}</ol></div><div className="rounded-xl bg-muted/40 p-3"><h4 className="mb-2 font-bold">مراعاة الفروق الفردية</h4><p className="text-sm"><b>علاجي:</b> مثال محلول وتلميحات متدرجة.</p><p className="mt-2 text-sm"><b>أساسي:</b> تطبيق مستقل على مثال مشابه.</p><p className="mt-2 text-sm"><b>إثرائي:</b> تحدٍ جديد يتطلب تفسيرًا أو أكثر من طريقة.</p></div></div>
      <label className="block space-y-1 text-sm font-semibold">ملاحظات المعلم<Textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="أضف ملاحظاتك قبل الطباعة"/></label>
    </div>}
  </section>;
}
