import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ArrowRight, Copy, ExternalLink, MessageCircle, Printer, RefreshCw, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StudentLevelDocument } from "@/components/student-level-document";
import { getStudentLevelAdmin } from "@/lib/student-level.functions";
import { normalizeStudentName } from "@/lib/student-level";
import { printPage } from "@/lib/print";
import { preferWhatsAppWeb } from "@/lib/communication";

export const Route = createFileRoute("/_authenticated/teacher-work_/student-levels")({
  beforeLoad: ({ context }) => { if (!context.isAdmin) throw redirect({ to: "/dashboard" }); },
  loader: () => getStudentLevelAdmin(),
  head: () => ({ meta: [
    { title: "بطاقة مستوى الطالب | منصة السلطان المدرسية" },
    { name: "description", content: "بطاقات نتائج الطلاب المرتبطة بتحليل النتائج والخطط العلاجية ورابط موحد لأولياء الأمور." },
    { property: "og:title", content: "بطاقة مستوى الطالب | منصة السلطان المدرسية" },
    { property: "og:description", content: "إدارة ومعاينة بطاقات مستوى الطلاب ومشاركة رابط الاطلاع الموحد." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: StudentLevelsAdmin,
});

function StudentLevelsAdmin() {
  const loaded = Route.useLoaderData();
  const refreshFn = useServerFn(getStudentLevelAdmin);
  const [data, setData] = useState(loaded);
  const [selectedKey, setSelectedKey] = useState(() => loaded.cards.find(c => c.scopes.length)?.key ?? loaded.cards[0]?.key ?? "");
  const [scopeKey, setScopeKey] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const query = normalizeStudentName(search);
  const filtered = data.cards.filter(c => normalizeStudentName(`${c.name} ${c.grade}`).includes(query));
  // البطاقة المعروضة هي دائمًا الطالب الظاهر في القائمة بعد البحث، لا آخر طالب فُتح قبله.
  const card = filtered.find(c => c.key === selectedKey) ?? filtered[0];
  const scope = card?.scopes.find(s => s.key === scopeKey) ?? card?.scopes[0];
  const unifiedUrl = () => `${window.location.origin}/student-level`;
  const copy = async () => { try { await navigator.clipboard.writeText(unifiedUrl()); toast.success("نُسخ الرابط الموحد"); } catch { toast.error("تعذر النسخ؛ افتح الرابط وانسخه من المتصفح."); } };
  const refresh = async () => { setBusy(true); try { setData(await refreshFn()); toast.success("تم تحديث البطاقات من أحدث النتائج"); } catch (e) { toast.error(e instanceof Error ? e.message : "تعذر التحديث"); } finally { setBusy(false); } };
  return <main dir="rtl" className="min-h-screen bg-background">
    <header className="student-level-no-print border-b border-border bg-background"><div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-4 sm:px-6">
      <Button asChild variant="outline" size="icon"><Link to="/teacher-work/results" aria-label="العودة إلى تحليل النتائج"><ArrowRight /></Link></Button>
      <div className="min-w-0 flex-1"><h1 className="text-2xl font-black text-primary">بطاقة مستوى الطالب</h1><p className="text-sm text-muted-foreground">تتحدث مباشرة من تحليل النتائج وبيانات التواصل والخطط العلاجية الفعلية.</p></div>
      <Button variant="outline" disabled={busy} onClick={() => void refresh()}><RefreshCw className={busy ? "animate-spin" : ""} />تحديث النتائج</Button>
    </div></header>
    <div className="student-level-no-print mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
      <section className="grid grid-cols-3 gap-3">{[
        [data.stats.students, "طلاب التواصل"], [data.stats.withResults, "لديهم نتائج مرتبطة"], [data.stats.withoutResults, "بانتظار ربط نتائج"],
      ].map(([value, label]) => <div key={label} className="rounded-xl border border-border bg-card p-3 text-center"><strong className="block text-2xl text-primary">{numberLabel(Number(value))}</strong><span className="text-xs text-muted-foreground">{label}</span></div>)}</section>
      <section className="rounded-xl border border-gold/40 bg-gold-soft/40 p-4">
        <h2 className="font-extrabold text-primary">رابط موحد لأولياء الأمور</h2><p className="mt-1 text-sm text-muted-foreground">يدخل ولي الأمر برقم جواله المسجل، وتظهر له بطاقات جميع أبنائه فقط. الجلسة مؤقتة ولا تظهر أرقام الجوال في الرابط.</p>
        <div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" onClick={() => void copy()}><Copy />نسخ الرابط</Button><Button variant="outline" asChild><Link to="/student-level" target="_blank"><ExternalLink />فتح صفحة ولي الأمر</Link></Button><Button onClick={() => { const text = `بطاقة مستوى الطالب\nيمكنكم الاطلاع على نتائج الأبناء عبر الرابط الموحد باستخدام رقم الجوال المسجل لدى المدرسة:\n${unifiedUrl()}`; const base = preferWhatsAppWeb() ? "https://web.whatsapp.com/send?text=" : "https://wa.me/?text="; window.open(base + encodeURIComponent(text), "_blank", "noopener,noreferrer"); }}><MessageCircle />مشاركة الرابط عبر واتساب</Button></div>
      </section>
      <section className="grid gap-3 rounded-xl border border-border bg-card p-4 md:grid-cols-2">
        <label className="relative block"><span className="sr-only">بحث عن طالب</span><Search className="pointer-events-none absolute start-3 top-3 size-4 text-muted-foreground" /><Input aria-label="بحث عن طالب" className="ps-9" value={search} onChange={e => setSearch(e.target.value)} placeholder="ابحث بالاسم أو الصف" /></label>
        <label className="flex items-center gap-2 text-sm font-bold"><Users className="size-4 text-primary" /><span>الطالب</span><select aria-label="اختيار الطالب" className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-2" value={card?.key ?? ""} onChange={e => { setSelectedKey(e.target.value); setScopeKey(""); }}>{filtered.map(c => <option key={c.key} value={c.key}>{c.name} — {c.grade}{c.scopes.length ? "" : " (لا توجد نتائج)"}</option>)}</select></label>
        {card && card.scopes.length > 0 && <label className="flex items-center gap-2 text-sm font-bold md:col-span-2"><span>الاختبار أو الفترة</span><select aria-label="اختيار الاختبار أو الفترة" className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-2" value={scope?.key ?? ""} onChange={e => setScopeKey(e.target.value)}>{card.scopes.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>}
      </section>
      {card && scope && <div className="flex justify-end"><Button variant="outline" onClick={() => void printPage()}><Printer />طباعة / حفظ PDF</Button></div>}
    </div>
    <div className="mx-auto max-w-4xl px-3 pb-10 sm:px-6">
      {card && scope ? <StudentLevelDocument card={card} scope={scope} schoolName={data.schoolName} dept={data.dept} /> : <p className="rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">{card ? "لم تُربط نتائج هذا الطالب ببطاقته بعد؛ راجع تطابق الاسم الكامل والصف والفصل بين مركز التواصل وتحليل النتائج. لا يعني ذلك عدم رصد درجاته." : "لا توجد بيانات طلاب في مركز التواصل."}</p>}
    </div>
  </main>;
}
function numberLabel(value: number) { return new Intl.NumberFormat("ar-SA").format(value); }
