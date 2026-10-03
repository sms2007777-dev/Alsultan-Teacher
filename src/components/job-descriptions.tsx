import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BookOpen, Users, ClipboardPaste, Plus, Printer, RotateCcw, Save, Sparkles, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

// المهام المرجعية وفق الدليل التنظيمي لمدارس التعليم العام
export const GUIDE: { code: string; title: string; tasks: string[] }[] = [
  { code: "teacher", title: "المعلم", tasks: ["الإسهام في تحقيق رؤية المدرسة ورسالتها وأهدافها.", "تدريس المواد المسندة إليه وفق الخطط والمناهج المعتمدة.", "إعداد الدروس وتخطيطها وتنفيذها باستراتيجيات تدريس فاعلة.", "توظيف التقنية ومصادر التعلم في العملية التعليمية.", "تقويم تعلم الطلاب بأساليب متنوعة ورصد النتائج وتحليلها.", "تنفيذ الخطط العلاجية والإثرائية ومراعاة الفروق الفردية.", "المحافظة على النظام وضبط سلوك الطلاب داخل الفصل.", "المشاركة في الإشراف اليومي والمناوبة وحصص الانتظار.", "المشاركة في مجالس المدرسة ولجانها والنشاط الطلابي.", "التواصل مع أولياء الأمور وإطلاعهم على مستوى أبنائهم.", "المشاركة في برامج التطوير المهني وتبادل الخبرات.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
  { code: "vp_teachers", title: "وكيل شؤون المعلمين", tasks: ["الإسهام في إعداد الخطة التشغيلية للمدرسة ومتابعة تنفيذها.", "إعداد الجدول المدرسي وتوزيع الحصص على المعلمين.", "إعداد جداول الانتظار والإشراف والمناوبة ومتابعة تنفيذها.", "متابعة دوام المعلمين وانضباطهم وتطبيق الأنظمة المتعلقة بذلك.", "متابعة تنفيذ المناهج والخطط الدراسية وتوزيع المقررات.", "الإشراف على الاختبارات وإعداد جداولها ولجانها.", "متابعة احتياجات المعلمين التدريبية وتنظيم برامج التطوير المهني.", "متابعة سجلات المعلمين وملفاتهم الإدارية.", "الإسهام في تقويم الأداء الوظيفي للمعلمين.", "رفع التقارير الدورية لمدير المدرسة.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
  { code: "vp_students", title: "وكيل شؤون الطلاب", tasks: ["الإسهام في إعداد الخطة التشغيلية للمدرسة ومتابعة تنفيذها.", "متابعة قبول الطلاب وتسجيلهم ونقلهم وتحديث بياناتهم في الأنظمة.", "متابعة مواظبة الطلاب وغيابهم وتأخرهم واتخاذ الإجراءات النظامية.", "تطبيق قواعد السلوك والمواظبة بالتنسيق مع الموجه الطلابي.", "متابعة الطابور الصباحي وانصراف الطلاب بأمان.", "الإشراف على سجلات الطلاب وملفاتهم وشهاداتهم.", "التواصل مع أولياء الأمور في ما يخص شؤون أبنائهم.", "متابعة النقل المدرسي والمقصف والخدمات الطلابية.", "الإسهام في تنظيم الاختبارات ورصد النتائج.", "رفع التقارير الدورية لمدير المدرسة.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
  { code: "counselor", title: "الموجه الطلابي", tasks: ["إعداد خطة التوجيه والإرشاد الطلابي وتنفيذها بعد اعتمادها.", "تنفيذ البرامج الإنمائية والوقائية والعلاجية.", "دراسة الحالات الفردية للطلاب ومتابعتها بسرية تامة.", "متابعة سلوك الطلاب ومواظبتهم والإسهام في معالجة المشكلات.", "متابعة الطلاب المتأخرين دراسيًا والمتفوقين.", "تعزيز القيم والاتجاهات الإيجابية لدى الطلاب.", "توعية الطلاب مهنيًا وتعليميًا ومساعدتهم على اختيار مساراتهم.", "توثيق التواصل مع أولياء الأمور ودعوتهم عند الحاجة.", "تنسيق أعمال لجنة التوجيه والإرشاد والقيام بمهام مقررها.", "إعداد التقارير الدورية والسجلات الخاصة بالتوجيه.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
  { code: "health", title: "الموجه الصحي", tasks: ["إعداد خطة الصحة المدرسية وتنفيذها بعد اعتمادها.", "نشر الوعي الصحي بين الطلاب ومنسوبي المدرسة.", "متابعة الحالات المرضية والمزمنة وتوثيقها في السجل الصحي.", "تقديم الإسعافات الأولية والإشراف على صندوقها.", "التنسيق مع الوحدة الصحية والمراكز الصحية لبرامج الفحص والتطعيم.", "متابعة صحة البيئة المدرسية والمقصف ومياه الشرب.", "المشاركة في فريق الأمن والسلامة المدرسية.", "التواصل مع أولياء أمور الطلاب ذوي الحالات الصحية.", "إعداد التقارير الدورية عن الحالة الصحية.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
  { code: "activity", title: "رائد النشاط", tasks: ["إعداد خطة النشاط الطلابي وتنفيذها بعد اعتمادها.", "تشكيل جماعات النشاط وتوزيع الطلاب عليها وفق ميولهم.", "الإشراف على برامج النشاط داخل المدرسة وخارجها.", "تنظيم المسابقات والرحلات والفعاليات والمناسبات الوطنية.", "اكتشاف مواهب الطلاب ورعايتها بالتنسيق مع معلم الموهوبين.", "متابعة تنفيذ برامج الطابور الصباحي والإذاعة المدرسية.", "توثيق برامج النشاط وإبراز إنجازات الطلاب.", "حصر احتياجات النشاط ومتابعة توفيرها.", "إعداد التقارير الدورية عن النشاط الطلابي.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
  { code: "lab", title: "محضر المختبر", tasks: ["تجهيز المختبر وإعداد التجارب العملية بالتنسيق مع معلمي العلوم.", "المحافظة على الأجهزة والمواد والأدوات وحسن تخزينها.", "جرد محتويات المختبر دوريًا وتحديث سجلاته.", "حصر احتياجات المختبر من الأجهزة والمواد ورفعها.", "تطبيق قواعد الأمن والسلامة داخل المختبر.", "تنظيف الأدوات بعد الاستخدام والتخلص الآمن من المواد.", "مساعدة المعلمين والطلاب أثناء تنفيذ التجارب.", "الإبلاغ عن الأعطال ومتابعة صيانتها.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
  { code: "gifted", title: "معلم الموهوبين", tasks: ["إعداد خطة رعاية الموهوبين وتنفيذها بعد اعتمادها.", "الإسهام في الكشف عن الطلاب الموهوبين وفق الأدوات المعتمدة.", "تنفيذ البرامج الإثرائية الملائمة لقدرات الموهوبين.", "إعداد ملفات الطلاب الموهوبين ومتابعة نموهم.", "تدريب الطلاب على المسابقات والأولمبيادات والمشاريع البحثية.", "توعية المعلمين وأولياء الأمور بخصائص الموهوبين واحتياجاتهم.", "التنسيق مع إدارة الموهوبين والجهات ذات العلاقة.", "إعداد التقارير الدورية عن البرنامج.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
  { code: "special_ed", title: "معلم التربية الخاصة", tasks: ["المشاركة في تشخيص الطلاب ذوي الإعاقة وصعوبات التعلم.", "إعداد الخطة التربوية الفردية لكل طالب وتنفيذها.", "تقديم الخدمات التعليمية في غرفة المصادر أو الفصل.", "تكييف المناهج وطرق التقويم بما يناسب احتياجات الطلاب.", "متابعة تقدم الطلاب وتقويمهم دوريًا.", "التنسيق مع معلمي الفصل العادي والموجه الطلابي.", "التواصل مع أولياء الأمور وإشراكهم في الخطة الفردية.", "المحافظة على سجلات الطلاب وسريتها.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
  { code: "admin_assistant", title: "المساعد الإداري", tasks: ["إدخال بيانات الطلاب والمعلمين وتحديثها في الأنظمة الإلكترونية.", "إعداد المكاتبات والتقارير والإحصاءات المطلوبة.", "حفظ الملفات والسجلات وتنظيمها وفق أنظمة الحفظ.", "متابعة الغياب اليومي ورصده في النظام.", "استقبال المراجعين وتوجيههم.", "المساعدة في أعمال الاختبارات ورصد الدرجات.", "المحافظة على سرية المعلومات والوثائق.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
  { code: "secretary", title: "السكرتير", tasks: ["استقبال المعاملات الواردة وقيدها وتوزيعها.", "إعداد المعاملات الصادرة وقيدها ومتابعتها.", "تنظيم مواعيد مدير المدرسة واجتماعاته.", "إعداد محاضر الاجتماعات والمكاتبات الرسمية.", "حفظ التعاميم والأنظمة وتصنيفها وتعميمها على المعنيين.", "استقبال المراجعين والاتصالات وتوجيهها.", "المحافظة على سرية المعاملات والوثائق.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
  { code: "services", title: "عامل الخدمات", tasks: ["المحافظة على نظافة المرافق المدرسية والفصول والساحات.", "فتح الفصول والمرافق وإغلاقها في المواعيد المحددة.", "نقل الأثاث والتجهيزات داخل المدرسة عند الحاجة.", "الإبلاغ عن الأعطال والتلفيات في المبنى.", "المساعدة في تجهيز المناسبات والفعاليات المدرسية.", "المحافظة على ممتلكات المدرسة وحسن استخدامها.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
  { code: "guard", title: "حارس المدرسة", tasks: ["حراسة المبنى المدرسي ومحتوياته والمحافظة عليه.", "فتح أبواب المدرسة وإغلاقها في المواعيد المحددة.", "تنظيم دخول وخروج الزوار والتحقق من هوياتهم وتسجيلهم.", "منع خروج الطلاب أثناء الدوام إلا بإذن رسمي.", "الإبلاغ الفوري عن أي حادث أو خطر يهدد سلامة المدرسة.", "متابعة تشغيل الإنارة الخارجية ووسائل السلامة.", "المشاركة في خطط الإخلاء والطوارئ.", "تنفيذ ما يُسند إليه من مهام ذات علاقة بعمله."] },
];

type Row = {
  id?: string;
  code: string;
  title: string;
  organizational_link: string;
  direct_supervisor: string;
  subordinates: string;
  job_goal: string;
  required_qualifications: string;
  tasks: string[];
  is_custom: boolean;
  holders: string[];
};
type Person = { name: string; role: string; teacher: boolean };
const coll = new Intl.Collator("ar-SA");
const inputCls = "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

export function JobDescriptions({ print, header }: { print: (n: ReactNode) => void; header: (title: string) => ReactNode }) {
  const [saved, setSaved] = useState<Row[]>([]);
  const [sel, setSel] = useState<string>(GUIDE[0]!.code);
  const [draft, setDraft] = useState<Row | null>(null);
  const [newTask, setNewTask] = useState("");
  const [paste, setPaste] = useState<string | null>(null);
  const [newRole, setNewRole] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [people, setPeople] = useState<Person[]>([]);
  const [pick, setPick] = useState("");

  async function load() {
    const { data } = await supabase.from("job_descriptions").select("*");
    setSaved((data ?? []).map((d) => ({
      id: d.id,
      code: d.code,
      title: d.title,
      organizational_link: d.organizational_link ?? "",
      direct_supervisor: (d as { direct_supervisor?: string }).direct_supervisor ?? "",
      subordinates: (d as { subordinates?: string }).subordinates ?? "",
      job_goal: d.job_goal ?? "",
      required_qualifications: d.required_qualifications ?? "",
      tasks: (d.tasks as string[]) ?? [],
      is_custom: d.is_custom,
      holders: ((d as { holders?: unknown }).holders as string[]) ?? [],
    })));
  }
  useEffect(() => {
    load();
    (async () => {
      const [t, st] = await Promise.all([
        supabase.from("teachers").select("full_name"),
        supabase.from("staff").select("full_name, position, is_active"),
      ]);
      const ps: Person[] = [
        ...(t.data ?? []).map((x) => ({ name: x.full_name, role: "معلم", teacher: true })),
        ...(st.data ?? []).filter((x) => x.is_active !== false).map((x) => ({ name: x.full_name, role: x.position || "إداري", teacher: false })),
      ];
      setPeople(ps.sort((a, b) => coll.compare(a.name, b.name)));
    })();
  }, []);

  const list: Row[] = useMemo(() => {
    const base = GUIDE.map((g) => saved.find((s) => s.code === g.code) ?? {
      code: g.code,
      title: g.title,
      organizational_link: "",
      direct_supervisor: "",
      subordinates: "",
      job_goal: "",
      required_qualifications: "",
      tasks: g.tasks,
      is_custom: false,
      holders: [],
    });
    return [...base, ...saved.filter((s) => s.is_custom)];
  }, [saved]);
  const current = list.find((r) => r.code === sel) ?? list[0]!;
  useEffect(() => { setDraft({ ...current, tasks: [...current.tasks], holders: [...current.holders] }); setPaste(null); setPick(""); }, [sel, saved]); // eslint-disable-line

  if (!draft) return null;
  const dirty = JSON.stringify(draft.tasks) !== JSON.stringify(current.tasks)
    || JSON.stringify(draft.holders) !== JSON.stringify(current.holders)
    || draft.title !== current.title
    || draft.organizational_link !== current.organizational_link
    || draft.direct_supervisor !== current.direct_supervisor
    || draft.subordinates !== current.subordinates
    || draft.job_goal !== current.job_goal
    || draft.required_qualifications !== current.required_qualifications;
  const setTasks = (t: string[]) => setDraft({ ...draft, tasks: t });
  const splitLines = (txt: string) => txt.split(/\r?\n/).map((l) => l.replace(/^\s*([-•*▪●◦]|\(?[0-9٠-٩]+[).\-–:]|[أ-ي][).\-–])\s*/, "").trim()).filter(Boolean);

  async function save() {
    setBusy(true);
    const { error } = await supabase.from("job_descriptions").upsert({
      code: draft!.code,
      title: draft!.title.trim() || "وصف وظيفي",
      organizational_link: draft!.organizational_link.trim(),
      direct_supervisor: draft!.direct_supervisor.trim(),
      subordinates: draft!.subordinates.trim(),
      job_goal: draft!.job_goal.trim(),
      required_qualifications: draft!.required_qualifications.trim(),
      tasks: draft!.tasks,
      holders: draft!.holders,
      is_custom: draft!.is_custom,
      updated_at: new Date().toISOString(),
    }, { onConflict: "code" });
    setBusy(false);
    if (error) return alert("تعذّر الحفظ");
    await load();
  }
  async function addRole() {
    const t = (newRole ?? "").trim(); if (!t) return;
    const code = "c_" + Date.now().toString(36);
    const { error } = await supabase.from("job_descriptions").insert({ code, title: t, organizational_link: "", direct_supervisor: "", subordinates: "", job_goal: "", required_qualifications: "", tasks: [], is_custom: true });
    if (error) return alert("تعذّر الإضافة");
    setNewRole(null); await load(); setSel(code);
  }
  async function removeRole() {
    if (!confirm(`حذف الوصف الوظيفي «${current.title}»؟`)) return;
    await supabase.from("job_descriptions").delete().eq("code", current.code);
    setSel(GUIDE[0]!.code); await load();
  }
  const guide = GUIDE.find((g) => g.code === draft.code);

  function doPrint(name?: string) {
    const tasks = draft!.tasks;
    const chars = tasks.reduce((n, t) => n + t.length, 0);
    const load = Math.max(tasks.length / 18, chars / 1400);
    const fs = Math.max(7, Math.min(9.5, 9.5 / Math.sqrt(Math.max(1, load))));
    const d = draft!;
    const shorts: [string, ReactNode][] = [];
    if (d.title.trim()) shorts.push(["المسمى الوظيفي", d.title.trim()]);
    shorts.push(["اسم الموظف", <b key="n">{name || "……………………………"}</b>]);
    if (d.organizational_link.trim()) shorts.push(["الارتباط التنظيمي", d.organizational_link.trim()]);
    if (d.direct_supervisor.trim()) shorts.push(["المسؤول المباشر", d.direct_supervisor.trim()]);
    if (d.subordinates.trim()) shorts.push(["المسؤولون تجاهه", d.subordinates.trim()]);
    const shortRows: [string, ReactNode][][] = [];
    for (let i = 0; i < shorts.length; i += 2) shortRows.push(shorts.slice(i, i + 2));
    const longRows: [string, string][] = [];
    if (d.job_goal.trim()) longRows.push(["الهدف الوظيفي", d.job_goal.trim()]);
    if (d.required_qualifications.trim()) longRows.push(["المؤهلات والخبرات المطلوبة", d.required_qualifications.trim()]);
    print(
      <div className="jd-doc" style={{ fontSize: `${fs}pt` }}>
        {header(`الوصف الوظيفي — ${draft!.title}`)}
        <table className="jd-print-table jd-info-table">
          <tbody>
            {shortRows.map((pair, i) => (
              <tr key={i}>
                <th>{pair[0]![0]}</th>
                <td colSpan={pair[1] ? 1 : 3}>{pair[0]![1]}</td>
                {pair[1] && <><th>{pair[1][0]}</th><td>{pair[1][1]}</td></>}
              </tr>
            ))}
            {longRows.map(([label, v]) => (
              <tr key={label}><th>{label}</th><td colSpan={3} className="jd-info-long">{v}</td></tr>
            ))}
          </tbody>
        </table>
        <table className="jd-task-table">
          <colgroup><col className="jd-task-number-col" /><col /></colgroup>
          <thead><tr><th colSpan={2}>المهام والمسؤوليات الوظيفية ({tasks.length.toLocaleString("ar-SA", { useGrouping: false })} مهمة)</th></tr></thead>
          <tbody>{tasks.map((t, i) => <tr key={i}><td className="jd-task-no">{(i + 1).toLocaleString("ar-SA", { useGrouping: false })}</td><td>{t}</td></tr>)}</tbody>
        </table>
        <div className="jd-sign">
          <div><b>الموظف</b><span>اطلعت على ما ورد أعلاه وألتزم بتنفيذه</span><span>الاسم: {name || "……………………"}</span><span>التوقيع: ……………………</span><span>التاريخ: ……/……/……١٤٤هـ</span></div>
          <div><b>مدير المدرسة</b><span>&nbsp;</span><span>الاسم: ……………………</span><span>التوقيع: ……………………</span><span>الختم:</span></div>
        </div>
      </div>,
    );
  }
  const avail = people.filter((p) => (draft.code === "teacher" ? p.teacher : true) && !draft.holders.includes(p.name));
  const addHolder = (n: string) => { const v = n.trim(); if (v && !draft.holders.includes(v)) setDraft({ ...draft, holders: [...draft.holders, v].sort(coll.compare) }); setPick(""); };

  return (
    <section className="grid gap-5 lg:grid-cols-[280px_1fr]">
      <aside className="space-y-2 rounded-2xl border border-border bg-card p-3">
        <div className="flex items-center gap-2 px-2 pb-2 pt-1 text-sm font-medium"><BookOpen className="h-4 w-4 text-gold" />الوظائف</div>
        <div className="max-h-[60vh] space-y-1 overflow-y-auto lg:max-h-none">
          {list.map((r) => (
            <button key={r.code} onClick={() => setSel(r.code)} className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-right text-sm transition ${sel === r.code ? "bg-primary text-primary-foreground shadow" : "hover:bg-muted"}`}>
              <span>{r.title}</span>
              <span className={`rounded-full px-2 text-[11px] ${sel === r.code ? "bg-primary-foreground/20" : "bg-gold/15 text-gold"}`}>{r.tasks.length.toLocaleString("ar-SA", { useGrouping: false })}</span>
            </button>
          ))}
        </div>
        {newRole === null ? (
          <button onClick={() => setNewRole("")} className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-gold/60 py-2.5 text-sm text-gold transition hover:bg-gold/5"><Plus className="h-4 w-4" />إضافة وظيفة جديدة</button>
        ) : (
          <div className="space-y-2 rounded-lg border border-border p-2">
            <input autoFocus value={newRole} onChange={(e) => setNewRole(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addRole()} placeholder="مثال: أمين مصادر التعلم" className={inputCls} />
            <div className="flex gap-2"><button onClick={addRole} className="flex-1 rounded-lg bg-primary py-2 text-sm text-primary-foreground">إضافة</button><button onClick={() => setNewRole(null)} className="rounded-lg border border-border px-3 text-sm">إلغاء</button></div>
          </div>
        )}
      </aside>

      <div className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 flex-1 font-display text-2xl">{draft.title || "وصف وظيفي"}</h2>
          <button onClick={() => doPrint()} disabled={!draft.tasks.length} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm transition hover:border-primary disabled:opacity-50"><Printer className="h-4 w-4 text-gold" />طباعة A4</button>
          {draft.is_custom && <button onClick={removeRole} className="grid h-10 w-10 place-items-center rounded-lg border border-border text-destructive hover:border-destructive" aria-label="حذف الوظيفة"><Trash2 className="h-4 w-4" /></button>}
        </div>

        <div className="grid gap-3 rounded-xl border border-border bg-background p-4 sm:grid-cols-2">
          <p className="text-[11px] text-muted-foreground sm:col-span-2">الخانات المعبّأة فقط تظهر في الطباعة، والفارغة تُحذف تلقائيًا.</p>
          <label className="block text-xs font-medium text-muted-foreground">المسمى الوظيفي
            <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} className={`${inputCls} mt-1.5`} placeholder="اكتب المسمى الوظيفي" />
          </label>
          <label className="block text-xs font-medium text-muted-foreground">الارتباط التنظيمي
            <input value={draft.organizational_link} onChange={(e) => setDraft({ ...draft, organizational_link: e.target.value })} className={`${inputCls} mt-1.5`} placeholder="مثال: يرتبط بمدير المدرسة" />
          </label>
          <label className="block text-xs font-medium text-muted-foreground">المسؤول المباشر
            <input value={draft.direct_supervisor} onChange={(e) => setDraft({ ...draft, direct_supervisor: e.target.value })} className={`${inputCls} mt-1.5`} placeholder="مثال: وكيل شؤون المعلمين" />
          </label>
          <label className="block text-xs font-medium text-muted-foreground">المسؤولون تجاهه
            <input value={draft.subordinates} onChange={(e) => setDraft({ ...draft, subordinates: e.target.value })} className={`${inputCls} mt-1.5`} placeholder="مثال: المعلمون، الإداريون" />
          </label>
          <label className="block text-xs font-medium text-muted-foreground sm:col-span-2">الهدف الوظيفي
            <textarea value={draft.job_goal} onChange={(e) => setDraft({ ...draft, job_goal: e.target.value })} rows={3} className="mt-1.5 w-full rounded-lg border border-border bg-card p-3 text-sm leading-7 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20" placeholder="اكتب الهدف الوظيفي" />
          </label>
          <label className="block text-xs font-medium text-muted-foreground sm:col-span-2">المؤهلات والخبرات المطلوبة
            <textarea value={draft.required_qualifications} onChange={(e) => setDraft({ ...draft, required_qualifications: e.target.value })} rows={3} className="mt-1.5 w-full rounded-lg border border-border bg-card p-3 text-sm leading-7 outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20" placeholder="اكتب المؤهلات والخبرات المطلوبة" />
          </label>
        </div>

        <div className="space-y-3 rounded-xl border border-gold/40 bg-gold/5 p-3">
          <div className="flex items-center gap-2 text-sm font-medium"><Users className="h-4 w-4 text-gold" />{draft.code === "teacher" ? "المعلمون المشمولون بهذا الوصف" : "الموظفون المشمولون بهذا الوصف"}<span className="rounded-full bg-gold/20 px-2 text-[11px] text-gold">{draft.holders.length.toLocaleString("ar-SA", { useGrouping: false })}</span></div>
          <div className="flex gap-2">
            <select value={pick} onChange={(e) => addHolder(e.target.value)} className={inputCls}>
              <option value="">{draft.code === "teacher" ? "اختر اسم المعلم لإضافته…" : "اختر الاسم لإضافته…"}</option>
              {avail.map((p) => <option key={p.name + p.role} value={p.name}>{p.name} — {p.role}</option>)}
            </select>
                      </div>
          {draft.holders.length > 0 && (
            <ul className="grid gap-2 sm:grid-cols-2">
              {draft.holders.map((h) => (
                <li key={h} className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{h}</span>
                  <button onClick={() => doPrint(h)} disabled={!draft.tasks.length} className="grid h-8 w-8 place-items-center rounded-md text-gold hover:bg-gold/10 disabled:opacity-40" aria-label={`طباعة وصف ${h}`}><Printer className="h-4 w-4" /></button>
                  <button onClick={() => setDraft({ ...draft, holders: draft.holders.filter((x) => x !== h) })} className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:text-destructive" aria-label={`إزالة ${h}`}><X className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[11px] text-muted-foreground">اضغط أيقونة الطابعة بجانب الاسم لطباعة وصفه باسمه، ثم «حفظ الوصف» لاعتماد القائمة.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {guide && <button onClick={() => setTasks([...guide.tasks])} className="inline-flex items-center gap-2 rounded-lg bg-gold/15 px-3 py-2 text-sm text-gold transition hover:bg-gold/25"><Sparkles className="h-4 w-4" />توليد من الدليل التنظيمي</button>}
          <button onClick={() => setPaste(paste === null ? "" : null)} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm transition hover:border-primary"><ClipboardPaste className="h-4 w-4 text-primary" />لصق مهام</button>
          {dirty && <button onClick={() => setDraft({ ...current, tasks: [...current.tasks], holders: [...current.holders] })} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm"><RotateCcw className="h-4 w-4" />تراجع</button>}
        </div>

        {paste !== null && (
          <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
            <textarea autoFocus value={paste} onChange={(e) => setPaste(e.target.value)} rows={6} placeholder="الصق المهام هنا — كل مهمة في سطر، وتُزال الترقيمات تلقائيًا" className="w-full rounded-lg border border-border bg-background p-3 text-sm leading-7 outline-none focus:border-primary" />
            <div className="flex flex-wrap gap-2">
              <button onClick={() => { setTasks([...draft.tasks, ...splitLines(paste)]); setPaste(null); }} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">إضافة إلى المهام ({splitLines(paste).length.toLocaleString("ar-SA", { useGrouping: false })})</button>
              <button onClick={() => { setTasks(splitLines(paste)); setPaste(null); }} className="rounded-lg border border-border px-4 py-2 text-sm">استبدال الكل</button>
              <button onClick={() => setPaste(null)} className="rounded-lg px-3 py-2 text-sm text-muted-foreground">إلغاء</button>
            </div>
          </div>
        )}

        <ol className="space-y-2">
          {draft.tasks.map((t, i) => (
            <li key={i} className="group flex items-start gap-3 rounded-xl border border-border bg-background p-2.5 transition hover:border-gold/60">
              <span className="mt-1.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-bold text-primary">{(i + 1).toLocaleString("ar-SA", { useGrouping: false })}</span>
              <textarea value={t} rows={1} onChange={(e) => { const n = [...draft.tasks]; n[i] = e.target.value; setTasks(n); }} className="min-h-9 flex-1 resize-none bg-transparent py-1.5 text-sm leading-7 outline-none [field-sizing:content]" />
              <button onClick={() => setTasks(draft.tasks.filter((_, j) => j !== i))} className="mt-1 grid h-8 w-8 place-items-center rounded-lg text-muted-foreground opacity-60 transition hover:text-destructive group-hover:opacity-100" aria-label="حذف المهمة"><X className="h-4 w-4" /></button>
            </li>
          ))}
          {!draft.tasks.length && <li className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">لا توجد مهام بعد — أضفها يدويًا أو بالصق</li>}
        </ol>

        <div className="flex gap-2">
          <input value={newTask} onChange={(e) => setNewTask(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && newTask.trim()) { setTasks([...draft.tasks, newTask.trim()]); setNewTask(""); } }} placeholder="اكتب مهمة جديدة ثم اضغط إضافة" className={inputCls} />
          <button onClick={() => { if (newTask.trim()) { setTasks([...draft.tasks, newTask.trim()]); setNewTask(""); } }} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border px-4 text-sm hover:border-primary"><Plus className="h-4 w-4" />إضافة</button>
        </div>

        {(dirty || (!current.id && !draft.is_custom)) && (
          <div className="sticky bottom-3 flex items-center justify-between gap-3 rounded-xl border border-gold/50 bg-card/95 p-3 shadow-lg backdrop-blur">
            <span className="text-xs text-muted-foreground">{dirty ? "لديك تعديلات غير محفوظة" : "هذه مهام الدليل الافتراضية — احفظها لاعتمادها"}</span>
            <button onClick={save} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground disabled:opacity-60"><Save className="h-4 w-4" />حفظ الوصف</button>
          </div>
        )}
      </div>
    </section>
  );
}
