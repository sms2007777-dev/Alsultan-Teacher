import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, Loader2, Search, Send, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import moeLogo from "@/assets/moe-official-logo.png";
import type { Question } from "@/lib/growth-ai.functions";
import { AUD_ROLE } from "@/lib/survey-audiences";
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


function NamePicker({ names, preferred, value, onChange }: { names: string[]; preferred: string[]; value: string; onChange: (v: string) => void }) {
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
                <button type="button" onClick={() => { onChange(n); setOpen(false); setQ(""); }} className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-right text-sm transition hover:bg-accent ${n === value ? "bg-primary/10 font-bold text-primary" : ""}`}><span>{n}</span>{preferred.includes(n) && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">من بيانات المنصة</span>}</button>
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

function SurveyPage() {
  const { token } = Route.useParams();
  const [s, setS] = useState<Survey | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [ans, setAns] = useState<Record<string, string | string[]>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const [names, setNames] = useState<string[]>([]);
  const [preferred, setPreferred] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    void supabase.from("pd_surveys").select("id, title, intro, audience, questions").eq("token", token).maybeSingle().then(({ data }) => setS(data ? { ...data, questions: (data.questions as Question[]) ?? [] } : null));
  }, [token]);

  useEffect(() => {
    let alive = true;
    (async () => {
      let r: { names: string[]; preferred: string[] } = { names: [], preferred: [] };
      try { r = await getSurveyDirectory({ data: { token } }); } catch { /* قائمة فارغة */ }
      if (!alive) return;
      setNames(r.names); setPreferred(r.preferred);
      // تعبئة الاسم تلقائيًا: المستخدم المسجّل دخوله أولًا، ثم المسمى الوحيد المطابق في بيانات المنصة
      let auto = "";
      try {
        const { data: u } = await supabase.auth.getUser();
        if (u.user) {
          const { data: mine } = await supabase.rpc("my_person_names");
          const norm = (x: string) => x.replace(/\s+/g, " ").trim();
          auto = (mine ?? []).map(norm).find((n) => r.names.includes(n)) ?? "";
        }
      } catch { /* غير مسجّل */ }
      if (!auto && r.preferred.length === 1) auto = r.preferred[0];
      if (auto && alive) setName((cur) => cur || auto);
    })();
    return () => { alive = false; };
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!s) return;
    const missing = s.questions.find((q) => q.type === "scale" && !ans[q.id]);
    if (name.trim().length < 2) return setErr("اكتب اسمك الكامل");
    if (missing) return setErr(`أجب عن: ${missing.text}`);
    setBusy(true); setErr("");
    const { error } = await supabase.from("pd_responses").insert({ survey_id: s.id, respondent_name: name.trim(), respondent_role: AUD_ROLE[s.audience] ?? "معلم", answers: ans });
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
              <NamePicker names={names} preferred={preferred} value={name} onChange={(v) => { setTouched(true); setName(v); }} />
            </div>
            {s.questions.map((q, i) => (
              <div key={q.id} className={card}>
                <p className="mb-3 text-sm font-bold">{i + 1}. {q.text}</p>
                {q.type === "text" ? (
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
