import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Loader2, LogOut, Printer, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StudentLevelDocument } from "@/components/student-level-document";
import type { StudentLevelPayload } from "@/lib/student-level";
import { printPage } from "@/lib/print";

export const Route = createFileRoute("/student-level")({
  head: () => ({ meta: [
    { title: "بطاقة مستوى الطالب | منصة السلطان المدرسية" },
    { name: "description", content: "اطلاع ولي الأمر على نتائج الأبناء والخطط العلاجية باستخدام رقم الجوال المسجل لدى المدرسة." },
    { property: "og:title", content: "بطاقة مستوى الطالب | منصة السلطان المدرسية" },
    { property: "og:description", content: "دخول خاص لولي الأمر لعرض بطاقات نتائج أبنائه." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex, nofollow, noarchive" }, { name: "referrer", content: "no-referrer" },
  ] }),
  component: StudentLevelParentPage,
});

function StudentLevelParentPage() {
  const [data, setData] = useState<StudentLevelPayload | null>(null);
  const [phone, setPhone] = useState("");
  const [selectedKey, setSelectedKey] = useState("");
  const [scopeKey, setScopeKey] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const load = async (initial = false) => {
    if (!initial) setBusy(true);
    try {
      const response = await fetch("/api/public/student-level", { credentials: "same-origin", headers: { Accept: "application/json" } });
      if (!response.ok) { if (initial) return; throw new Error("انتهت الجلسة؛ أدخل رقم الجوال مرة أخرى."); }
      const payload = await response.json() as StudentLevelPayload;
      setData(payload); setSelectedKey(old => payload.cards.some(c => c.key === old) ? old : payload.cards[0]?.key ?? ""); setScopeKey(""); setError("");
    } catch (e) { if (!initial) setError(e instanceof Error ? e.message : "تعذر تحميل البطاقة."); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(true); }, []);
  const login = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/public/student-level", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ phone }) });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message || "تعذر الدخول.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر الدخول."); setBusy(false); }
  };
  const logout = async () => { setBusy(true); try { await fetch("/api/public/student-level", { method: "DELETE", credentials: "same-origin" }); } finally { setData(null); setPhone(""); setSelectedKey(""); setScopeKey(""); setBusy(false); } };
  const card = data?.cards.find(c => c.key === selectedKey) ?? data?.cards[0];
  const scope = card?.scopes.find(s => s.key === scopeKey) ?? card?.scopes[0];
  if (!data) return <main className="student-level-no-print mx-auto flex min-h-[70vh] max-w-lg items-center px-4 py-8" dir="rtl">
    <section className="w-full rounded-[24px] border border-border bg-surface p-6 shadow-brand sm:p-8">
      <ShieldCheck className="mx-auto size-11 text-primary" /><h1 className="mt-4 text-center text-2xl font-black text-primary">بطاقة مستوى الطالب</h1>
      <p className="mt-3 text-center text-sm leading-7 text-muted-foreground">أدخل رقم الجوال المسجل في بيانات التواصل بالمدرسة لعرض بطاقات جميع الأبناء المرتبطين به.</p>
      <form className="mt-6 space-y-4" onSubmit={login}><label className="block space-y-2"><span className="text-sm font-bold">رقم جوال ولي الأمر</span><Input aria-label="رقم جوال ولي الأمر" type="tel" inputMode="tel" dir="ltr" className="text-end" placeholder="05xxxxxxxx" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} required maxLength={40} /></label>{error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}<Button type="submit" className="w-full" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <ShieldCheck />}عرض بطاقات الأبناء</Button></form>
      <p className="mt-5 border-t border-border pt-4 text-xs leading-6 text-muted-foreground">لا يُطلب إنشاء حساب أو رمز تحقق. الجلسة مؤقتة، ومحاولات الدخول محدودة ومسجلة. لا تشارك رقمك مع غيرك؛ معرفة الرقم قد تتيح الاطلاع على النتائج.</p>
    </section>
  </main>;
  return <main className="mx-auto max-w-4xl px-3 pb-10 sm:px-6" dir="rtl">
    <div className="student-level-no-print py-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-black text-primary">بطاقات مستوى الأبناء</h1><p className="text-sm text-muted-foreground">عرض فقط؛ لا يمكن تعديل النتائج أو حذفها.</p></div><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="تحديث النتائج" disabled={busy} onClick={() => void load()}><RefreshCw className={busy ? "animate-spin" : ""} /></Button><Button variant="outline" onClick={() => void logout()}><LogOut />خروج</Button></div></div>
      {error && <p role="alert" className="mt-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {data.cards.length > 1 && <label className="mt-5 block space-y-2 text-sm font-bold">اختر الابن<select aria-label="اختيار الابن" className="h-11 w-full rounded-lg border border-input bg-background px-3" value={card?.key ?? ""} onChange={e => { setSelectedKey(e.target.value); setScopeKey(""); }}>{data.cards.map(c => <option key={c.key} value={c.key}>{c.name} — {c.grade}</option>)}</select></label>}
      {card && card.scopes.length > 0 && <label className="mt-4 block space-y-2 text-sm font-bold">الاختبار أو الفترة الدراسية<select aria-label="اختيار الاختبار أو الفترة" className="h-11 w-full rounded-lg border border-input bg-background px-3" value={scope?.key ?? ""} onChange={e => setScopeKey(e.target.value)}>{card.scopes.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>}
      {card && scope && <Button className="mt-4" variant="outline" onClick={() => void printPage()}><Printer />طباعة / حفظ PDF</Button>}
    </div>
    {card && scope ? <StudentLevelDocument card={card} scope={scope} schoolName={data.schoolName} dept={data.dept} /> : <p className="rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">{card ? "لم تُربط نتائج هذا الطالب ببطاقته بعد. قد تختلف كتابة اسمه في النتائج؛ تواصل مع المدرسة لمراجعة الاسم الكامل والصف والفصل، ولا يعني ذلك عدم رصد درجاته." : "لا توجد بطاقات أبناء مرتبطة بهذا الرقم."}</p>}
  </main>;
}
