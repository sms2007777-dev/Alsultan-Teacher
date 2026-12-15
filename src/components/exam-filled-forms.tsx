import { useEffect, useMemo, useState } from "react";
import { Pencil, Printer, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { hijri, dayName, todayIso } from "@/lib/accountability";
import { arDigits } from "@/lib/schedule-utils";
import { BLANK, EXAM_FORMS, examFieldText, examFormData, examFormDef, examFormIssue, examFormSummary, fillExamText, gridLabel, signerKey, type ExamField, type ExamFormDef, type ExamFormValues } from "@/lib/exam-forms";

type Rec = { id: string; kind: string; data: Record<string, string>; created_at: string };
const card = "rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5";
const inp = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const fmt = { date: (iso: string) => hijri(iso), day: (iso: string) => dayName(iso) };
export const EXAM_DOC_KIND = "exam_doc";

function FieldInput({ field, value, onChange }: { field: ExamField; value: string; onChange: (v: string) => void }) {
  const label = `${field.label}${field.req ? " *" : ""}`;
  if (field.type === "area") return <label className="text-sm sm:col-span-2 lg:col-span-3"><span className="mb-1 block font-medium">{label}</span><textarea rows={3} className={inp} value={value} onChange={(e) => onChange(e.target.value)} /></label>;
  if (field.type === "choice") return <label className="text-sm"><span className="mb-1 block font-medium">{label}</span><select aria-label={field.label} className={inp} value={value} onChange={(e) => onChange(e.target.value)}><option value="">—</option>{(field.options ?? []).map((o) => <option key={o}>{o}</option>)}</select></label>;
  if (field.type === "multi") {
    const picked = value ? value.split("|") : [];
    return <fieldset className="text-sm sm:col-span-2 lg:col-span-3"><legend className="mb-1 font-medium">{label}</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{(field.options ?? []).map((o) => <label key={o} className="flex items-center gap-2"><input type="checkbox" checked={picked.includes(o)} onChange={(e) => onChange((e.target.checked ? [...picked, o] : picked.filter((x) => x !== o)).join("|"))} />{o}</label>)}</div></fieldset>;
  }
  return <label className="text-sm"><span className="mb-1 block font-medium">{label}</span><input className={inp} type={field.type === "date" ? "date" : field.type === "time" ? "time" : "text"} list={field.type === "person" ? "exam-doc-people" : undefined} value={value} onChange={(e) => onChange(e.target.value)} /></label>;
}

export function ExamFilledForms({ rows, people, reload, onPrint }: { rows: Rec[]; people: { name: string; role: string }[]; reload: () => Promise<void>; onPrint: (rows: Rec[]) => void }) {
  const [formId, setFormId] = useState(EXAM_FORMS[0]!.id);
  const [values, setValues] = useState<ExamFormValues>({ date: todayIso() });
  const [editId, setEditId] = useState<string | null>(null);
  const [principal, setPrincipal] = useState("");
  const [busy, setBusy] = useState(false);
  const def = examFormDef(formId)!;
  useEffect(() => { void supabase.from("school_profile").select("principal_name").eq("id", 1).maybeSingle().then(({ data }) => setPrincipal(data?.principal_name ?? "")); }, []);
  const set = (key: string, v: string) => setValues((prev) => ({ ...prev, [key]: v }));
  const saved = useMemo(() => rows.filter((r) => examFormDef(r.data["form"])), [rows]);
  const shown = saved.filter((r) => r.data["form"] === formId);
  const reset = () => { setEditId(null); setValues({ date: todayIso() }); };

  async function save(printAfter: boolean) {
    const issue = examFormIssue(def, values);
    if (issue) { toast.error(issue); return; }
    setBusy(true);
    try {
      const data = examFormData(def, values, principal);
      const { data: u } = await supabase.auth.getUser();
      const res = editId
        ? await supabase.from("exam_records").update({ data }).eq("id", editId).eq("kind", EXAM_DOC_KIND).select("id,kind,data,created_at").single()
        : await supabase.from("exam_records").insert({ kind: EXAM_DOC_KIND, data, created_by: u.user?.id ?? null }).select("id,kind,data,created_at").single();
      if (res.error || !res.data) { toast.error("تعذّر حفظ النموذج؛ أعد المحاولة"); return; }
      toast.success("تم حفظ النموذج");
      reset();
      await reload();
      if (printAfter) onPrint([res.data as unknown as Rec]);
    } finally { setBusy(false); }
  }
  async function remove(r: Rec) {
    if (!confirm("حذف هذا النموذج المحفوظ نهائيًا؟")) return;
    const { error } = await supabase.from("exam_records").delete().eq("id", r.id).eq("kind", EXAM_DOC_KIND);
    if (error) { toast.error("تعذّر الحذف؛ أعد المحاولة"); return; }
    toast.success("تم الحذف");
    if (editId === r.id) reset();
    await reload();
  }
  const pickPerson = (nameKey: string, jobKey: string | null, name: string) => setValues((prev) => {
    const next = { ...prev, [nameKey]: name };
    const person = jobKey ? people.find((p) => p.name === name) : undefined;
    if (jobKey && person && !prev[jobKey]) next[jobKey] = person.role;
    return next;
  });

  return (
    <div className="space-y-4">
      <datalist id="exam-doc-people">{people.map((p) => <option key={p.name} value={p.name} />)}</datalist>
      <div className={card}>
        <h2 className="mb-3 font-bold">{editId ? "تعديل نموذج محفوظ" : "تعبئة محضر أو نموذج"}</h2>
        <label className="mb-4 block text-sm"><span className="mb-1 block font-medium">النموذج</span>
          <select aria-label="النموذج" className={inp} value={formId} disabled={!!editId} onChange={(e) => { setFormId(e.target.value); reset(); }}>{EXAM_FORMS.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}</select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {def.fields.map((f) => <FieldInput key={f.key} field={f} value={values[f.key] ?? ""} onChange={(v) => set(f.key, v)} />)}
        </div>
        {def.blocks.map((b, bi) => b.t === "signers" ? (
          <div key={bi} className="mt-4 border-t border-border pt-3">
            <h3 className="mb-2 text-sm font-bold">{b.title || (b.firstLabel ? "الملاحظون" : "الموقّعون")}</h3>
            <div className="space-y-2">{b.rows.map((row, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-3">
                <input aria-label={`${b.firstLabel ?? "الاسم"} ${i + 1}`} placeholder={b.firstLabel ?? "الاسم"} list="exam-doc-people" className={inp} value={values[signerKey(b.key, i, "name")] ?? ""} onChange={(e) => pickPerson(signerKey(b.key, i, "name"), b.job ? signerKey(b.key, i, "job") : null, e.target.value)} />
                {b.job && <input aria-label={`العمل ${i + 1}`} placeholder="عمله" className={inp} value={values[signerKey(b.key, i, "job")] ?? ""} onChange={(e) => set(signerKey(b.key, i, "job"), e.target.value)} />}
                {b.extra ? <input aria-label={`${b.extra} ${i + 1}`} placeholder={b.extra} className={inp} value={values[signerKey(b.key, i, "extra")] ?? ""} onChange={(e) => set(signerKey(b.key, i, "extra"), e.target.value)} />
                  : <input aria-label={`الصفة ${i + 1}`} placeholder="الصفة" className={inp} value={values[signerKey(b.key, i, "role")] ?? row.role ?? ""} onChange={(e) => set(signerKey(b.key, i, "role"), e.target.value)} />}
              </div>))}</div>
          </div>
        ) : b.t === "boxes" ? (
          <div key={bi} className="mt-4 grid gap-3 border-t border-border pt-3 sm:grid-cols-2">{b.items.map((label, i) => (
            <label key={i} className="text-sm"><span className="mb-1 block font-medium">{label}</span><input list="exam-doc-people" className={inp} value={values[signerKey(b.key, i, "name")] ?? ""} onChange={(e) => set(signerKey(b.key, i, "name"), e.target.value)} /></label>))}</div>
        ) : b.t === "principal" ? (
          <label key={bi} className="mt-4 block border-t border-border pt-3 text-sm"><span className="mb-1 block font-medium">مدير المدرسة</span><input className={inp} value={values["principal"] ?? principal} onChange={(e) => set("principal", e.target.value)} /></label>
        ) : null)}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => void save(false)} disabled={busy}><Save className="h-4 w-4" /> {editId ? "حفظ التعديلات" : "حفظ النموذج"}</Button>
          <Button variant="outline" onClick={() => void save(true)} disabled={busy}><Printer className="h-4 w-4" /> حفظ وطباعة</Button>
          <Button variant="outline" onClick={() => onPrint([{ id: "blank", kind: EXAM_DOC_KIND, created_at: "", data: { form: def.id, principal } }])}><Printer className="h-4 w-4" /> طباعة فارغ</Button>
          {editId && <Button variant="outline" onClick={reset}>إلغاء التعديل</Button>}
        </div>
      </div>
      <div className={card}>
        <h3 className="mb-3 font-bold">المحفوظ من «{def.title}» ({arDigits(String(shown.length))})</h3>
        <div className="space-y-2">
          {shown.map((r) => (
            <div key={r.id} data-testid={`exam-doc-${r.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border border-border bg-background p-3">
              <div className="min-w-0"><div className="truncate font-medium">{examFormSummary(def, r.data) || def.title}</div><div className="text-xs text-muted-foreground">{r.data["date"] ? `${dayName(r.data["date"])} ${hijri(r.data["date"])}` : ""}</div></div>
              <div className="flex shrink-0 gap-1">
                <button className="p-1.5 text-primary" aria-label="طباعة النموذج" onClick={() => onPrint([r])}><Printer className="h-4 w-4" /></button>
                <button className="p-1.5 text-primary" aria-label="تعديل النموذج" onClick={() => { setEditId(r.id); setValues({ ...r.data }); }}><Pencil className="h-4 w-4" /></button>
                <button className="p-1.5 text-destructive" aria-label="حذف النموذج" onClick={() => void remove(r)}><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>))}
          {!shown.length && <p className="p-4 text-center text-sm text-muted-foreground">لا توجد نماذج محفوظة من هذا النوع</p>}
        </div>
      </div>
    </div>
  );
}

function Sheet({ def, v }: { def: ExamFormDef; v: ExamFormValues }) {
  const cell = (token: string) => { const text = token.startsWith("sign:") ? "" : examFieldText(def, v, token, fmt); return text === BLANK ? "" : text; };
  const name = (k: string) => v[k] || "";
  return (
    <div className="ex-decision ex-doc" data-school-stamp-target>
      <PrintHeader title={def.title} />
      {def.blocks.map((b, bi) => {
        if (b.t === "text") return <div key={bi} className="ex-doc-block">{b.lines.map((l, i) => <p key={i}>{fillExamText(def, v, l, fmt)}</p>)}</div>;
        if (b.t === "grid") {
          const cols = b.cols ?? 2;
          const lines: string[][] = [];
          for (let i = 0; i < b.keys.length; i += cols) lines.push(b.keys.slice(i, i + cols));
          return <div key={bi} className="ex-doc-block">{b.title && <p className="ex-doc-title">{b.title}</p>}<table><tbody>{lines.map((line, i) => <tr key={i}>{line.map((token) => [<th key={`${token}-l`} style={{ width: `${cols > 3 ? 0 : 28}mm` }}>{gridLabel(def, token)}</th>, <td key={`${token}-v`}>{cell(token)}</td>])}</tr>)}</tbody></table></div>;
        }
        if (b.t === "area") {
          const text = (v[b.key] ?? "").trim();
          return <div key={bi} className="ex-doc-block">{b.title && <p className="ex-doc-title">{b.title}</p>}{b.fixed?.map((l) => <p key={l}>{l}</p>)}<div className="ex-doc-area">{text}</div></div>;
        }
        if (b.t === "choice") return <div key={bi} className="ex-doc-block">{b.title && <p className="ex-doc-title">{b.title}</p>}<p>{examFieldText(def, v, b.key, fmt)}</p></div>;
        if (b.t === "signers") return <div key={bi} className="ex-doc-block">{b.title && <p className="ex-doc-title">{b.title}</p>}<table><thead><tr><th style={{ width: "8mm" }}>م</th><th>{b.firstLabel ?? "الاسم"}</th>{b.job && <th>عمله</th>}<th>{b.extra ?? "الصفة"}</th><th style={{ width: "32mm" }}>التوقيع</th></tr></thead>
          <tbody>{b.rows.map((row, i) => <tr key={i}><td>{arDigits(String(i + 1))}</td><td>{name(signerKey(b.key, i, "name"))}</td>{b.job && <td>{name(signerKey(b.key, i, "job"))}</td>}<td>{b.extra ? name(signerKey(b.key, i, "extra")) : (v[signerKey(b.key, i, "role")] ?? row.role ?? "")}</td><td style={{ height: "7mm" }} /></tr>)}</tbody></table></div>;
        if (b.t === "boxes") return <table key={bi} className="ex-doc-block"><tbody><tr>{b.items.map((label, i) => <td key={i} style={{ textAlign: "right", lineHeight: 1.7 }}><b>{label}</b><br />الاسم: {name(signerKey(b.key, i, "name")) || BLANK}<br />التوقيع: {BLANK}</td>)}</tr></tbody></table>;
        if (b.t === "signline") return <table key={bi} className="ex-doc-block"><tbody><tr>{b.items.map((label) => [<th key={`${label}-l`}>{label}</th>, <td key={`${label}-v`} style={{ width: "25%", height: "8mm" }} />])}</tr></tbody></table>;
        return <table key={bi} className="ex-doc-block"><tbody><tr><th style={{ width: "34mm" }}>{b.approve ? "اعتماد مدير المدرسة" : "مدير المدرسة"}</th><td>{v["principal"] || ""}</td><th style={{ width: "20mm" }}>التوقيع</th><td style={{ width: "32mm", height: "8mm" }} />{b.approve && <><th style={{ width: "18mm" }}>التاريخ</th><td style={{ width: "30mm" }}>{v["date"] ? hijri(v["date"]) : ""}</td></>}</tr></tbody></table>;
      })}
      <ul className="ex-doc-notes">{def.notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </div>
  );
}

export function ExamDocPrintView({ rows }: { rows: Rec[] }) {
  return <div className="ex-print hidden" dir="rtl">{rows.map((r) => { const def = examFormDef(r.data["form"]); return def ? <Sheet key={r.id} def={def} v={r.data} /> : null; })}</div>;
}
