import { useEffect, useMemo, useState } from "react";
import { Pencil, Printer, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PrintHeader } from "@/components/print-header";
import { hijri, dayName, todayIso } from "@/lib/accountability";
import { arDigits } from "@/lib/schedule-utils";
import { BLANK, EXAM_FORMS, EXAM_FORM_GROUPS, orderedExamRows, readExamRows, examRowsTotal, examRowsTally, examFieldText, examFormData, examFormDef, examFormIssue, examFormSummary, fillExamText, gridLabel, matrixKey, signerKey, type ExamBlock, type ExamRow, type ExamField, type ExamFormDef, type ExamFormValues } from "@/lib/exam-forms";

type Rec = { id: string; kind: string; data: Record<string, string>; created_at: string };
const card = "rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5";
const inp = "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const fmt = { date: (iso: string) => hijri(iso), day: (iso: string) => dayName(iso) };
const filled = (def: ExamFormDef, v: ExamFormValues, text: string) => fillExamText(def, v, text, fmt).split(BLANK).join("").trim();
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

type RowsBlock = Extract<ExamBlock, { t: "rows" }>;
function RowsEditor({ block, values, set, def }: { def: ExamFormDef; block: RowsBlock; values: ExamFormValues; set: (k: string, v: string) => void }) {
  const rows = readExamRows(values, block.key);
  const update = (index: number, key: string, value: string) => set(block.key, JSON.stringify(rows.map((r, i) => i === index ? { ...r, [key]: value } : r)));
  return <section className="mt-4 space-y-3 border-t border-border pt-3" aria-label={block.title || "صفوف الكشف"}>
    <h3 className="font-bold">{block.title ? filled(def, values, block.title) : "بيانات الكشف"} ({arDigits(String(rows.length))})</h3>
    <p className="text-xs text-muted-foreground">أضف الصفوف وعبئ بياناتها. تُترك التوقيعات للتوقيع عند الطباعة.</p>
    {rows.map((r, i) => <fieldset key={i} className="rounded-xl border border-border p-3">
      <legend className="px-2 text-sm font-bold">الصف {arDigits(String(i + 1))}</legend>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{block.cols.filter((c) => !["sign", "day"].includes(c.type ?? "text")).map((c) => <FieldInput key={c.key} field={{ key: c.key, label: `${c.group ? fillExamText(def, values, c.group, fmt) + " — " : ""}${c.type === "namesign" ? c.label + " — الاسم" : c.label} (${i + 1})`, ...(c.type === "num" ? {} : { type: c.type === "daydate" ? "date" : c.type === "namesign" ? "person" : c.type === "choice" || c.type === "person" || c.type === "date" ? c.type : "text" }), ...(c.options ? { options: c.options } : {}) }} value={r[c.key] ?? ""} onChange={(v) => update(i, c.key, v)} />)}</div>
      <Button variant="outline" size="sm" className="mt-3" onClick={() => set(block.key, JSON.stringify(rows.filter((_, n) => n !== i)))}>حذف الصف {arDigits(String(i + 1))}</Button>
    </fieldset>)}
    <Button variant="outline" onClick={() => set(block.key, JSON.stringify([...rows, {}]))}>إضافة صف{block.title && !block.title.includes("{") ? ` — ${block.title}` : ""}</Button>
  </section>;
}

type MatrixBlock = Extract<ExamBlock, { t: "matrix" }>;
function MatrixEditor({ block, values, set, def }: { def: ExamFormDef; block: MatrixBlock; values: ExamFormValues; set: (k: string, v: string) => void }) {
  const cols = block.cols.filter((c) => c.type !== "blank");
  if (!cols.length) return null;
  const pair = block.pair ?? [""];
  return <section className="mt-4 space-y-2 border-t border-border pt-3" aria-label={block.title || block.head[0]}>
    <h3 className="font-bold">{block.title || block.head[0]}</h3>
    {block.rows.flatMap((label, r) => pair.map((p, pi) => {
      const idx = r * pair.length + pi;
      const name = filled(def, values, label).replace(/\s+/g, " ") || `${block.head[0]} ${r + 1}`;
      return <div key={idx} role="group" aria-label={`البند ${idx + 1}`} className="min-w-0 rounded-xl border border-border p-3">
        <p className="mb-2 break-words text-sm font-medium">{arDigits(String(idx + 1))}. {p ? `${name} — ${p}` : name}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{cols.map((c) => {
          const k = matrixKey(block.key, idx, c.key);
          const label = `${c.group ? filled(def, values, c.group) + " — " : ""}${c.label} (${idx + 1})`;
          if (c.type === "tick") return <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!values[k]} onChange={(e) => set(k, e.target.checked ? "✓" : "")} />{label}</label>;
          return <FieldInput key={k} field={{ key: k, label, type: c.type === "status" ? "choice" : c.type === "time" ? "time" : "text", ...(c.options ? { options: c.options } : {}) }} value={values[k] ?? ""} onChange={(v) => set(k, v)} />;
        })}</div>
      </div>;
    }))}
  </section>;
}

