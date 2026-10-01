import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, Loader2, Search, Send, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import moeLogo from "@/assets/moe-official-logo.png";
import type { Question } from "@/lib/growth-ai.functions";
import { getSurveyDirectory } from "@/lib/survey-directory.functions";

export const Route = createFileRoute("/survey/$token")({
  head: () => ({
    meta: [
      { title: "استبيان الاحتياجات التدريبية | منصة السلطان الذكية" },
      { name: "description", content: "استبيان لتحديد الاحتياجات التدريبية والنمو المهني لمنسوبي المدرسة." },
      { property: "og:title", content: "استبيان الاحتياجات التدريبية" },
      { property: "og:description", content: "شاركنا احتياجاتك التدريبية لنبني خطة النمو المهني للمدرسة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SurveyPage,
});

type Survey = { id: string; title: string; intro: string; audience: string; questions: Question[] };


const SPECIALIZATIONS: { name: string; subjects: string[] }[] = [
  { name: "اللغة العربية", subjects: ["لغتي", "الكفايات اللغوية", "القراءة", "الإملاء والخط"] },
  { name: "الدراسات الإسلامية", subjects: ["القرآن الكريم", "التوحيد", "الفقه", "الحديث", "التفسير"] },
  { name: "الرياضيات", subjects: ["الرياضيات"] },
  { name: "العلوم", subjects: ["العلوم"] },
  { name: "اللغة الإنجليزية", subjects: ["اللغة الإنجليزية"] },
  { name: "الدراسات الاجتماعية", subjects: ["الدراسات الاجتماعية"] },
  { name: "المهارات الرقمية", subjects: ["المهارات الرقمية"] },
  { name: "التربية الفنية", subjects: ["التربية الفنية"] },
  { name: "التربية البدنية", subjects: ["التربية البدنية والصحية"] },
  { name: "المهارات الحياتية", subjects: ["المهارات الحياتية والأسرية"] },
  { name: "صفوف أولية", subjects: ["جميع مواد الصفوف الأولية"] },
];

function NamePicker({ names, value, onChange }: { names: string[]; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [manual, setManual] = useState(false);
  const list = names.filter((n) => n.includes(q.trim()));
  if (names.length === 0 || manual) {
    return (
      <div>
        <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={120} placeholder="اكتب اسمك الكامل" className="w-full rounded-lg border border-border bg-background px-3 py-2.5" />
        {names.length > 0 && <button type="button" onClick={() => { setManual(false); onChange(""); }} className="mt-2 text-xs font-medium text-primary underline">اختيار الاسم من القائمة</button>}
      </div>
    );
  }
  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2.5 text-right">
        <span className={value ? "font-bold" : "text-muted-foreground"}>{value || "اضغط لاختيار اسمك من القائمة"}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-2 overflow-hidden rounded-lg border border-border bg-background shadow-sm">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن اسمك" className="w-full bg-transparent text-sm outline-none" />
          </div>
          <ul className="max-h-60 overflow-y-auto">
            {list.map((n) => (
              <li key={n}>
                <button type="button" onClick={() => { onChange(n); setOpen(false); setQ(""); }} className={`w-full px-3 py-2.5 text-right text-sm transition hover:bg-accent ${n === value ? "bg-primary/10 font-bold text-primary" : ""}`}>{n}</button>
              </li>
            ))}
            {list.length === 0 && <li className="px-3 py-3 text-center text-xs text-muted-foreground">لا توجد نتائج</li>}
          </ul>
        </div>
      )}
      <button type="button" onClick={() => { setManual(true); onChange(""); }} className="mt-2 text-xs font-medium text-muted-foreground underline">اسمي غير موجود في القائمة</button>
    </div>
  );
}

function SpecPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [sel, setSel] = useState<Record<string, string[]>>({});
  const [active, setActive] = useState<string | null>(null);
  function commit(next: Record<string, string[]>) {
    setSel(next);
    onChange(Object.entries(next).filter(([, v]) => v.length).map(([k, v]) => `${k} (${v.join("، ")})`).join(" ؛ "));
  }
  function toggle(spec: string, sub: string) {
    const cur = sel[spec] ?? [];
    commit({ ...sel, [spec]: cur.includes(sub) ? cur.filter((x) => x !== sub) : [...cur, sub] });
  }
  const chosen = Object.entries(sel).flatMap(([k, v]) => v.map((s) => ({ spec: k, sub: s })));
  const current = SPECIALIZATIONS.find((x) => x.name === active);
  return (
    <div className="space-y-3" data-value={value}>
      <div>
        <p className="mb-2 text-xs text-muted-foreground">١) اختر التخصص</p>
        <div className="flex flex-wrap gap-2">
          {SPECIALIZATIONS.map((x) => {
            const n = (sel[x.name] ?? []).length;
            return (
              <button type="button" key={x.name} onClick={() => setActive(active === x.name ? null : x.name)}
                className={`rounded-full border px-3.5 py-2 text-xs font-medium transition ${active === x.name ? "border-primary bg-primary text-primary-foreground" : n ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary"}`}>
                {x.name}{n > 0 && <span className="mr-1.5 rounded-full bg-gold px-1.5 text-[10px] text-primary">{n}</span>}
              </button>
            );
          })}
        </div>
      </div>
      {current && (
        <div className="rounded-xl border border-border bg-muted/40 p-3">
          <p className="mb-2 text-xs text-muted-foreground">٢) اضغط على المواد التي تدرّسها في «{current.name}»</p>
          <div className="flex flex-wrap gap-2">
            {current.subjects.map((sub) => {
              const on = (sel[current.name] ?? []).includes(sub);
              return (
                <button type="button" key={sub} onClick={() => toggle(current.name, sub)}
                  className={`rounded-full border px-3.5 py-2 text-xs font-medium transition ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:border-primary"}`}>
                  {on ? "✓ " : ""}{sub}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div>
        <p className="mb-2 text-xs text-muted-foreground">المواد التي اخترتها</p>
        {chosen.length === 0 ? <p className="rounded-lg border border-dashed border-border p-3 text-center text-xs text-muted-foreground">لم تختر مادة بعد</p> : (
          <div className="flex flex-wrap gap-2">
            {chosen.map((c) => (
              <span key={c.spec + c.sub} className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 py-1.5 pl-2 pr-3 text-xs font-bold text-primary">
                {c.sub}<span className="font-normal text-muted-foreground">· {c.spec}</span>
                <button type="button" aria-label="إزالة" onClick={() => toggle(c.spec, c.sub)}><X className="h-3.5 w-3.5" /></button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SurveyPage() {
  const { token } = Route.useParams();
  const [s, setS] = useState<Survey | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [ans, setAns] = useState<Record<string, string | string[]>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const [names, setNames] = useState<string[]>([]);

  useEffect(() => {
    void supabase.from("pd_surveys").select("id, title, intro, audience, questions").eq("token", token).maybeSingle().then(({ data }) => setS(data ? { ...data, questions: (data.questions as Question[]) ?? [] } : null));
  }, [token]);

  useEffect(() => {
    getSurveyDirectory({ data: { token } }).then((r) => setNames(r.names)).catch(() => setNames([]));
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!s) return;
    const missing = s.questions.find((q) => q.type === "scale" && !ans[q.id]);
    if (name.trim().length < 2) return setErr("اكتب اسمك الكامل");
    if (missing) return setErr(`أجب عن: ${missing.text}`);
    setBusy(true); setErr("");
    const { error } = await supabase.from("pd_responses").insert({ survey_id: s.id, respondent_name: name.trim(), respondent_role: s.audience === "staff" ? "إداري" : "معلم", answers: ans });
    setBusy(false);
    if (error) setErr("تعذّر الإرسال، أعد المحاولة"); else setDone(true);
  }

  const card = "rounded-2xl border border-border bg-card p-5 shadow-sm";
  return (
    <div className="min-h-screen bg-background px-4 py-8" dir="rtl">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 text-center">
          <img src={moeLogo} alt="وزارة التعليم" className="mx-auto h-16 w-auto" />
          <h1 className="mt-3 font-display text-2xl text-primary sm:text-3xl">{s?.title || "استبيان الاحتياجات التدريبية"}</h1>
          {s?.intro && <p className="mt-2 text-sm text-muted-foreground">{s.intro}</p>}
        </div>
        {s === undefined ? <div className="grid place-items-center p-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        : s === null ? <div className={`${card} text-center text-sm`}>هذا الاستبيان غير متاح أو أُغلق.</div>
        : done ? (
          <div className={`${card} text-center`}><CheckCircle2 className="mx-auto h-12 w-12 text-status" /><h2 className="mt-3 text-xl font-bold">شكرًا لك</h2><p className="mt-1 text-sm text-muted-foreground">وصلت إجاباتك بنجاح.</p></div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className={card}>
              <label className="mb-2 block text-sm font-bold">الاسم الكامل</label>
              <NamePicker names={names} value={name} onChange={setName} />
            </div>
            {s.questions.map((q, i) => (
              <div key={q.id} className={card}>
                <p className="mb-3 text-sm font-bold">{i + 1}. {q.text}</p>
                {q.type === "text" && q.id === "spec" && s.audience !== "staff" ? (
                  <SpecPicker value={(ans[q.id] as string) ?? ""} onChange={(v) => setAns((a) => ({ ...a, [q.id]: v }))} />
                ) : q.type === "text" ? (
                  <textarea value={(ans[q.id] as string) ?? ""} onChange={(e) => setAns({ ...ans, [q.id]: e.target.value })} rows={2} maxLength={1000} className="w-full rounded-lg border border-border bg-background px-3 py-2" />
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {(q.options ?? []).map((o) => {
                      const multi = q.type === "multi";
                      const cur = ans[q.id];
                      const on = multi ? ((cur as string[]) ?? []).includes(o) : cur === o;
                      return (
                        <button type="button" key={o} onClick={() => setAns({ ...ans, [q.id]: multi ? (on ? ((cur as string[]) ?? []).filter((x) => x !== o) : [...((cur as string[]) ?? []), o]) : o })}
                          className={`rounded-full border px-3.5 py-2 text-xs font-medium transition ${on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary"}`}>{o}</button>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
            {err && <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{err}</p>}
            <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 font-bold text-primary-foreground transition hover:-translate-y-0.5 disabled:opacity-60">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />} إرسال الإجابات
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
