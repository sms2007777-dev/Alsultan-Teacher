import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, Pencil, Printer, Save, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { printPage } from "@/lib/print";
import { ar } from "@/lib/schedule-utils";

const RANKS = { practitioner: "ممارس", advanced: "متقدم", expert: "خبير" } as const;
type Rank = keyof typeof RANKS | "none";
type Person = { id: string; name: string; role: string; staff: boolean };
type Lic = { id: string; person_id: string; is_staff: boolean; rank: Rank; license_no: string; notes: string };
const NOTE_OPTS = ["تجاوز العمر", "لم يجتز"];
const coll = new Intl.Collator("ar-SA");
const roleOf = (p: string) => (p.includes("وكيل") ? "وكيل" : p.includes("موجه") && !p.includes("صحي") ? "موجه طلابي" : p.includes("رائد") ? "رائد نشاط" : "");
const inp = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none";

export function ProfessionalLicenses() {
  const [people, setPeople] = useState<Person[]>([]);
  const [lics, setLics] = useState<Lic[]>([]);
  const [q, setQ] = useState("");
  const [roleF, setRoleF] = useState("");
  const [edit, setEdit] = useState<{ person: Person; license_no: string; notes: string; rank: Rank } | null>(null);
  const [printing, setPrinting] = useState(false);

  async function load() {
    const [t, s, l] = await Promise.all([
      supabase.from("teachers").select("id,full_name"),
      supabase.from("staff").select("id,full_name,position").eq("is_active", true),
      supabase.from("professional_licenses").select("*"),
    ]);
    const names = new Set<string>();
    const list: Person[] = (t.data ?? []).map((x) => { names.add(x.full_name.trim()); return { id: x.id, name: x.full_name, role: "معلم", staff: false }; });
    (s.data ?? []).forEach((x) => { const r = roleOf(x.position || ""); if (r && !names.has(x.full_name.trim())) list.push({ id: x.id, name: x.full_name, role: r, staff: true }); });
    setPeople(list.sort((a, b) => coll.compare(a.name, b.name)));
    setLics((l.data ?? []) as Lic[]);
  }
  useEffect(() => { void load(); }, []);

  const byPerson = useMemo(() => new Map(lics.map((l) => [l.person_id, l])), [lics]);
  const shown = people.filter((p) => (!roleF || p.role === roleF) && (!q || p.name.includes(q.trim())));
  const total = shown.length || 1;
  const counts = (Object.keys(RANKS) as (keyof typeof RANKS)[]).map((k) => ({ k, n: shown.filter((p) => byPerson.get(p.id)?.rank === k).length }));
  const none = shown.filter((p) => { const r = byPerson.get(p.id)?.rank; return !r || r === "none"; }).length;
  const pct = (n: number) => `${ar(Math.round((n / total) * 100))}٪`;

  async function setRank(p: Person, picked: Rank) {
    const cur = byPerson.get(p.id);
    const rank: Rank = cur?.rank === picked ? "none" : picked;
    const res = cur
      ? await supabase.from("professional_licenses").update({ rank }).eq("id", cur.id)
      : await supabase.from("professional_licenses").insert({ person_id: p.id, is_staff: p.staff, rank });
    if (res.error) { toast.error("تعذّر الحفظ"); return; }
    void load();
  }
  async function setNote(p: Person, notes: string) {
    const cur = byPerson.get(p.id);
    const res = cur
      ? await supabase.from("professional_licenses").update({ notes }).eq("id", cur.id)
      : await supabase.from("professional_licenses").insert({ person_id: p.id, is_staff: p.staff, rank: "none", notes });
    if (res.error) { toast.error("تعذّر الحفظ"); return; }
    void load();
  }
  async function saveEdit() {
    if (!edit) return;
    const cur = byPerson.get(edit.person.id);
    const payload = { rank: edit.rank, license_no: edit.license_no.trim(), notes: edit.notes.trim() };
    const res = cur
      ? await supabase.from("professional_licenses").update(payload).eq("id", cur.id)
      : await supabase.from("professional_licenses").insert({ ...payload, person_id: edit.person.id, is_staff: edit.person.staff });
    if (res.error) { toast.error("تعذّر الحفظ"); return; }
    toast.success("تم الحفظ"); setEdit(null); void load();
  }
  async function remove(p: Person) {
    const cur = byPerson.get(p.id); if (!cur) return;
    if (!confirm(`حذف رخصة ${p.name}؟`)) return;
    const { error } = await supabase.from("professional_licenses").delete().eq("id", cur.id);
    if (error) { toast.error("تعذّر الحذف"); return; }
    toast.success("تم الحذف"); void load();
  }
  function doPrint() {
    setPrinting(true);
    setTimeout(() => { printPage(); setTimeout(() => setPrinting(false), 1500); }, 150);
  }

  return (
    <div className="space-y-4">
      <style>{`@media print{
        @page{size:A4 portrait;margin:10mm}
        body *{visibility:hidden!important}
        .pl-print,.pl-print *{visibility:visible!important}
        .pl-print{display:block!important;position:absolute;inset:0;width:100%;color:var(--print-ink);font-size:10pt}
        .pl-print table{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:3mm}
        .pl-print th,.pl-print td{border:1px solid var(--print-rule);padding:3px 5px;text-align:center;word-break:break-word}
        .pl-print th{background:var(--royal-100)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .pl-print thead{display:table-header-group}.pl-print tr{break-inside:avoid}
      }`}</style>

      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="ds-glyph"><BadgeCheck className="h-6 w-6" /></div>
          <h2 className="ml-auto font-display text-xl font-extrabold">الرخص المهنية</h2>
          <Button onClick={doPrint}><Printer className="ml-1 h-4 w-4" />طباعة السجل</Button>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {counts.map(({ k, n }) => (
            <div key={k} className="rounded-xl border border-border bg-background p-4 text-center">
              <div className="text-sm text-muted-foreground">رتبة {RANKS[k]}</div>
              <div className="mt-1 font-display text-2xl font-extrabold text-primary">{ar(n)}</div>
              <div className="text-xs text-muted-foreground">{pct(n)}</div>
            </div>
          ))}
          <div className="rounded-xl border border-border bg-background p-4 text-center">
            <div className="text-sm text-muted-foreground">بدون رتبة</div>
            <div className="mt-1 font-display text-2xl font-extrabold text-destructive">{ar(none)}</div>
            <div className="text-xs text-muted-foreground">{pct(none)}</div>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="mb-4 flex flex-wrap gap-3">
          <div className="relative min-w-56 flex-1"><Search className="absolute right-3 top-3 h-4 w-4 text-muted-foreground" /><input className={inp + " pr-9"} placeholder="بحث بالاسم" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className={inp + " w-auto"} value={roleF} onChange={(e) => setRoleF(e.target.value)}>
            <option value="">الجميع</option>{["معلم", "وكيل", "موجه طلابي", "رائد نشاط"].map((r) => <option key={r}>{r}</option>)}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="border-b border-border text-muted-foreground">{["م", "الاسم", "العمل", "الرتبة (تأشير سريع)", "رقم الرخصة", "ملاحظات", ""].map((h) => <th key={h} className="p-2 text-right font-medium">{h}</th>)}</tr></thead>
            <tbody>{shown.map((p, i) => { const l = byPerson.get(p.id); return (
              <tr key={p.id} className="border-b border-border/60">
                <td className="p-2">{ar(i + 1)}</td>
                <td className="p-2 font-medium">{p.name}</td>
                <td className="p-2 text-muted-foreground">{p.role}</td>
                <td className="p-2"><div className="flex gap-1">{(Object.keys(RANKS) as (keyof typeof RANKS)[]).map((k) => (
                  <button key={k} onClick={() => setRank(p, k)} className={`rounded-md border px-2.5 py-1 text-xs transition ${l?.rank === k ? "border-primary bg-primary font-bold text-primary-foreground" : "border-border hover:border-primary"}`}>{RANKS[k]}</button>
                ))}</div></td>
                <td className="p-2">{l?.license_no || "—"}</td>
                <td className="p-2">
                  <select className={inp + " h-9 w-full min-w-32 py-0"} value={!l?.notes ? "" : NOTE_OPTS.includes(l.notes) ? l.notes : "manual"}
                    onChange={(e) => { const v = e.target.value; if (v === "manual") setEdit({ person: p, rank: l?.rank ?? "none", license_no: l?.license_no ?? "", notes: l?.notes && !NOTE_OPTS.includes(l.notes) ? l.notes : "" }); else void setNote(p, v); }}>
                    <option value="">—</option>
                    {NOTE_OPTS.map((o) => <option key={o} value={o}>{o}</option>)}
                    <option value="manual">{l?.notes && !NOTE_OPTS.includes(l.notes) ? `يدوي: ${l.notes}` : "يدوي..."}</option>
                  </select>
                </td>
                <td className="p-2"><div className="flex gap-1">
                  <Button size="icon" variant="ghost" aria-label="تعديل" onClick={() => setEdit({ person: p, rank: l?.rank ?? "none", license_no: l?.license_no ?? "", notes: l?.notes ?? "" })}><Pencil className="h-4 w-4" /></Button>
                  {l && <Button size="icon" variant="ghost" aria-label="حذف" onClick={() => remove(p)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                </div></td>
              </tr>); })}
              {!shown.length && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">لا توجد أسماء</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {edit && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4" onClick={() => setEdit(null)}>
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-card p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="font-bold">{edit.person.name}</h3><button onClick={() => setEdit(null)} aria-label="إغلاق"><X className="h-5 w-5" /></button></div>
            <div className="flex gap-2">{(Object.keys(RANKS) as (keyof typeof RANKS)[]).map((k) => <button key={k} onClick={() => setEdit({ ...edit, rank: edit.rank === k ? "none" : k })} className={`flex-1 rounded-lg border py-2 text-sm ${edit.rank === k ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{RANKS[k]}</button>)}</div>
            <input className={inp} placeholder="رقم الرخصة" value={edit.license_no} onChange={(e) => setEdit({ ...edit, license_no: e.target.value })} />
            <div className="flex flex-wrap gap-2">{NOTE_OPTS.map((o) => <button key={o} onClick={() => setEdit({ ...edit, notes: o })} className={`rounded-lg border px-3 py-1.5 text-sm ${edit.notes === o ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>{o}</button>)}</div>
            <textarea className={inp + " h-20 py-2"} placeholder="ملاحظات (يدوي)" value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
            <Button className="w-full" onClick={saveEdit}><Save className="ml-1 h-4 w-4" />حفظ</Button>
          </div>
        </div>
      )}

      {printing && (
        <div className="pl-print hidden" dir="rtl">
          <PrintHeader title="سجل الرخص المهنية" />
          <table><thead><tr>{counts.map(({ k }) => <th key={k}>رتبة {RANKS[k]}</th>)}<th>بدون رتبة</th></tr></thead>
            <tbody><tr>{counts.map(({ k, n }) => <td key={k}>{ar(n)} ({pct(n)})</td>)}<td>{ar(none)} ({pct(none)})</td></tr></tbody></table>
          <table><thead><tr><th style={{ width: "6%" }}>م</th><th style={{ width: "32%" }}>الاسم</th><th style={{ width: "14%" }}>العمل</th><th style={{ width: "12%" }}>الرتبة</th><th style={{ width: "16%" }}>رقم الرخصة</th><th>ملاحظات</th></tr></thead>
            <tbody>{shown.map((p, i) => { const l = byPerson.get(p.id); return <tr key={p.id}><td>{ar(i + 1)}</td><td style={{ textAlign: "right" }}>{p.name}</td><td>{p.role}</td><td>{l && l.rank !== "none" ? RANKS[l.rank] : "—"}</td><td>{l?.license_no}</td><td>{l?.notes}</td></tr>; })}</tbody></table>
          <table style={{ marginTop: "10mm" }}><tbody><tr><td style={{ border: "none" }}>مدير المدرسة: ........................</td><td style={{ border: "none" }}>التوقيع: ........................</td></tr></tbody></table>
        </div>
      )}
    </div>
  );
}