export function ExamFilledForms({ rows, people, reload, onPrint }: { rows: Rec[]; people: { name: string; role: string }[]; reload: () => Promise<void>; onPrint: (rows: Rec[]) => void }) {
  const [formId, setFormId] = useState(EXAM_FORMS[0]!.id);
  const [values, setValues] = useState<ExamFormValues>({ date: todayIso(), yr: "1448هـ", round: "الأول والثاني" });
  const [editId, setEditId] = useState<string | null>(null);
  const [principal, setPrincipal] = useState("");
  const [busy, setBusy] = useState(false);
  const def = examFormDef(formId)!;
  useEffect(() => { void supabase.from("school_profile").select("principal_name").eq("id", 1).maybeSingle().then(({ data }) => setPrincipal(data?.principal_name ?? "")); }, []);
  const set = (key: string, v: string) => setValues((prev) => ({ ...prev, [key]: v }));
  const saved = useMemo(() => rows.filter((r) => examFormDef(r.data["form"])), [rows]);
  const shown = saved.filter((r) => r.data["form"] === formId);
  const reset = () => { setEditId(null); setValues({ date: todayIso(), yr: "1448هـ", round: "الأول والثاني" }); };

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
          <select aria-label="النموذج" className={inp} value={formId} disabled={!!editId} onChange={(e) => { setFormId(e.target.value); reset(); }}>{EXAM_FORM_GROUPS.map((g) => <optgroup key={g.label} label={g.label}>{g.forms.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}</optgroup>)}</select>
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
        ) : b.t === "rows" ? <RowsEditor key={bi} def={def} block={b} values={values} set={set} /> : b.t === "matrix" ? <MatrixEditor key={bi} def={def} block={b} values={values} set={set} /> : b.t === "principal" ? (
          <label key={bi} className="mt-4 block border-t border-border pt-3 text-sm"><span className="mb-1 block font-medium">مدير المدرسة</span><input className={inp} value={values["principal"] ?? principal} onChange={(e) => set("principal", e.target.value)} /></label>
        ) : null)}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => void save(false)} disabled={busy}><Save className="h-4 w-4" /> {editId ? "حفظ التعديلات" : "حفظ النموذج"}</Button>
          <Button variant="outline" onClick={() => void save(true)} disabled={busy}><Printer className="h-4 w-4" /> حفظ وطباعة</Button>
          <Button variant="outline" onClick={() => onPrint([{ id: "blank", kind: EXAM_DOC_KIND, created_at: "", data: { form: def.id, principal, yr: "1448هـ", round: "الأول والثاني" } }])}><Printer className="h-4 w-4" /> طباعة فارغ</Button>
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

