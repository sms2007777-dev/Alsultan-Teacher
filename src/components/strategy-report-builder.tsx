import { useMemo, useState } from "react";
import { BookOpenCheck, ImagePlus, Printer, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { printHtmlDocument, reservePrintWindow } from "@/lib/print";
import { strategyReportHtml } from "@/lib/strategy-report-print";
import moeLogo from "@/assets/moe-official-logo.png";

type Strategy = { name: string; category: string; purpose: string; steps: string[] };
const groups: Array<[string, Array<[string,string,string[]]>]> = [
["التعلم النشط",[
["التعلم التعاوني","تنمية التعلم بالمشاركة وتحمل المسؤولية المشتركة.",["تكوين مجموعات صغيرة متنوعة.","توزيع الأدوار والمهمة بوضوح.","تنفيذ المهمة ومناقشة النتائج.","عرض مخرجات المجموعات وتقديم تغذية راجعة." ]],
["فكر–زاوج–شارك","إتاحة وقت للتفكير الفردي ثم بناء الفهم بالحوار.",["طرح سؤال محوري.","تفكير فردي صامت.","مناقشة ثنائية.","مشاركة الأفكار مع الصف." ]],
["الرؤوس المرقمة","تعزيز مسؤولية كل متعلم عن تعلم مجموعته.",["تقسيم الطلاب إلى مجموعات وترقيم الأعضاء.","طرح سؤال أو مهمة.","تشاور أفراد المجموعة لصياغة إجابة.","اختيار رقم عشوائي للإجابة نيابة عن المجموعة." ]],
["المحطات التعليمية","تنويع الخبرات والمهام ضمن محطات تعلم متتابعة.",["إعداد محطات بمهام متنوعة.","شرح قواعد الانتقال والزمن.","تنقل المجموعات بين المحطات.","تجميع الأدلة ومناقشة التعلم." ]],
["التعلم باللعب","رفع الدافعية وتثبيت المفاهيم من خلال اللعب المنظم.",["تحديد ناتج التعلم وقواعد اللعبة.","توضيح الأدوار ومعايير الفوز التعليمية.","تنفيذ جولات قصيرة.","مناقشة ما تعلمه الطلاب." ]],
["المناقشة والحوار","تنمية التعبير والاستماع والاستدلال.",["عرض قضية أو سؤال مفتوح.","تحديد قواعد الحوار.","إدارة تبادل الآراء بالأدلة.","تلخيص الأفكار وتقويم المشاركة."] ],
["العصف الذهني","إنتاج أكبر عدد من الأفكار قبل تقييمها.",["تحديد المشكلة وصياغتها.","استقبال الأفكار دون نقد فوري.","تجميع الأفكار المتقاربة.","اختيار الأفكار المناسبة وتبريرها."] ],
["التعلم بالأقران","توظيف شرح الطلاب لبعضهم لتعميق الفهم.",["تحديد مفهوم أو مهارة للتدريس المتبادل.","اختيار أزواج وأدوار واضحة.","شرح وتطبيق مع تبادل الأدوار.","تحقق فردي من الفهم."] ],
["التعلم بالاستقصاء","بناء المعرفة عبر السؤال وجمع الأدلة والاستنتاج.",["صياغة سؤال قابل للاستقصاء.","اقتراح تفسيرات أو فرضيات.","جمع المعلومات أو تنفيذ الملاحظة.","تحليل الأدلة وصياغة استنتاج."] ],
["التعلم الذاتي","تعزيز استقلالية المتعلم وتنظيم تعلمه.",["تحديد هدف تعلم واضح.","اختيار مصدر أو نشاط مناسب.","تنفيذ خطة تعلم فردية.","مراجعة التقدم والتأمل الذاتي."] ]
]],
["التفكير وحل المشكلات",[
["حل المشكلات","تنمية القدرة على تحليل المواقف واختيار حلول مبررة.",["تحديد المشكلة ومعطياتها.","اقتراح بدائل متعددة.","مقارنة البدائل وفق معايير.","اختيار حل وتقييم نتائجه." ]],
["قبعات التفكير الست","تنظيم التفكير من زوايا متعددة قبل اتخاذ القرار.",["تقديم القضية أو المهمة.","تناول الحقائق والمشاعر والمخاطر والإيجابيات والإبداع والتنظيم.","تدوين الأفكار لكل منظور.","بناء خلاصة متوازنة." ]],
["خرائط المفاهيم","إظهار العلاقات بين المفاهيم وتنظيم المعرفة.",["تحديد المفهوم الرئيس.","استخراج المفاهيم الفرعية.","ربط المفاهيم بكلمات توضيحية.","مراجعة الروابط وتصحيحها." ]],
["جدول KWL","تنشيط المعرفة السابقة وتحديد ما يراد تعلمه ومراجعته.",["تسجيل ما أعرفه.","تحديد ما أريد معرفته.","التعلم من النص أو النشاط.","تسجيل ما تعلمته والتحقق من الأسئلة." ]],
["التفكير الناقد","فحص الادعاءات والأدلة والوصول إلى أحكام منطقية.",["عرض ادعاء أو موقف.","تمييز الرأي من الحقيقة.","فحص الأدلة والمصادر.","صياغة حكم مدعوم بالتبرير." ]],
["التفكير الإبداعي","توليد أفكار أصيلة ومرنة قابلة للتطوير.",["تحديد تحدٍ أو سؤال.","توليد بدائل متنوعة.","تطوير فكرة مختارة.","عرض نموذج أو تصور وتلقي الملاحظات." ]],
["التعلم القائم على المشروعات","ربط التعلم بمنتج أو مشروع ممتد ذي معنى.",["تحديد سؤال المشروع ونواتجه.","تخطيط المهام والأدوار والموارد.","البحث والتنفيذ ومراجعة التقدم.","عرض المنتج والتأمل في التعلم." ]],
["التعلم القائم على المشكلات","اكتساب المعرفة أثناء معالجة مشكلة واقعية مركبة.",["عرض المشكلة دون حل جاهز.","تحديد ما نعرفه وما نحتاجه.","البحث عن المعلومات وتطوير الحل.","عرض الحل وتقييم قوة مبرراته." ]],
["التنبؤ والاستنتاج","تنمية الربط بين القرائن والمعرفة السابقة.",["عرض عنوان أو صورة أو قرائن.","كتابة توقع مع سبب.","متابعة المحتوى وجمع أدلة.","مقارنة التوقع بالنتيجة وتعديل الاستنتاج." ]],
["سؤال اليوم","تحفيز الاستدعاء والتفكير اليومي بسؤال مركز.",["عرض سؤال مرتبط بهدف الدرس.","منح وقت للتفكير الفردي.","مناقشة إجابات مختارة.","توضيح الإجابة وتعزيزها بدليل." ]]
]],
["التقويم والتفاعل",[
["بطاقات الخروج","قياس تحقق هدف الدرس في نهاية الحصة.",["تحديد سؤال مرتبط بهدف واحد.","يجيب كل طالب بشكل فردي.","جمع البطاقات قبل المغادرة.","تحليل الإجابات لتخطيط الدرس التالي." ]],
["التقويم بالأقران","تطوير جودة العمل عبر تغذية راجعة وفق معايير.",["توضيح معايير النجاح.","تبادل الأعمال بين الطلاب.","تقديم ملاحظة محددة واقتراح تحسين.","مراجعة العمل في ضوء التغذية الراجعة." ]],
["التقويم الذاتي","تمكين المتعلم من متابعة تقدمه وتحديد احتياجه.",["عرض مؤشرات النجاح.","مراجعة الطالب لأدائه أو منتجه.","تحديد نقاط القوة والتحسين.","وضع خطوة تالية قابلة للتنفيذ." ]],
["إشارات المرور","كشف مستوى الفهم بسرعة وبطريقة مرئية.",["شرح دلالة الأخضر والأصفر والأحمر.","طرح سؤال تحقق.","يختار كل طالب إشارته بصدق.","تقديم دعم أو إثراء وفق النتائج." ]],
["فكر بصوت مرتفع","إظهار خطوات التفكير والاستدلال أثناء أداء المهمة.",["اختيار مهمة نموذجية.","نمذجة التفكير وشرح القرارات.","دعوة الطلاب لتفسير خطواتهم.","مقارنة الاستراتيجيات وتصويب المفاهيم." ]],
["التعلم المقلوب","استثمار وقت الصف في التطبيق والحوار بعد تمهيد قبلي.",["توفير مادة تمهيدية قصيرة قبل الدرس.","التحقق من الاستعداد.","تنفيذ أنشطة تطبيقية وتعاونية داخل الصف.","تقويم الفهم وتوضيح النقاط الصعبة." ]],
["التدريس المتمايز","تلبية تفاوت الاستعداد والاهتمامات وطرائق التعلم.",["تحديد هدف مشترك.","رصد احتياجات المتعلمين.","تنويع المحتوى أو العملية أو المنتج.","متابعة التقدم وتعديل الدعم." ]],
["التعليم المصغر","تدريب مركز على مهارة محددة مع ملاحظة فورية.",["تحديد مهارة صغيرة قابلة للملاحظة.","عرض نموذج مختصر.","تدريب الطلاب مع تغذية راجعة.","إعادة المحاولة وقياس التحسن." ]],
["التعلم بالصور","استخدام الصورة مدخلاً للملاحظة والوصف والاستدلال.",["عرض صورة مرتبطة بالدرس.","تسجيل الملاحظات دون تفسير متسرع.","طرح أسئلة استدلالية.","ربط الاستنتاج بالمفهوم المستهدف." ]],
["القصة التعليمية","تقديم المفهوم في سياق قصصي يقرب المعنى.",["اختيار قصة مرتبطة بالهدف.","سرد القصة مع نقاط توقف.","مناقشة الشخصيات والأحداث والمفاهيم.","تطبيق الفكرة في موقف جديد." ]]
]]
];
const strategies: Strategy[] = groups.flatMap(([category, items]) => items.map(([name,purpose,steps]) => ({
  name, category, purpose, steps
})));
export function StrategyReportBuilder() {
  const [opened,setOpened]=useState(false), [query,setQuery]=useState(""), [chosen,setChosen]=useState(strategies[0]?.name??"");
  const [lesson,setLesson]=useState(""), [grade,setGrade]=useState(""), [section,setSection]=useState(""), [date,setDate]=useState(new Date().toISOString().slice(0,10));
  const [images,setImages]=useState<Array<{name:string;url:string}>>([]);
  const [notes,setNotes]=useState("");
  const strategy=useMemo(()=>(strategies.find(s=>s.name===chosen)??strategies[0])!,[chosen]);
  const matches=strategies.filter(s=>`${s.name} ${s.category}`.includes(query.trim()));
  function addImages(files: FileList|null) { if(!files)return; Array.from(files).slice(0,8-images.length).forEach(file=>{if(!file.type.startsWith("image/"))return;const reader=new FileReader();reader.onload=()=>setImages(old=>[...old,{name:file.name,url:String(reader.result)}]);reader.readAsDataURL(file);}); }
  async function printReport(){ if(!lesson.trim()||!grade.trim()||!section.trim()||!date){return;}
    const tab = reservePrintWindow();
    if (tab === null) return;
    let printFields: {dept?:string;school?:string} = {};
    try { printFields = JSON.parse(localStorage.getItem("sultan-print-header-v1") || "{}"); } catch { /* use existing defaults */ }
    const html = strategyReportHtml({ strategy, lesson, grade, section, date, notes, images,
      dept: printFields.dept?.trim() || "بالمنطقة الشرقية",
      school: printFields.school?.trim() || "مدرسة طارق بن زياد", logo: moeLogo, origin: location.origin });
    await printHtmlDocument(html, tab);
  }
  return <section className="rounded-xl border border-primary/20 bg-card p-4 sm:p-5 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="rounded-lg bg-primary/10 p-2 text-primary"><BookOpenCheck className="h-6 w-6"/></div><div><h3 className="font-bold text-lg">تقارير الاستراتيجيات التعليمية</h3><p className="text-sm text-muted-foreground">{strategies.length} استراتيجية تربوية جاهزة بمحتوى ثابت</p></div></div><Button onClick={()=>setOpened(v=>!v)}>{opened?"إغلاق المنشئ":"إنشاء تقرير استراتيجية"}</Button></div>
    {opened&&<div className="space-y-4 border-t border-border pt-4">
      <div className="relative"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground"/><Input className="pr-9" placeholder="ابحث عن استراتيجية أو مجال..." value={query} onChange={e=>setQuery(e.target.value)}/></div>
      <label className="block space-y-1 text-sm font-semibold">الاستراتيجية
        <select className="h-11 w-full rounded-md border border-input bg-background px-3" value={chosen} onChange={e=>setChosen(e.target.value)}>{matches.map(s=><option key={s.name} value={s.name}>{s.category} — {s.name}</option>)}</select>
      </label>
      <div className="rounded-lg bg-muted/50 p-3 text-sm"><b>{strategy.name}</b><p className="mt-1 text-muted-foreground">{strategy.purpose}</p></div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm font-semibold">الدرس<Input value={lesson} onChange={e=>setLesson(e.target.value)} placeholder="اسم الدرس" /></label><label className="space-y-1 text-sm font-semibold">الصف<Input value={grade} onChange={e=>setGrade(e.target.value)} placeholder="مثال: الخامس الابتدائي"/></label><label className="space-y-1 text-sm font-semibold">الشعبة<Input value={section} onChange={e=>setSection(e.target.value)} placeholder="مثال: أ"/></label><label className="space-y-1 text-sm font-semibold">التاريخ<Input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label></div>
      <label className="block space-y-1 text-sm font-semibold">ملاحظات المعلم (اختياري)<Textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="أضف ملاحظات فعلية بعد التنفيذ، ولا تُدرج نتائج لم تحدث." rows={3}/></label>
      <div className="space-y-2"><div className="flex flex-wrap items-center gap-2"><label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-input px-3 py-2 text-sm font-semibold"><ImagePlus className="h-4 w-4"/>إرفاق صور (حتى 8)<input className="sr-only" type="file" accept="image/*" multiple onChange={e=>addImages(e.target.files)}/></label><span className="text-xs text-muted-foreground">{images.length}/8 صور</span></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{images.map((im,i)=><div key={im.name+i} className="relative"><img src={im.url} alt={im.name} className="h-28 w-full rounded-md border object-cover"/><button type="button" aria-label="حذف الصورة" onClick={()=>setImages(old=>old.filter((_,j)=>j!==i))} className="absolute left-1 top-1 rounded-full bg-background p-1"><X className="h-4 w-4"/></button></div>)}</div></div>
      <div className="rounded-lg border border-border p-3 text-sm space-y-2"><b>محتويات التقرير</b><p>التعريف، الأهداف، خطوات التنفيذ، دور المعلم والمتعلم، الأدوات والوسائل، الأثر المتوقع، ملاحظات المعلم والصور.</p><p className="text-muted-foreground">الأثر المتوقع وصف تربوي عام؛ لا يُعد نتيجة فعلية إلا بعد توثيقها من المعلم.</p></div>
      <Button className="w-full sm:w-auto" disabled={!lesson.trim()||!grade.trim()||!section.trim()||!date} onClick={()=>void printReport()}><Printer className="h-4 w-4"/>معاينة وطباعة / حفظ PDF</Button>
    </div>}
  </section>;
}
