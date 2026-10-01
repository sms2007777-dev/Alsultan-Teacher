import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import moeLogo from "@/assets/moe-official-logo.png";
import type { Question } from "@/lib/growth-ai.functions";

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

function SurveyPage() {
  const { token } = Route.useParams();
  const [s, setS] = useState<Survey | null | undefined>(undefined);
  const [name, setName] = useState("");
  const [ans, setAns] = useState<Record<string, string | string[]>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    void supabase.from("pd_surveys").select("id, title, intro, audience, questions").eq("token", token).maybeSingle().then(({ data }) => setS(data ? { ...data, questions: (data.questions as Question[]) ?? [] } : null));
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
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className="w-full rounded-lg border border-border bg-background px-3 py-2.5" />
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
