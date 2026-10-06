import { useLayoutEffect, useRef } from "react";

export type DecisionPerson = { name: string; hint: string; national_id?: string };
type DecisionData = { person_name: string; category: string; task: string; decision_date: string; start_date: string | null; end_date: string | null; body: string };

function dateLabel(date: string) {
  if (!date) return "……………………";
  return new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "numeric", year: "numeric" }).format(new Date(`${date}T12:00:00`));
}

export function assignmentDecisionText(a: Omit<DecisionData, "body" | "decision_date">) {
  return `بناءً على الصلاحيات الممنوحة لنا، وما ورد في الدليل التنظيمي لمدارس التعليم العام، ولما تقتضيه مصلحة العمل؛ نقرر ما يلي:\n\nتكليف ${a.category || "المعلم"} / ${a.person_name || "……………………"} بمهمة: ${a.task || "……………………"}${a.start_date ? `، اعتبارًا من ${dateLabel(a.start_date)}` : ""}${a.end_date ? ` وحتى ${dateLabel(a.end_date)}` : ""}، وفق المهام المقررة.\n\nعلى المكلَّف تنفيذ المهام المسندة إليه وفق الأنظمة والتعليمات، والتعاون مع منسوبي المدرسة بما يحقق أهداف العمل المدرسي.\n\nمع تمنياتنا لك بالتوفيق، سائلين الله تعالى أن يوفقك في أداء مهامك.\nشاكرين لك تعاونك، والله يحفظكم ويرعاكم.`;
}

export function AssignmentDecision({ decision, people, principal }: { decision: DecisionData; people: DecisionPerson[]; principal: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const matches = people.filter((p) => p.name.trim() === decision.person_name.trim());
  const ids = [...new Set(matches.map((p) => p.national_id?.trim()).filter(Boolean))];
  const nationalId = ids.length === 1 ? ids[0] : "غير مسجل";
  const day = decision.decision_date ? new Intl.DateTimeFormat("ar-SA", { weekday: "long" }).format(new Date(`${decision.decision_date}T12:00:00`)) : "—";
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--decision-font-size", "11pt");
    let size = 11;
    while (el.scrollHeight > el.clientHeight + 1 && size > 7) {
      size -= 0.25;
      el.style.setProperty("--decision-font-size", `${size}pt`);
    }
  }, [decision.body, decision.person_name, decision.task, principal]);
  return (
    <div ref={ref} className="assignment-decision" dir="rtl">
      <h2 className="ad-title">قرار التكليف</h2>
      <p className="ad-subject">بشأن: تكليف {decision.category === "معلم" ? "المعلمين" : decision.category}</p>
      <div className="ad-meta"><span>اليوم: {day}</span><span>التاريخ: {dateLabel(decision.decision_date)} هـ</span><span>المدة: {decision.start_date ? dateLabel(decision.start_date) : "—"}{decision.end_date ? ` — ${dateLabel(decision.end_date)}` : " · عام دراسي"}</span></div>
      <table className="ad-table"><colgroup><col className="ad-id-col" /><col /></colgroup><thead><tr><th>رقم السجل المدني</th><th>الاسم</th></tr></thead><tbody><tr><td dir="ltr">{nationalId}</td><td>{decision.person_name || "……………………"}</td></tr></tbody></table>
      <p className="ad-principal-intro">إن مدير المدرسة: {principal || "………………………………"}</p>
      <div className="ad-body">{decision.body || assignmentDecisionText(decision)}</div>
      <div className="ad-ack"><p>اسم المكلَّف: {decision.person_name || "………………………………"}</p><p>التوقيع: ………………………………………………</p></div>
      <div className="ad-approval"><b>يعتمد مدير المدرسة:</b><p>{principal || "………………………………"}</p></div>
      <ul className="ad-copies"><li>✓ صورة للمسؤول عن المتابعة مع التحية والتقدير.</li><li>✓ صورة لملفه.</li><li>✓ الأصل في ملف القرارات المدرسية.</li></ul>
    </div>
  );
}