function Sheet({ def, v, pageRows }: { def: ExamFormDef; v: ExamFormValues; pageRows?: Record<string, ExamRow[]> }) {
  const cell = (token: string) => { const text = token.startsWith("sign:") ? "" : examFieldText(def, v, token, fmt); return text === BLANK ? "" : text; };
  const name = (k: string) => v[k] || "";
  return (
    <div className={`ex-decision ex-doc${def.landscape ? " ex-doc-landscape" : ""}`} data-school-stamp-target>
      <PrintHeader title={def.title} sub={def.fields.some((f) => f.key === "yr") ? `العام الدراسي ${v["yr"] || "1448هـ"}` : undefined} />
      {def.blocks.map((b, bi) => {
        if (b.t === "text") return <div key={bi} className="ex-doc-block">{b.lines.map((l, i) => {
          const text = fillExamText(def, v, l.replace(/^(#{1,2}|-{1,2}) /, ""), fmt);
          if (l.startsWith("# ")) return <p key={i} className="ex-doc-title ex-doc-head">{text}</p>;
          if (l.startsWith("## ")) return <p key={i} className="ex-doc-title">{text}</p>;
          if (l.startsWith("-- ")) return <p key={i} style={{ paddingInlineStart: "10mm" }}>◦ {text}</p>;
          if (l.startsWith("- ")) return <p key={i} style={{ paddingInlineStart: "4mm" }}>• {text}</p>;
          return <p key={i}>{text}</p>;
        })}</div>;
        if (b.t === "matrix") {
          const leaves = b.cols.flatMap((c) => c.type === "status" ? (c.options ?? []).map((o) => ({ col: c, label: o, group: c.label, option: o as string | null })) : [{ col: c, label: c.label, group: c.group ?? "", option: null as string | null }]);
          const grouped = leaves.some((l) => l.group);
          const pair = b.pair ?? [""];
          const narrow = (l: (typeof leaves)[number]) => l.option || l.col.type === "tick" ? { width: "12mm" } : undefined;
          return <div key={bi} className="ex-doc-block">{b.title && <p className="ex-doc-title">{b.title}</p>}<table className="ex-doc-matrix"><thead>
            <tr>{b.head.map((h) => <th key={h} rowSpan={grouped ? 2 : 1}>{h}</th>)}{leaves.map((l, i) => !l.group ? <th key={i} rowSpan={grouped ? 2 : 1} style={narrow(l)}>{l.label}</th> : leaves[i - 1]?.group === l.group ? null : <th key={i} colSpan={leaves.filter((x, n) => n >= i && x.group === l.group && leaves.slice(i, n).every((y) => y.group === l.group)).length}>{filled(def, v, l.group)}</th>)}</tr>
            {grouped && <tr>{leaves.map((l, i) => l.group ? <th key={i} style={narrow(l)}>{l.label}</th> : null)}</tr>}</thead>
            <tbody>{b.rows.flatMap((label, r) => pair.map((p, pi) => {
              const idx = r * pair.length + pi;
              return <tr key={idx}>{pi === 0 && <td rowSpan={pair.length} style={b.pair ? { whiteSpace: "pre-line", fontWeight: 700 } : b.rows.some((x) => x.length > 20) ? { textAlign: "right" } : undefined}>{filled(def, v, label)}</td>}{b.pair && <td>{p}</td>}{leaves.map((l, i) => {
                const val = l.col.type === "blank" ? "" : v[matrixKey(b.key, idx, l.col.key)] ?? "";
                return <td key={i} style={{ height: "6mm" }}>{l.option ? (val === l.option ? "✓" : "") : l.col.type === "tick" ? (val ? "✓" : "") : l.col.type === "time" ? arDigits(val) : val}</td>;
              })}</tr>;
            }))}</tbody></table></div>;
        }
        if (b.t === "grid") {
          const cols = b.cols ?? 2;
          const lines: string[][] = [];
          for (let i = 0; i < b.keys.length; i += cols) lines.push(b.keys.slice(i, i + cols));
          return <div key={bi} className="ex-doc-block">{b.title && <p className="ex-doc-title">{b.title}</p>}<table><tbody>{lines.map((line, i) => <tr key={i}>{line.map((token) => [<th key={`${token}-l`} style={{ width: `${cols > 3 ? 0 : 28}mm` }}>{gridLabel(def, token)}</th>, <td key={`${token}-v`}>{cell(token)}</td>])}</tr>)}</tbody></table></div>;
        }
        if (b.t === "rows") {
          const saved = pageRows?.[b.key] ?? readExamRows(v, b.key);
          const rows = saved.length || pageRows ? saved : Array.from({ length: b.min }, () => ({} as ExamRow));
          const groups: { label: string; count: number }[] = [];
          b.cols.forEach((c) => { const label = c.group ?? ""; const prev = groups[groups.length - 1]; if (prev?.label === label) prev.count++; else groups.push({ label, count: 1 }); });
          const grouped = b.cols.some((c) => c.group);
          return <div key={bi} className="ex-doc-block">{b.title && <p className="ex-doc-title">{fillExamText(def, v, b.title, fmt)}</p>}<table className="ex-doc-rows"><thead>
            {grouped && <tr>{b.index && <th rowSpan={2}>م</th>}{groups.map((g, i) => <th key={i} colSpan={g.count}>{fillExamText(def, v, g.label, fmt)}</th>)}</tr>}
            <tr>{b.index && !grouped && <th>م</th>}{b.cols.map((c) => <th key={c.key}>{fillExamText(def, v, c.label, fmt)}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}>{b.index && <td>{arDigits(String(i + 1))}</td>}{b.cols.map((c) => <td key={c.key} style={{ height: c.type === "namesign" ? "11mm" : "6mm" }}>{c.type === "sign" ? "" : c.type === "namesign" ? <>الاسم: {r[c.key] ?? ""}<br />التوقيع:</> : c.type === "day" ? (r[c.of ?? ""] ? dayName(r[c.of ?? ""]!) : "") : c.type === "date" || c.type === "daydate" ? (r[c.key] ? `${c.type === "daydate" ? dayName(r[c.key]!) + " " : ""}${hijri(r[c.key]!)}` : "") : r[c.key] ?? ""}</td>)}</tr>)}
            {b.sum && saved.some((r) => Object.values(r).some(Boolean)) && <tr>{b.index && <th>المجموع</th>}{b.cols.map((c, i) => <th key={c.key}>{b.sum?.includes(c.key) ? arDigits(String(examRowsTotal(saved, c.key))) : i === 0 && !b.index ? "المجموع" : ""}</th>)}</tr>}
            </tbody></table></div>;
        }
        if (b.t === "tally") {
          const tallies = examRowsTally(readExamRows(v, b.rows), b.by);
          return <div key={bi} className="ex-doc-block"><b>{b.title}</b><table><tbody><tr><th>{b.label}</th>{tallies.map((x) => <td key={x.label}>{x.label}</td>)}</tr><tr><th>{b.count}</th>{tallies.map((x) => <td key={x.label}>{arDigits(String(x.count))}</td>)}</tr></tbody></table></div>;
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
        return <table key={bi} className="ex-doc-block"><tbody><tr><th style={{ width: "34mm" }}>{b.approve ? "اعتماد مدير المدرسة" : "مدير المدرسة"}</th><td>{v["principal"] || ""}</td><th style={{ width: "20mm" }}>التوقيع</th><td style={{ width: "32mm", height: "8mm" }} />{(b.approve || b.dated) && <><th style={{ width: "18mm" }}>التاريخ</th><td style={{ width: "30mm" }}>{v["date"] ? hijri(v["date"]) : ""}</td></>}</tr></tbody></table>;
      })}
      {def.notesTitle && <b>{def.notesTitle}</b>}<ul className="ex-doc-notes">{def.notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </div>
  );
}

export function ExamDocPrintView({ rows }: { rows: Rec[] }) {
  return <div className="ex-print hidden" dir="rtl">{rows.flatMap((r) => {
    const def = examFormDef(r.data["form"]);
    if (!def) return [];
    const blocks = def.blocks.filter((b): b is RowsBlock => b.t === "rows");
    const limit = def.id === "papers_flow" ? 5 : def.id === "grade_edit_open" ? 6 : def.id === "call_sheet" ? 8 : def.landscape ? 8 : 18;
    if (def.flow) return [<Sheet key={r.id} def={def} v={r.data} />];
    const pages = Math.max(1, ...blocks.map((b) => Math.ceil((readExamRows(r.data, b.key).length || b.min) / limit)));
    return Array.from({ length: pages }, (_, i) => <Sheet key={`${r.id}-${i}`} def={def} v={r.data} pageRows={Object.fromEntries(blocks.map((b) => { const data = orderedExamRows(readExamRows(r.data, b.key)); const all = data.length ? data : Array.from({ length: b.min }, () => ({})); return [b.key, all.slice(i * limit, (i + 1) * limit)]; }))} />);
  })}</div>;
}
