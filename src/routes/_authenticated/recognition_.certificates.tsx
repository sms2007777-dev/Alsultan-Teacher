import { FunctionGrid, FunctionCard } from "@/components/function-navigation";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Award, Loader2, Medal, MessageCircle, Plus, Printer, Search, Sparkles, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/school-logo";
import moeLogo from "@/assets/moe-official-logo.png";
import { printPage } from "@/lib/print";
import { CERT_DESIGNS, designOf, fillName, type CertDesign } from "@/lib/certificate-designs";
import { generateCertificateText } from "@/lib/certificates-ai.functions";
import { evaluate, loadData, range } from "@/lib/recognition";
import { Button } from "@/components/ui/button";
import { CertificateShare } from "@/components/certificate-share";
import { certificatePeople, certificateRecipient, type CertificatePerson } from "@/lib/certificate-sharing";
import { getCircularRecipients } from "@/lib/circular-recipients.functions";

export const Route = createFileRoute("/_authenticated/recognition_/certificates")({
  beforeLoad: ({ context }) => { if (!context.isAdmin) throw redirect({ to: "/recognition" }); },
  head: () => ({
    meta: [
      { title: "شهادات الشكر والتقدير | منصة السلطان المدرسية" },
      { name: "description", content: "إصدار شهادات شكر وتقدير بعشرة تصاميم، إصدار جماعي، صياغة ذكية، ورقم تسلسلي لكل شهادة." },
      { property: "og:title", content: "شهادات الشكر والتقدير | منصة السلطان المدرسية" },
      { property: "og:description", content: "إصدار وطباعة شهادات الشكر والتقدير لمنسوبي المدرسة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CertificatesPage,
});

type Signer = { title: string; name: string };
type Cert = { id: string; serial: number; recipient_name: string; teacher_id: string | null; title: string; body: string; design: string; signers: Signer[]; cert_date: string };
type Person = CertificatePerson;
const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30";
const DEFAULT_BODY = "يسر إدارة المدرسة أن تتقدم بخالص الشكر والتقدير إلى {الاسم} نظير جهوده المتميزة وعطائه المخلص، سائلين الله له دوام التوفيق والسداد.";
const HIJ = (v: string) => new Date(v + "T12:00:00").toLocaleDateString("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" });
const num = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });

function CertificatesPage() {
  const [tab, setTab] = useState<"new" | "log">("new");
  const [people, setPeople] = useState<Person[]>([]);
  const [school, setSchool] = useState({ name: "", principal: "", edu: "", sch: "", stu: "" });
  const [design, setDesign] = useState("royal");
  const [title, setTitle] = useState("شهادة شكر وتقدير");
  const [body, setBody] = useState(DEFAULT_BODY);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [recipients, setRecipients] = useState<{ name: string; teacher_id: string | null }[]>([]);
  const [pick, setPick] = useState(""); const [manual, setManual] = useState("");
  const [signers, setSigners] = useState<Signer[]>([]);
  const [reason, setReason] = useState(""); const [ai, setAi] = useState<string[]>([]); const [aiBusy, setAiBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [log, setLog] = useState<Cert[]>([]); const [q, setQ] = useState("");
  const [printing, setPrinting] = useState<Cert[] | null>(null);
  const [dueBusy, setDueBusy] = useState(false);
  const [shareList, setShareList] = useState<Cert[]>([]);
  const [shareIndex, setShareIndex] = useState(0);
  const sharing = shareList[shareIndex];
  function openSharing(list: Cert[]) { setShareList(list); setShareIndex(0); }

  async function loadLog() {
    const { data } = await supabase.from("recognition_certificates").select("*").order("serial", { ascending: false }).limit(1000);
    setLog((data ?? []) as unknown as Cert[]);
  }
  useEffect(() => {
    void (async () => {
      const [t, s, p, accounts] = await Promise.all([
        supabase.from("teachers").select("id, full_name, user_id, phone").order("full_name"),
        supabase.from("staff").select("id, full_name, user_id, phone").eq("is_active", true).order("full_name"),
        supabase.from("school_profile").select("*").eq("id", 1).maybeSingle(),
        getCircularRecipients(),
      ]);
      if (t.error || s.error) throw new Error("تعذّر تحميل أسماء المنسوبين وأرقام التواصل");
      setPeople(certificatePeople(accounts, t.data ?? [], s.data ?? []));
      const d = p.data;
      if (d) {
        const sc = { name: d.print_school || d.school_name, principal: d.principal_name, edu: d.deputy_education_name ?? "", sch: d.deputy_school_name ?? "", stu: d.deputy_students_name ?? "" };
        setSchool(sc); setSigners([{ title: "مدير المدرسة", name: sc.principal }]);
      }
    })().catch(() => toast.error("تعذّر تحميل المستخدمين؛ أعد فتح الصفحة قبل اختيار الجميع."));
    void loadLog();
  }, []);
  useEffect(() => { const f = () => setPrinting(null); window.addEventListener("afterprint", f); return () => window.removeEventListener("afterprint", f); }, []);

  const signerOptions: Signer[] = [
    { title: "مدير المدرسة", name: school.principal },
    { title: "وكيل الشؤون التعليمية", name: school.edu },
    { title: "وكيل الشؤون المدرسية", name: school.sch },
    { title: "وكيل شؤون الطلاب", name: school.stu },
  ].filter((s) => s.name);
  const toggleSigner = (s: Signer) => setSigners((cur) => cur.some((c) => c.title === s.title) ? cur.filter((c) => c.title !== s.title) : [...cur, s].slice(0, 3));
  const addRecipient = (name: string, teacher_id: string | null) => { const n = name.trim(); if (!n) return; setRecipients((cur) => cur.some((c) => c.name === n) ? cur : [...cur, { name: n, teacher_id }]); };

  async function addDue() {
    setDueBusy(true);
    try {
      const r = range("month"); const d = await loadData(r.from, r.to);
      const due = evaluate(d).filter((x) => x.eligible);
      if (!due.length) toast.info("لا يوجد مستحقون هذا الشهر"); else { due.forEach((x) => addRecipient(x.name, x.id)); toast.success(`أُضيف ${num(due.length)} من المستحقين في مؤشر الانضباط`); }
    } catch { toast.error("تعذّر جلب المستحقين"); } finally { setDueBusy(false); }
  }
  async function runAi() {
    setAiBusy(true); setAi([]);
    try { const r = await generateCertificateText({ data: { reason, current: body } }); setAi(r.options); }
    catch (e) { toast.error(e instanceof Error ? e.message : "تعذّر التوليد"); } finally { setAiBusy(false); }
  }
  async function issue(mode: "print" | "share" = "print") {
    if (!recipients.length) { toast.error("أضف مكرَّمًا واحدًا على الأقل"); return; }
    if (!title.trim() || !body.trim()) { toast.error("اكتب عنوان الشهادة ونصها"); return; }
    setSaving(true);
    const rows = recipients.map((r) => ({ recipient_name: r.name, teacher_id: r.teacher_id, title, body, design, signers: signers as never, cert_date: date }));
    const { data, error } = await supabase.from("recognition_certificates").insert(rows).select("*");
    setSaving(false);
    if (error) { toast.error("تعذّر حفظ الشهادات"); return; }
    toast.success(`صدرت ${num(rows.length)} شهادة 🎖️`); setRecipients([]); void loadLog();
    const issued = (data ?? []) as unknown as Cert[];
    if (mode === "share") { setTab("log"); openSharing(issued); } else doPrint(issued);
  }
  function doPrint(list: Cert[]) { setPrinting(list); setTimeout(() => printPage(), 700); }
  async function del(id: string) { if (!window.confirm("حذف هذه الشهادة من السجل؟")) return; await supabase.from("recognition_certificates").delete().eq("id", id); void loadLog(); }

  const filtered = useMemo(() => log.filter((c) => !q || `${c.recipient_name} ${c.title} ${c.serial}`.includes(q)), [log, q]);
  const preview: Cert = { id: "p", serial: (log[0]?.serial ?? 0) + 1, recipient_name: recipients[0]?.name || "اسم المكرَّم", teacher_id: null, title, body, design, signers, cert_date: date };

  if (printing) return (
    <div dir="rtl" className="cert-print">
      <style>{`@media print{@page{size:A4 landscape;margin:0}.no-print{display:none!important}} .cert-page{width:297mm;height:210mm;position:relative;page-break-after:always;break-after:page;overflow:hidden}.cert-page:last-child{page-break-after:auto;break-after:auto}`}</style>
      <div className="no-print flex gap-2 p-4"><button onClick={() => setPrinting(null)} className="rounded-lg border border-border px-4 py-2 text-sm">رجوع</button><button onClick={() => printPage()} className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">طباعة</button></div>
      {printing.map((c) => <div key={c.id} className="cert-page"><Certificate c={c} school={school.name} /></div>)}
    </div>
  );

  return (
    <div className="min-h-screen bg-background" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-8">
          <Link to="/recognition" className="grid h-10 w-10 place-items-center rounded-lg border border-border hover:bg-muted" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <Award className="h-6 w-6 text-accent" /><h1 className="font-display text-lg sm:text-xl">شهادات الشكر والتقدير</h1>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-8">
        <FunctionGrid label="وظائف التكريم والشهادات" className="mb-5">
          {([["new", "إصدار شهادات"], ["log", `السجل (${num(log.length)})`]] as const).map(([k, l]) => <FunctionCard key={k} onClick={() => setTab(k)} active={tab === k}>{l}</FunctionCard>)}
        </FunctionGrid>

        {tab === "new" ? (<div className="space-y-5">
          <section className="rounded-2xl border border-border bg-card p-4">
            <h2 className="mb-3 font-display text-base">١. اختر التصميم</h2>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {CERT_DESIGNS.map((d, i) => (
                <button key={d.key} onClick={() => setDesign(d.key)} className={`rounded-xl border p-2 text-start transition hover:-translate-y-0.5 ${design === d.key ? "border-accent ring-2 ring-accent/40" : "border-border"}`}>
                  <Swatch d={d} />
                  <div className="mt-1.5 text-xs font-semibold">{num(i + 1)}. {d.label}</div>
                  <div className="text-[11px] text-muted-foreground">{d.desc}</div>
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <h2 className="font-display text-base">٢. نص الشهادة</h2>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={inp} placeholder="عنوان الشهادة" />
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} className={inp} />
            <p className="text-xs text-muted-foreground">اكتب {"{الاسم}"} في النص ليُستبدل باسم كل مكرَّم تلقائيًا.</p>
            <div className="flex flex-wrap gap-2">
              <input value={reason} onChange={(e) => setReason(e.target.value)} className={`${inp} flex-1 min-w-48`} placeholder="سبب التكريم (مثال: الانضباط التام في الحضور)" />
              <button onClick={runAi} disabled={aiBusy} className="flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm text-accent-foreground disabled:opacity-60">{aiBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}صياغة ذكية</button>
            </div>
            {ai.length > 0 && <div className="space-y-2">{ai.map((o, i) => <button key={i} onClick={() => { setBody(o); setAi([]); }} className="block w-full rounded-lg border border-dashed border-accent/60 p-3 text-start text-sm hover:bg-muted">{o}<span className="ms-2 text-xs text-accent">اعتماد</span></button>)}</div>}
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <h2 className="font-display text-base">٣. المكرَّمون ({num(recipients.length)})</h2>
            <div className="flex flex-wrap gap-2">
              <select value={pick} onChange={(e) => { const p = people.find((x) => x.key === e.target.value); if (p) addRecipient(p.name, p.teacher_id); setPick(""); }} className={`${inp} flex-1 min-w-48`}>
                <option value="">اختر من منسوبي المدرسة…</option>
                {people.map((p) => <option key={p.key} value={p.key}>{p.name} ({p.kind})</option>)}
              </select>
              <button onClick={() => people.filter((p) => p.teacher_id).forEach((p) => addRecipient(p.name, p.teacher_id))} className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-muted">كل المعلمين</button>
              <Button variant="outline" disabled={!people.length} onClick={() => people.forEach((p) => addRecipient(p.name, p.teacher_id))}><Users />جميع المستخدمين</Button>
              <button onClick={addDue} disabled={dueBusy} className="flex items-center gap-1 rounded-lg border border-accent px-3 py-2 text-sm hover:bg-muted">{dueBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Medal className="h-4 w-4 text-accent" />}المستحقون للتحفيز</button>
            </div>
            <div className="flex gap-2">
              <input value={manual} onChange={(e) => setManual(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { addRecipient(manual, null); setManual(""); } }} className={inp} placeholder="أو اكتب اسمًا يدويًا (طالب، ولي أمر، جهة…)" />
              <button onClick={() => { addRecipient(manual, null); setManual(""); }} className="grid w-10 place-items-center rounded-lg border border-border" aria-label="إضافة"><Plus className="h-4 w-4" /></button>
            </div>
            {recipients.length > 0 && <div className="flex flex-wrap gap-1.5">{recipients.map((r) => <span key={r.name} className="flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs">{r.name}<button onClick={() => setRecipients((c) => c.filter((x) => x.name !== r.name))} aria-label="إزالة"><X className="h-3 w-3" /></button></span>)}<button onClick={() => setRecipients([])} className="text-xs text-destructive">مسح الكل</button></div>}
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <h2 className="font-display text-base">٤. التوقيع والتاريخ</h2>
            <div className="flex flex-wrap gap-2">{signerOptions.map((s) => <label key={s.title} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm"><input type="checkbox" checked={signers.some((c) => c.title === s.title)} onChange={() => toggleSigner(s)} />{s.title}: {s.name}</label>)}</div>
            <label className="flex items-center gap-2 text-sm">التاريخ <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-border bg-background px-2 py-1" /> <span className="text-muted-foreground">{HIJ(date)}</span></label>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4">
            <h2 className="mb-3 font-display text-base">معاينة</h2>
            <div className="overflow-x-auto"><div className="mx-auto overflow-hidden rounded-lg border border-border" style={{ width: 618, height: 437 }}><div style={{ width: 1123, height: 794, transform: "scale(0.55)", transformOrigin: "top right" }}><Certificate c={preview} school={school.name} /></div></div></div>
            <button onClick={() => void issue("print")} disabled={saving} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />}إصدار وطباعة {num(recipients.length || 0)} شهادة</button>
            <Button className="mt-3 w-full" disabled={saving || !recipients.length} onClick={() => void issue("share")}><MessageCircle />إصدار وتجهيز للإرسال عبر واتساب</Button>
          </section>
        </div>) : (
          <div className="space-y-3">
            <div className="relative"><Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground" /><input value={q} onChange={(e) => setQ(e.target.value)} className={`${inp} pr-9`} placeholder="ابحث بالاسم أو الرقم" /></div>
            {filtered.length === 0 ? <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">لا توجد شهادات بعد.</div> :
              <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full text-sm"><thead className="bg-muted/50"><tr><th className="p-2">الرقم</th><th className="p-2 text-start">المكرَّم</th><th className="p-2">العنوان</th><th className="p-2">التصميم</th><th className="p-2">التاريخ</th><th className="p-2"></th></tr></thead>
                <tbody>{filtered.map((c) => <tr key={c.id} className="border-t border-border"><td className="p-2 text-center">{num(c.serial)}</td><td className="p-2">{c.recipient_name}</td><td className="p-2 text-center">{c.title}</td><td className="p-2 text-center">{designOf(c.design).label}</td><td className="p-2 text-center">{HIJ(c.cert_date)}</td><td className="p-2"><div className="flex justify-center gap-1"><Button variant="outline" size="icon" title="إرسال الشهادة عبر واتساب" aria-label={`إرسال شهادة ${c.recipient_name} عبر واتساب`} onClick={() => openSharing([c])}><MessageCircle /></Button><button onClick={() => doPrint([c])} className="rounded-lg border border-border p-1.5 hover:bg-muted" aria-label="طباعة"><Printer className="h-4 w-4" /></button><button onClick={() => del(c.id)} className="rounded-lg border border-border p-1.5 text-destructive hover:bg-muted" aria-label="حذف"><Trash2 className="h-4 w-4" /></button></div></td></tr>)}</tbody></table></div>}
            {filtered.length > 1 && <Button variant="outline" onClick={() => openSharing(filtered)}><MessageCircle />تجهيز شهادات النتائج للإرسال ({num(filtered.length)})</Button>}
            {filtered.length > 1 && <button onClick={() => doPrint(filtered)} className="flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm hover:bg-muted"><Printer className="h-4 w-4" />طباعة كل النتائج ({num(filtered.length)})</button>}
          </div>
        )}
      </main>
      {sharing && <CertificateShare key={sharing.id} name={sharing.recipient_name} serial={sharing.serial} phone={certificateRecipient(sharing, people)?.phone ?? ""} position={`${num(shareIndex + 1)} من ${num(shareList.length)}`} onClose={() => setShareList([])} {...(shareIndex + 1 < shareList.length ? { onNext: () => setShareIndex(i => i + 1) } : {})}><Certificate c={sharing} school={school.name} /></CertificateShare>}
    </div>
  );
}

function Swatch({ d }: { d: CertDesign }) {
  return <div className="h-14 rounded-md" style={{ background: d.bg, border: `${Math.max(3, d.frameWidth / 2)}px ${d.style} ${d.frame}`, boxShadow: `inset 0 0 0 3px ${d.bg}, inset 0 0 0 4px ${d.inner}` }}><div className="pt-3 text-center text-[10px]" style={{ color: d.accent }}>{d.ornament || "شكر"}</div></div>;
}

/** الشهادة بحجم A4 أفقي (1123×794 بكسل). ألوانها جزء من تصميم الشهادة المطبوعة. */
function Certificate({ c, school }: { c: Cert; school: string }) {
  const d = designOf(c.design);
  return (
    <div dir="rtl" style={{ width: "100%", height: "100%", minHeight: 794, background: d.bg, color: d.ink, padding: 28, boxSizing: "border-box", fontFamily: "var(--font-sans)" }}>
      <div style={{ height: "100%", border: `${d.frameWidth}px ${d.style} ${d.frame}`, padding: 10, boxSizing: "border-box" }}>
        <div style={{ height: "100%", border: `1.5px solid ${d.inner}`, padding: "28px 60px", boxSizing: "border-box", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
          <div style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "flex-start", fontSize: 14 }}>
            <div style={{ textAlign: "right", lineHeight: 1.7 }}>المملكة العربية السعودية<br />وزارة التعليم<br />{school}</div>
            <div className="flex items-center gap-5"><img src={moeLogo} alt="وزارة التعليم" style={{ height: 64, filter: d.key === "night" ? "invert(1) brightness(1.6)" : undefined }} /><Logo print onBrand={d.key === "night"} className="h-14 w-32" /></div>
            <div style={{ textAlign: "left", lineHeight: 1.7 }}>الرقم: {num(c.serial)}<br />التاريخ: {HIJ(c.cert_date)}</div>
          </div>
          {d.ornament && <div style={{ color: d.accent, fontSize: 22, marginTop: 8 }}>{d.ornament}</div>}
          <div style={{ fontFamily: d.titleFont, fontSize: d.compact ? 46 : 56, fontWeight: 700, color: d.accent, marginTop: 6 }}>{c.title}</div>
          <div style={{ fontSize: 20, marginTop: d.compact ? 24 : 14 }}>تُمنح هذه الشهادة إلى</div>
          <div style={{ fontFamily: d.titleFont, fontSize: 40, fontWeight: 700, margin: "10px 0", borderBottom: `2px solid ${d.accent}`, padding: "0 40px 6px" }}>{c.recipient_name}</div>
          <div style={{ fontSize: d.compact ? 22 : 21, lineHeight: 2, maxWidth: 860, marginTop: 10, flex: 1 }}>{fillName(c.body, c.recipient_name)}</div>
          <div style={{ width: "100%", display: "flex", justifyContent: c.signers.length > 1 ? "space-between" : "flex-end", padding: "0 40px", fontSize: 17 }}>
            {c.signers.map((s) => <div key={s.title} style={{ textAlign: "center", minWidth: 200 }}><div style={{ fontWeight: 700, color: d.accent }}>{s.title}</div>{s.title === "مدير المدرسة" ? <div data-principal-signature style={{ height: 64, marginTop: 4, position: "relative" }} /> : <><div style={{ marginTop: 4 }}>{s.name}</div><div style={{ marginTop: 18 }}>التوقيع: ................</div></>}</div>)}
          </div>
        </div>
      </div>
    </div>
  );
}
