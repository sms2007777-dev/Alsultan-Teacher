import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getDiagnosticStudentTest, submitDiagnosticStudent } from "@/lib/diagnostic-delivery.functions";
import { scoreSummary, studentTest, type StudentTest } from "@/lib/diagnostic-delivery";
import { formatMarks } from "@/lib/diagnostic-tests";
import { gradeName } from "@/lib/textbook-lessons";

export const Route = createFileRoute("/answer/diagnostic")({
  validateSearch: (search: Record<string, unknown>): { test?: string } => { const t = search["test"]; return typeof t === "string" && /^[0-9a-f-]{36}$/i.test(t) ? { test: t } : {}; },
  head: () => ({ meta: [
    { title: "الاختبار الإلكتروني | منصة السلطان المدرسية" },
    { name: "description", content: "يدخل الطالب برقم مشاركته الخاص ويجيب عن اختباره مرة واحدة." },
    { property: "og:title", content: "الاختبار الإلكتروني | منصة السلطان المدرسية" },
    { property: "og:description", content: "يدخل الطالب برقم مشاركته الخاص ويجيب عن اختباره مرة واحدة." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: StudentAnswer,
});

const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-base";
const arabic = (e: unknown, fallback: string) => (e instanceof Error && /[\u0600-\u06FF]/.test(e.message) ? e.message : fallback);

function StudentAnswer() {
  const { test } = Route.useSearch();
  const open = useServerFn(getDiagnosticStudentTest);
  const submit = useServerFn(submitDiagnosticStudent);
  const [code, setCode] = useState("");
  const [data, setData] = useState<StudentTest | null>(null);
  const [answers, setAnswers] = useState<Record<string, number | string | null>>({});
  const [done, setDone] = useState<Record<string, number | null> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const clean = code.trim().replace(/\s+/g, "");

  const enter = async () => {
    if (!test) return;
    setBusy(true); setError("");
    try {
      const parsed = studentTest.safeParse(await open({ data: { test, code: clean } }));
      if (!parsed.success) throw new Error("تعذر فتح الاختبار");
      setData(parsed.data);
      if (parsed.data.answered) setDone(parsed.data.result?.method === "electronic" ? parsed.data.result.scores : {});
    } catch (e) { setError(arabic(e, "تعذر فتح الاختبار؛ تأكد من رقم المشاركة")); }
    finally { setBusy(false); }
  };
  const send = async () => {
    if (!test || !data) return;
    if (!confirm("تسليم الإجابة؟ لا يمكن الإجابة مرة ثانية بعد التسليم.")) return;
    setBusy(true); setError("");
    try {
      const r = await submit({ data: { test, code: clean, answers } }) as { scores?: Record<string, number | null> } | null;
      setDone(r?.scores ?? {});
    } catch (e) { setError(arabic(e, "تعذر تسليم الإجابة؛ أعد المحاولة")); }
    finally { setBusy(false); }
  };

  const objective = data?.questions.filter((q) => q.type !== "essay") ?? [];
  const sum = done && data ? scoreSummary(done, objective) : null;
  return <main dir="rtl" className="mx-auto min-h-screen max-w-2xl bg-background px-4 pb-16 pt-6">
    <h1 className="font-display text-2xl font-bold">الاختبار الإلكتروني</h1>
    {!test ? <p role="alert" className="mt-4 text-sm text-destructive">رابط الاختبار غير صحيح. اطلب الرابط من معلمك.</p> : !data ? <form className="mt-4 space-y-3 rounded-2xl border border-border bg-card p-4" onSubmit={(e) => { e.preventDefault(); void enter(); }}>
      <label className="block text-sm font-bold">رقم المشاركة الخاص بك<input aria-label="رقم المشاركة" dir="ltr" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} className={`${inp} mt-1 font-mono`} /></label>
      <p className="text-xs leading-6 text-muted-foreground">اكتب الرقم الذي أعطاك إياه معلمك. الرقم خاص بك ولا تشاركه مع أحد.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy || clean.length < 16}>{busy && <Loader2 className="animate-spin" />}دخول</Button>
    </form> : done ? <div role="status" className="mt-4 space-y-2 rounded-2xl border border-border bg-card p-4 text-sm leading-7">
      <p className="font-bold">{data.name}</p>
      {data.result && data.result.method !== "electronic" ? <p>لديك إجابة سابقة لهذا الاختبار، ولا تُقبل إجابة ثانية إلا بعد أن يحذفها معلمك.</p> : <>
        <p>تم استلام إجابتك لاختبار «{data.title}».</p>
        {sum && objective.length > 0 && <p data-testid="student-score">درجتك في الأسئلة الموضوعية: <b>{formatMarks(Math.round(sum.total * 100))}</b> من {formatMarks(Math.round(sum.maximum * 100))}</p>}
        {data.questions.some((q) => q.type === "essay") && <p className="text-muted-foreground">الأسئلة المقالية يصححها معلمك.</p>}
      </>}
    </div> : <div className="mt-4 space-y-4">
      <div className="rounded-2xl border border-border bg-card p-4 text-sm leading-7"><p className="font-bold">{data.name}</p><p>{data.title} · {data.subject} · {gradeName(data.grade)}</p><p className="text-xs text-muted-foreground">تجيب مرة واحدة فقط. راجع إجاباتك قبل التسليم.</p></div>
      <ol className="space-y-3">{data.questions.map((q, i) => <li key={q.id} className="rounded-2xl border border-border bg-card p-4 text-sm leading-7">
        <p className="whitespace-pre-wrap font-bold">{(i + 1).toLocaleString("ar-SA")}. {q.text} <span className="font-normal text-muted-foreground">({formatMarks(Math.round(q.marks * 100))} د)</span></p>
        {q.type === "essay" ? <textarea aria-label={`إجابة السؤال ${i + 1}`} rows={4} maxLength={4000} value={typeof answers[q.id] === "string" ? (answers[q.id] as string) : ""} onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))} className={`${inp} mt-2`} /> : <div role="radiogroup" aria-label={`خيارات السؤال ${i + 1}`} className="mt-2 space-y-2">{q.options.map((o, n) => <label key={n} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 ${answers[q.id] === n ? "border-primary bg-primary/10" : "border-border"}`}><input type="radio" name={q.id} className="mt-1.5 size-4 shrink-0" checked={answers[q.id] === n} onChange={() => setAnswers((a) => ({ ...a, [q.id]: n }))} /><span>{o}</span></label>)}</div>}
      </li>)}</ol>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button disabled={busy} onClick={() => void send()}>{busy && <Loader2 className="animate-spin" />}تسليم الإجابة</Button>
    </div>}
  </main>;
}
