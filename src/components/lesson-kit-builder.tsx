import { useEffect, useMemo, useState } from "react";
import { CalendarCheck, ClipboardList, Download, Printer, Save, Sparkles, Target, Users, BookOpenCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

const subjects = ["لغتي", "الرياضيات", "العلوم", "الدراسات الإسلامية", "الدراسات الاجتماعية", "اللغة الإنجليزية", "المهارات الرقمية", "التربية الفنية", "التربية البدنية"];
const grades = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"];
const strategies = ["فكر–زاوج–شارك", "التعلم التعاوني", "التعلم باللعب", "المحطات التعليمية", "التعلم بالاستقصاء", "التعلم بالأقران", "العصف الذهني", "خرائط المفاهيم"];
const DRAFT_KEY = "alsultan-lesson-kit-draft-v3";
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
type Stage = { stage:string; minutes:number; purpose:string; teacher:string; student:string; check:string };
type SubjectGuide = { warmup:string; model:string; guided:string; independent:string; check:string; support:string; extension:string; materials:string };
type Draft = {subject:string;grade:string;lesson:string;duration:string;outcome:string;strategy:string;notes:string;ready:boolean};

const guides: Record<string, SubjectGuide> = {
  "لغتي": {
    warmup:"اكتب كلمة أو جملة من موضوع الدرس على السبورة. اطلب من الطلاب وصف ما يلاحظونه، ثم اجمع ثلاث إجابات مختلفة دون تصحيح فوري. اربط الإجابات بعنوان الدرس.",
    model:"اقرأ النص أو المثال قراءة نموذجية. فكّر بصوت مسموع: كيف عرفت المعنى؟ ما القرينة؟ ظلّل الكلمة أو العبارة الدالة، ثم وضّح طريقة الوصول للإجابة خطوة بخطوة.",
    guided:"وزّع فقرة قصيرة أو بطاقات كلمات. يحدد الطلاب المطلوب أولاً، ثم يعملون ثنائياً: يقرأ الأول ويستخرج الدليل، ويشرح الثاني سبب اختياره، ثم يتبادلان الدور.",
    independent:"كل طالب يقرأ جملة أو فقرة جديدة ويجيب كتابةً عن سؤال مرتبط بناتج التعلم، مع وضع خط تحت الدليل من النص. اجمع عينة من الإجابات للتحقق الفردي.",
    check:"اطلب من الطالب إكمال: «الدليل من النص هو … ولذلك أستنتج …». لا تكتفِ بإجابة بلا دليل.",
    support:"قدّم فقرة أقصر، واقرأها معه، وحدد له خيارين أو كلمتين مفتاحيتين، ثم اسأله سؤالاً واحداً واضحاً واطلب منه الإشارة إلى الدليل.",
    extension:"اطلب من الطالب صياغة سؤال عميق حول النص، أو إعادة كتابة جملة بأسلوبه مع المحافظة على المعنى، ثم تبرير اختياره.",
    materials:"نص الدرس، بطاقات كلمات/جمل، أقلام تمييز، سبورة."
  },
  "الرياضيات": {
    warmup:"اعرض مسألة قصيرة من مهارة سابقة لازمة للدرس. امنح الطلاب دقيقة للحل الفردي، ثم اطلب من طالبين شرح طريقتين مختلفتين وحدد موضع الخطأ الشائع.",
    model:"حل مثالاً واحداً أمام الطلاب مع كتابة المعطيات والمطلوب، ثم اشرح سبب كل خطوة وليس الناتج فقط. استخدم تمثيلاً محسوساً أو رسماً قبل الانتقال إلى الرمز الرياضي.",
    guided:"حلوا مثالاً ثانياً معاً: ينفذ الطلاب الخطوة الأولى على ألواحهم، ثم تكشف الإجابات في وقت واحد. ناقش الاختلاف وصحح الخطوة التي وقع فيها الخطأ.",
    independent:"قدّم ثلاث مسائل متدرجة: مباشرة لتطبيق الإجراء، ثم مسألة لفظية لاستخراج المعطيات، ثم مسألة تتطلب تفسير الحل. يكتب كل طالب خطواته لا الناتج وحده.",
    check:"اعرض مسألة خروج قصيرة واطلب كتابة الحل مع خطوة التحقق أو تفسير سبب اختيار العملية. صنّف الإجابات إلى متقن، يحتاج تدريباً، يحتاج إعادة شرح.",
    support:"استخدم أدوات محسوسة أو خط أعداد/جدولاً، وقلّل عدد الخطوات في المسألة. أعطِ تلميحاً واحداً في كل مرة ثم اسحب التلميحات تدريجياً.",
    extension:"قدّم مسألة لها أكثر من طريقة حل، واطلب مقارنة الطريقتين أو إنشاء مسألة من واقع الحياة تحقق العملية نفسها.",
    materials:"سبورة وألواح صغيرة، بطاقات مسائل متدرجة، أدوات محسوسة مناسبة للمفهوم."
  },
  "العلوم": {
    warmup:"اعرض صورة أو عينة أو ظاهرة مرتبطة بموضوع الدرس. اطلب من الطلاب تسجيل «ماذا ألاحظ؟» و«ماذا أتوقع؟» كلٌ على حدة قبل مشاركة التوقعات.",
    model:"حوّل المفهوم إلى نموذج مرئي أو تجربة آمنة قصيرة. وضّح المتغيرات أو الأجزاء، وبيّن الفرق بين الملاحظة والتفسير، وسجّل النتائج أمام الطلاب.",
    guided:"في مجموعات صغيرة، أعطِ الطلاب بطاقة مهمة تتضمن سؤالاً علمياً وخطوات ملاحظة أو تصنيف. يدوّن مقرر المجموعة النتيجة، ويذكر المتحدث الدليل الذي استندوا إليه.",
    independent:"يحل كل طالب موقفاً جديداً: يتنبأ بالنتيجة، يذكر السبب العلمي، ثم يربط تفسيره بمعلومة أو ملاحظة من الدرس.",
    check:"اعرض حالة جديدة واسأل: «ماذا سيحدث؟ ولماذا؟». قيّم صحة التفسير والدليل، لا حفظ المصطلح وحده.",
    support:"استخدم صوراً متسلسلة ومفردات مصورة، وقدّم خيارين للتصنيف أو التفسير ثم اطلب من الطالب ذكر سبب اختياره.",
    extension:"اطلب تصميم تجربة أو نموذج يختبر سؤالاً مرتبطاً بالمفهوم، مع تحديد ما سيغيّره وما سيقيسه وما يتوقعه.",
    materials:"صور أو عينات آمنة، أدوات ملاحظة، بطاقات تصنيف، ورقة تسجيل النتائج."
  },
  "الدراسات الإسلامية": {
    warmup:"اكتب موقفاً حياتياً قصيراً يرتبط بموضوع الدرس دون إعطاء الحكم أو الإجابة. اطلب من الطلاب تحديد السؤال الذي يحتاج الموقف إلى إجابته.",
    model:"اعرض النص أو المفهوم من مصدر الدرس، واشرح المفردات والمعنى الإجمالي، ثم وضّح كيف نستدل بالنص على المعنى أو السلوك المطلوب مع التفريق بين النص وشرحه.",
    guided:"وزّع مواقف قصيرة. تحدد كل مجموعة المبدأ أو القيمة ذات الصلة، وتذكر العبارة أو الدليل الذي يدعم اختيارها، ثم تقترح تطبيقاً صحيحاً في الحياة اليومية.",
    independent:"يكتب كل طالب إجابة عن موقف جديد: ما التصرف المناسب؟ وما الدليل أو المعنى الذي يوجهه؟ ثم يذكر تطبيقاً عملياً واحداً.",
    check:"قدّم موقفاً جديداً واطلب اختيار التصرف الصحيح مع تعليل مختصر مستند إلى ما تعلمه الطالب.",
    support:"بسّط المفردات، وقدّم تسلسلاً مصوراً أو خيارين واضحين، ثم اطلب من الطالب ربط السلوك بالقيمة المناسبة.",
    extension:"اطلب من الطالب تحليل موقف مركب، وبيان أثر السلوك على الفرد والمجتمع، واقتراح طريقة لنشر القيمة بين زملائه.",
    materials:"نص الدرس، بطاقات مواقف، مفردات رئيسة، ورقة تطبيق."
  },
  "الدراسات الاجتماعية": {
    warmup:"اعرض خريطة أو صورة أو خطاً زمنياً، واطلب من الطلاب تحديد معلومتين يمكن استخلاصهما وسؤالاً واحداً يريدون معرفة إجابته.",
    model:"اقرأ الخريطة/المصدر أمام الطلاب عملياً: حدد العنوان والمفتاح والاتجاه أو التاريخ، ثم استخرج معلومة وبيّن الدليل الذي قادك إليها.",
    guided:"أعطِ كل مجموعة مصدراً مختلفاً (خريطة، صورة، فقرة، خط زمني). تستخرج المجموعة حقيقة واحدة، وتحدد موقعها أو زمنها أو سببها بحسب موضوع الدرس.",
    independent:"يجيب كل طالب عن سؤال تطبيقي باستخدام المصدر: يحدد الموقع أو الحدث أو السبب، ثم يكتب دليلاً من الخريطة أو النص.",
    check:"اعرض مصدراً لم يستخدم في الشرح واطلب استنتاج معلومة منه مع ذكر الدليل.",
    support:"استخدم خريطة مبسطة ومفتاحاً ملوناً، وقلّص عدد المواقع أو الأحداث المطلوب تحديدها، ثم انتقل تدريجياً إلى المصدر الكامل.",
    extension:"اطلب مقارنة مكانين أو حدثين، أو تفسير علاقة سبب ونتيجة، مع دعم الإجابة بمعلومتين من المصدر.",
    materials:"خرائط وصور وخط زمني، أطالس أو مصادر الدرس، بطاقات أسئلة."
  },
  "اللغة الإنجليزية": {
    warmup:"اعرض صورة أو كلمات مفتاحية من موضوع الدرس. اطلب من الطلاب تسمية ما يعرفونه باللغة الإنجليزية، ثم كوّن سؤالاً قصيراً يهيئ للمفردات أو التركيب المستهدف.",
    model:"انطق المفردات أو الجملة المستهدفة بوضوح، واعرض معناها في سياق. فكّر بصوت مسموع في ترتيب الكلمات، ثم قدّم نموذجاً شفهياً وكتابياً.",
    guided:"نفّذ تدريب استماع/ترديد قصيراً، ثم نشاط أزواج: يسأل الطالب الأول باستخدام التركيب المستهدف ويجيب الثاني، وبعدها يتبادلان الأدوار مع تبديل كلمة واحدة.",
    independent:"ينتج كل طالب ثلاث جمل أو حواراً قصيراً يستخدم فيه المفردات والتركيب المستهدفين. راقب الاستخدام الصحيح لا النسخ فقط.",
    check:"اطلب جملة جديدة غير الموجودة في الكتاب أو سؤالاً وجواباً شفهياً لكل طالب، للتحقق من قدرته على نقل التعلم إلى سياق آخر.",
    support:"استخدم صوراً وبطاقات كلمات وبدايات جمل جاهزة، واسمح بالتدريب الشفهي قبل الكتابة، ثم احذف المساندة تدريجياً.",
    extension:"اطلب كتابة حوار قصير أو فقرة من عدة جمل توظف المفردات في موقف جديد، مع إضافة سؤال متابعة من إنشاء الطالب.",
    materials:"بطاقات مصورة، تسجيل/نموذج نطق عند توفره، بطاقات حوار، سبورة."
  },
  "المهارات الرقمية": {
    warmup:"اعرض لقطة شاشة أو موقفاً رقمياً مألوفاً، واطلب من الطلاب تحديد المهمة المطلوبة وما الخطوة الأولى الآمنة أو الصحيحة.",
    model:"نفّذ المهارة أمام الطلاب على الشاشة خطوة بخطوة، وسمِّ الأزرار أو الأدوات، واشرح نتيجة كل خطوة وكيفية التراجع عن الخطأ.",
    guided:"يتبع الطلاب الخطوات على أجهزتهم بالتزامن. توقف بعد كل خطوة للتحقق، واطلب من طالب وصف ما ضغطه وما ظهر له.",
    independent:"ينفذ كل طالب مهمة عملية قصيرة من البداية إلى النهاية، ثم يحفظ الناتج أو يلتقط دليلاً على الإنجاز وفق تعليمات المعلم.",
    check:"استخدم قائمة تحقق من ثلاث نقاط: تنفيذ الخطوات، صحة الناتج، والالتزام بالاستخدام الآمن والمسؤول.",
    support:"وفّر بطاقة مصورة مرقمة للخطوات، وابدأ بخطوة واحدة مع متابعة مباشرة، ثم اجعل الطالب يكمل الخطوات التالية بنفسه.",
    extension:"اطلب تحسين الناتج أو حل مشكلة غير متوقعة أو شرح طريقة بديلة، مع توضيح سبب اختيارها.",
    materials:"أجهزة أو محاكاة مناسبة، شاشة عرض، بطاقة خطوات، قائمة تحقق."
  },
  "التربية الفنية": {
    warmup:"اعرض عملاً فنياً أو خامة أو مجموعة ألوان، واطلب من الطلاب وصف عنصرين فنيين لاحظوهما وتوقع أثرهما في العمل.",
    model:"اعرض المهارة عملياً أمام الطلاب: جهّز الخامة، نفّذ الخطوات ببطء، ووضح طريقة استخدام الأداة بأمان وكيفية معالجة خطأ شائع.",
    guided:"ينفذ الطلاب تجربة قصيرة على قصاصة أو مساحة تدريبية. مرّ بينهم وقدم ملاحظة واحدة محددة لكل طالب قبل بدء العمل النهائي.",
    independent:"ينجز كل طالب عملاً يحقق معيارين معلنين مسبقاً (مثل توظيف اللون والتوازن أو إتقان التقنية)، ثم يكتب وصفاً قصيراً لاختياره الفني.",
    check:"استخدم بطاقة تقدير بسيطة: تحقق المهارة، توظيف العنصر الفني، والمحافظة على الأدوات. اطلب من الطالب وصف قرار فني واحد.",
    support:"قدّم نموذجاً جزئياً وخيارات خامات أقل، وقسّم العمل إلى خطوات قصيرة مع وقت إضافي للتجريب.",
    extension:"اطلب تطوير العمل بإضافة تفصيل مبتكر أو تجربة خامة/تقنية أخرى، مع تبرير أثر الإضافة على العمل.",
    materials:"أعمال مرجعية، أوراق وخامات وأدوات مناسبة، بطاقة معايير، وسائل حماية عند الحاجة."
  },
  "التربية البدنية": {
    warmup:"ابدأ بإحماء تدريجي آمن مرتبط بالمهارة، ثم اعرض حركة تمهيدية بسيطة واسأل الطلاب عن نقطة الأداء التي يجب الانتباه لها.",
    model:"اعرض المهارة من زاويتين إن أمكن، وقسّمها إلى وضع الاستعداد والتنفيذ والمتابعة. اذكر معيارين واضحين للأداء والسلامة.",
    guided:"نظّم محطات تدريب قصيرة بمسافات آمنة. يتدرب الطلاب في أزواج؛ يؤدي الأول ويراقب الثاني معياراً واحداً ثم يتبادلان الدور.",
    independent:"ينفذ كل طالب المهارة عدة محاولات وفق معيار الأداء المحدد، ويسجل تقدمه أو يحصل على تغذية راجعة محددة من المعلم.",
    check:"تحقق من الأداء بقائمة ملاحظة: وضع البداية، تنفيذ الحركة، الاتزان/الدقة، والالتزام بالسلامة.",
    support:"خفف المسافة أو السرعة أو صعوبة الأداة، واسمح بمحاولات إضافية مع التركيز على جزء واحد من المهارة.",
    extension:"ارفع مستوى التحدي تدريجياً بإضافة دقة أو سرعة أو دمج مهارتين، مع بقاء معيار السلامة أساسياً.",
    materials:"أدوات رياضية مناسبة، علامات تحديد المسافات، قائمة ملاحظة، مساحة آمنة."
  }
};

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
  const guide = guides[subject];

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

  const plan = useMemo<Stage[]>(() => {
    const weights = [10,25,35,20,10];
    const raw = weights.map(w => duration*w/100);
    const parts = raw.map(Math.floor);
    const order = raw.map((v,i)=>({i,rest:v-Math.floor(v)})).sort((a,b)=>b.rest-a.rest || a.i-b.i);
    for (let i=0;i<duration-parts.reduce((a,b)=>a+b,0);i++) parts[order[i].i]++;
    return [
      {stage:"تهيئة واستدعاء التعلم السابق",minutes:parts[0],purpose:"تشخيص نقطة البداية وربط الدرس بخبرة سابقة.",teacher:guide.warmup,student:"يفكر كل طالب ويكتب/يذكر استجابة أولية، ثم يشاركها مع زميل أو مع الصف.",check:"استمع إلى إجابات 3–4 طلاب، وسجّل المفهوم السابق الذي يحتاج مراجعة."},
      {stage:"شرح ونمذجة المهارة",minutes:parts[1],purpose:"توضيح المفهوم أو المهارة وإظهار طريقة الأداء الصحيحة.",teacher:guide.model,student:"يتابع النموذج، ويسجل الخطوات أو يجيب عن أسئلة التحقق القصيرة أثناء الشرح.",check:"توقف في منتصف النموذج واسأل: ما الخطوة التالية؟ ولماذا؟"},
      {stage:"تدريب موجه وتعلم تعاوني",minutes:parts[2],purpose:"نقل المسؤولية تدريجياً من المعلم إلى الطلاب مع تغذية راجعة.",teacher:guide.guided+" طبّق استراتيجية «"+strategy+"» بتحديد أدوار واضحة: منفذ، ملاحظ، ومقرر، ثم بدّل الأدوار.",student:"ينفذ المهمة مع زميل/مجموعة، ويشرح اختياره، ويصحح عمله بعد ملاحظة المعلم.",check:"استخدم سؤالاً أو معيار أداء واحداً لكل مجموعة، ولا تكتفِ بملاحظة المتحدث."},
      {stage:"تطبيق فردي مستقل",minutes:parts[3],purpose:"التحقق من قدرة كل طالب على استخدام التعلم دون مساعدة مباشرة.",teacher:guide.independent,student:"ينتج إجابة أو أداءً فردياً يمكن نسبته لكل طالب.",check:"مرّ على الطلاب وسجل أسماء من أتقنوا ومن يحتاجون إلى دعم."},
      {stage:"تقويم ختامي وإغلاق",minutes:parts[4],purpose:"قياس تحقق ناتج التعلم وتحديد الخطوة التعليمية التالية.",teacher:guide.check,student:"يجيب كل طالب عن بطاقة خروج قصيرة أو يؤدي المهمة الختامية بصورة مستقلة.",check:"صنّف النتائج إلى: متقن، يحتاج تدريباً، يحتاج إعادة تعليم. استخدم النتائج في الحصة التالية."}
    ];
  },[duration,guide,strategy]);

  const title = lesson.trim() || "موضوع الدرس";
  const target = outcome.trim() || "يحدد المعلم ناتج التعلم قبل تنفيذ الحصة.";
  const questions = [
    "ما الخطوة/الفكرة الأساسية التي تعلمتها اليوم؟ اشرحها بكلماتك.",
    "طبّق ما تعلمته على مثال أو موقف جديد غير المثال الذي عرضه المعلم.",
    "ما الخطأ المحتمل في هذه المهارة؟ وكيف تتجنبه؟"
  ];
  const draft = (): Draft => ({subject,grade,lesson,duration:durationInput,outcome,strategy,notes,ready});
  const saveDraft = () => {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft())); setSavedAt("حُفظت المسودة على هذا الجهاز"); toast.success("تم حفظ بيانات الخطة على هذا الجهاز"); }
    catch { toast.error("تعذر الحفظ في هذا المتصفح؛ تحقق من إعدادات التخزين"); }
  };
  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft())); setSavedAt("حفظ تلقائي"); } catch { /* explicit save reports storage errors */ } }, 500);
    return () => window.clearTimeout(timer);
  },[hydrated,subject,grade,lesson,durationInput,outcome,strategy,notes,ready]);

  const differentiation = [
    {level:"دعم علاجي",action:guide.support,evidence:"يتحقق المعلم من أداء الطالب على مثال مماثل بمساندة أقل من المرة الأولى."},
    {level:"المستوى المتوقع",action:"ينفذ الطالب المهمة الأساسية بشكل مستقل، ويشرح خطوة أو قراراً واحداً مستخدماً مفردات الدرس.",evidence:"إجابة أو أداء صحيح يحقق ناتج التعلم المعلن."},
    {level:"إثراء",action:guide.extension,evidence:"ينتج الطالب حلاً أو تفسيراً أو تطبيقاً جديداً مع تبرير اختياره."}
  ];
  const html = () => {
    const rows = plan.map(p=>`<tr><td>${escapeHtml(p.stage)}<br><small>${p.minutes} دقيقة</small></td><td>${escapeHtml(p.purpose)}</td><td>${escapeHtml(p.teacher)}</td><td>${escapeHtml(p.student)}</td><td>${escapeHtml(p.check)}</td></tr>`).join("");
    const diff = differentiation.map(d=>`<tr><td>${escapeHtml(d.level)}</td><td>${escapeHtml(d.action)}</td><td>${escapeHtml(d.evidence)}</td></tr>`).join("");
    return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>خطة تنفيذ درس - ${escapeHtml(title)}</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#17212b;line-height:1.65}h1,h2{color:#087f83}table{width:100%;border-collapse:collapse;margin:10px 0 20px}td,th{border:1px solid #cbd5d8;padding:8px;text-align:right;vertical-align:top;font-size:12px}th{background:#e8f5f4}.meta{background:#f3f7f7;padding:12px;border-radius:8px}.note{background:#fff8e8;padding:10px}@media print{body{margin:10mm}tr{break-inside:avoid}h2{break-after:avoid}}</style></head><body><h1>خطة تنفيذ الدرس</h1><div class="meta">المادة: ${escapeHtml(subject)} | الصف: ${escapeHtml(grade)} | الدرس: ${escapeHtml(title)} | زمن الحصة: ${duration} دقيقة<br><b>ناتج التعلم:</b> ${escapeHtml(target)}<br><b>استراتيجية التعلم:</b> ${escapeHtml(strategy)}<br><b>الوسائل:</b> ${escapeHtml(guide.materials)}</div><h2>أولاً: خطوات تنفيذ الحصة</h2><table><thead><tr><th>المرحلة والزمن</th><th>الغرض</th><th>دور المعلم وإجراءاته</th><th>دور الطالب</th><th>التحقق من التعلم</th></tr></thead><tbody>${rows}</tbody></table><h2>ثانياً: أسئلة التحقق وبطاقة الخروج</h2><ol>${questions.map(q=>`<li>${escapeHtml(q)}</li>`).join("")}</ol><h2>ثالثاً: مراعاة الفروق الفردية</h2><table><thead><tr><th>المستوى</th><th>المهمة والإجراء</th><th>دليل تحقق التقدم</th></tr></thead><tbody>${diff}</tbody></table><h2>رابعاً: ملاحظات المعلم بعد التنفيذ</h2><p class="note">${escapeHtml(notes||"ما الذي أتقنه الطلاب؟ ما المفهوم الذي يحتاج إعادة تدريس؟ وما التعديل المقترح للحصة القادمة؟")}</p><p><small>هذه خطة إرشادية قابلة للتعديل وفق محتوى الدرس ومستوى الطلاب وتجهيزات المدرسة.</small></p></body></html>`;
  };
  const print = () => {
    const popup = window.open("","_blank");
    if (!popup) { toast.error("اسمح بالنوافذ المنبثقة ثم أعد محاولة الطباعة."); return; }
    try { popup.document.open(); popup.document.write(html()); popup.document.close(); popup.focus(); window.setTimeout(()=>{try{popup.focus();popup.print();}catch{toast.error("تعذرت الطباعة؛ استخدم تنزيل الخطة.");}},700); }
    catch { popup.close(); toast.error("تعذر تجهيز صفحة الطباعة."); }
  };
  const download = () => {
    try { const blob=new Blob([html()],{type:"text/html;charset=utf-8"}); const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download="خطة-تنفيذ-الدرس.html"; document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(()=>URL.revokeObjectURL(url),1000); toast.success("تم تنزيل الخطة"); }
    catch { toast.error("تعذر تنزيل الخطة"); }
  };

  return <section className="rounded-2xl border border-primary/20 bg-card p-4 sm:p-6 space-y-4">
    <div className="flex flex-wrap items-center gap-3"><div className="rounded-xl bg-primary/10 p-3 text-primary"><Sparkles className="h-6 w-6"/></div><div className="min-w-0 flex-1"><h2 className="text-xl font-extrabold">جهّز حصتي</h2><p className="text-sm text-muted-foreground">خطة تنفيذ إجرائية مرتبطة بالمادة، دون خدمات ذكاء اصطناعي مدفوعة.</p></div><span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-700">قوالب تعليمية مدمجة</span></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className="space-y-1 text-sm font-semibold">المادة<select className="h-10 w-full rounded-md border border-input bg-background px-3" value={subject} onChange={e=>setSubject(e.target.value)}>{subjects.map(s=><option key={s}>{s}</option>)}</select></label>
      <label className="space-y-1 text-sm font-semibold">الصف<select className="h-10 w-full rounded-md border border-input bg-background px-3" value={grade} onChange={e=>setGrade(e.target.value)}>{grades.map(g=><option key={g}>{g}</option>)}</select></label>
      <label className="space-y-1 text-sm font-semibold">زمن الحصة (20–60 دقيقة)<Input type="number" inputMode="numeric" min={20} max={60} step={1} value={durationInput} onChange={e=>setDurationInput(e.target.value)} onBlur={()=>{const n=Number(durationInput);setDurationInput(String(Number.isFinite(n)?Math.max(20,Math.min(60,Math.round(n))):40));}}/></label>
      <label className="space-y-1 text-sm font-semibold sm:col-span-2 lg:col-span-3">عنوان الدرس<Input value={lesson} onChange={e=>setLesson(e.target.value)} placeholder="مثال: جمع الكسور المتشابهة"/></label>
      <label className="space-y-1 text-sm font-semibold sm:col-span-2 lg:col-span-3">ناتج التعلم المتوقع<Textarea value={outcome} onChange={e=>setOutcome(e.target.value)} placeholder="مثال: أن يجمع الطالب كسرين متشابهين مع توضيح خطوات الحل." rows={2}/></label>
      <label className="space-y-1 text-sm font-semibold sm:col-span-2 lg:col-span-3">استراتيجية التدريس<select className="h-10 w-full rounded-md border border-input bg-background px-3" value={strategy} onChange={e=>setStrategy(e.target.value)}>{strategies.map(s=><option key={s}>{s}</option>)}</select></label>
    </div>
    <div className="rounded-xl bg-muted/40 p-3 text-sm"><b>ماذا ستتضمن الخطة؟</b><p className="mt-1 text-muted-foreground">إجراءات تنفيذ خاصة بالمادة، مهمة واضحة للطالب، أسئلة تحقق، تطبيق فردي، دعم علاجي وإثراء، ووسائل مقترحة. أدخل ناتج تعلم محدداً لتصبح الخطة أدق.</p></div>
    <div className="flex flex-wrap items-center gap-2"><Button onClick={()=>{if(!lesson.trim()){toast.error("اكتب عنوان الدرس أولاً");return;}if(!outcome.trim()){toast.error("اكتب ناتج تعلم واضحاً حتى ترتبط الخطة بما تريد من الطلاب إتقانه");return;}setReady(true);}}><CalendarCheck className="h-4 w-4"/>إعداد خطة الحصة</Button><Button variant="outline" onClick={saveDraft}><Save className="h-4 w-4"/>حفظ المسودة</Button><span className="text-xs text-muted-foreground" aria-live="polite">{savedAt}</span></div>
    {ready&&<div className="space-y-4 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-2 font-bold"><Target className="h-5 w-5 text-primary"/>خطة درس: {title}</h3><div className="flex gap-2"><Button variant="outline" onClick={download}><Download className="h-4 w-4"/>تنزيل الخطة</Button><Button onClick={print}><Printer className="h-4 w-4"/>طباعة / PDF</Button></div></div>
      <div className="rounded-xl border border-primary/20 bg-primary/5 p-3"><p className="text-sm font-bold">ناتج التعلم المستهدف</p><p className="mt-1 text-sm">{target}</p><p className="mt-2 text-xs text-muted-foreground">الوسائل: {guide.materials}</p></div>
      <p className="text-xs font-semibold text-primary">مجموع أزمنة المراحل: {plan.reduce((sum,p)=>sum+p.minutes,0)} من {duration} دقيقة</p>
      <div className="space-y-3">{plan.map((p,i)=><article key={p.stage} className="rounded-xl border border-border bg-background p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b>{i+1}. {p.stage}</b><span className="text-xs font-bold text-primary">{p.minutes} دقيقة</span></div><p className="mt-2 text-xs font-semibold text-muted-foreground">الغرض</p><p className="text-sm">{p.purpose}</p><div className="mt-3 grid gap-3 md:grid-cols-2"><div><p className="text-xs font-bold text-primary">إجراءات المعلم</p><p className="mt-1 text-sm leading-7">{p.teacher}</p></div><div><p className="text-xs font-bold text-primary">مهمة الطالب</p><p className="mt-1 text-sm leading-7">{p.student}</p></div></div><div className="mt-3 rounded-lg bg-muted/50 p-2"><p className="text-xs font-bold">كيف أتحقق من التعلم؟</p><p className="mt-1 text-sm">{p.check}</p></div></article>)}</div>
      <div className="rounded-xl border border-border p-3"><h4 className="mb-2 flex items-center gap-2 font-bold"><Users className="h-4 w-4"/>خطة مراعاة الفروق الفردية</h4><div className="space-y-3">{differentiation.map(d=><div key={d.level}><b className="text-sm">{d.level}</b><p className="mt-1 text-sm leading-7">{d.action}</p><p className="text-xs text-muted-foreground">دليل التحقق: {d.evidence}</p></div>)}</div></div>
      <div className="rounded-xl bg-muted/40 p-3"><h4 className="mb-2 flex items-center gap-2 font-bold"><ClipboardList className="h-4 w-4"/>بطاقة خروج وتقويم ختامي</h4><ol className="list-inside list-decimal space-y-2 text-sm">{questions.map(q=><li key={q}>{q}</li>)}</ol><p className="mt-2 text-xs text-muted-foreground">عدّل الأسئلة لتطابق المفهوم المحدد وناتج التعلم، واجمع إجابة من كل طالب.</p></div>
      <div className="rounded-xl bg-muted/40 p-3"><h4 className="mb-1 flex items-center gap-2 font-bold"><BookOpenCheck className="h-4 w-4"/>مراجعة بعد الحصة</h4><p className="text-sm">من أتقن ناتج التعلم؟ ما الخطأ الأكثر تكراراً؟ من يحتاج إعادة تعليم؟ ما الإجراء الذي سأغيره في الحصة القادمة؟</p></div>
      <label className="block space-y-1 text-sm font-semibold">ملاحظات المعلم بعد التنفيذ<Textarea rows={2} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="دوّن أسماء المهارات التي تحتاج تعزيزاً أو ملاحظات التنفيذ"/></label>
    </div>}
  </section>;
}
