import { Button } from "@/components/ui/button";
import { DirectoryCard, DirectoryField, DirectoryIdentity } from "@/components/directory-person";
import { useAssignmentTasks } from "@/lib/assignment-tasks";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { ArrowRight, Download, FileSpreadsheet, KeyRound, Pencil, Plus, Trash2, X, Copy } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { IconTeachers } from "@/components/sultan-icons";
import { addAsOtherRole } from "@/lib/dual-role.functions";
import { deleteTeachers, provisionTeacherAccount } from "@/lib/teachers.functions";
import { normSection, sectionIndex } from "@/lib/schedule-utils";

export const Route = createFileRoute("/_authenticated/users_/teachers")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "المعلمون | منصة السلطان المدرسية" },
      { name: "description", content: "إدارة حسابات المعلمين وبياناتهم وفصولهم المسندة." },
      { property: "og:title", content: "المعلمون | منصة السلطان المدرسية" },
      { property: "og:description", content: "إدارة حسابات المعلمين وبياناتهم وفصولهم المسندة." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TeachersPage,
});

const SUBJECTS = ["القرآن الكريم", "الدراسات الإسلامية", "اللغة العربية", "الرياضيات", "العلوم", "الفيزياء", "الكيمياء", "الأحياء", "اللغة الإنجليزية", "الدراسات الاجتماعية", "الحاسب وتقنية المعلومات", "المهارات الرقمية", "التربية الفنية", "التربية البدنية", "التفكير الناقد", "المهارات الحياتية"];
const GRADES = [
  ...["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس"].map((g) => `${g} ابتدائي`),
  ...["الأول", "الثاني", "الثالث"].map((g) => `${g} متوسط`),
  ...["الأول", "الثاني", "الثالث"].map((g) => `${g} ثانوي`),
];
const SECTIONS = Array.from({ length: 10 }, (_, i) => String(i + 1));

type Assignment = { subject: string; grade: string; section: string };
const DUAL_POSITIONS = ["مدير المدرسة", "إداري", "وكيل", "موجه طلابي", "رائد النشاط", "معلم الموهوبين", "أمين مصادر التعلم", "محضر المختبر", "حارس المدرسة"];
type Teacher = { id: string; full_name: string; national_id: string; specialization: string; phone: string; email: string | null; user_id: string | null; teacher_assignments: (Assignment & { id: string })[] };
type Form = { id?: string; full_name: string; national_id: string; specialization: string; phone: string; email: string; assignments: Assignment[] };

const emptyForm: Form = { full_name: "", national_id: "", specialization: "", phone: "", email: "", assignments: [] };
const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const arabicNameSort = new Intl.Collator("ar-SA", { sensitivity: "base", ignorePunctuation: true });
const inputCls = "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

function groupAssignments<T extends Assignment>(assignments: T[]) {
  const groups = new Map<string, { grade: string; section: string; assignments: T[] }>();
  for (const assignment of assignments) {
    const section = normSection(assignment.section);
    const key = `${assignment.grade}\u0000${section}`;
    const group = groups.get(key);
    if (group) group.assignments.push(assignment);
    else groups.set(key, { grade: assignment.grade, section, assignments: [assignment] });
  }
  return [...groups.values()].sort((a, b) => {
    const gradeOrder = GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade);
    return gradeOrder || sectionIndex(a.section) - sectionIndex(b.section);
  });
}

function TeachersPage() {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const tasksOf = useAssignmentTasks();
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<Form | null>(null);
  const [draft, setDraft] = useState<Assignment>({ subject: SUBJECTS[0] ?? "", grade: GRADES[0] ?? "", section: "1" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [cred, setCred] = useState<{ teacher: Teacher; password: string; email?: string; saved: boolean } | null>(null);
  const addOther = useServerFn(addAsOtherRole);
  const [staffIds, setStaffIds] = useState<Set<string>>(new Set());
  const [dual, setDual] = useState<{ t: Teacher; position: string } | null>(null);
  const [q, setQ] = useState("");
  const [statusF, setStatusF] = useState("all");
  const [specF, setSpecF] = useState("all");
  const fileRef = useRef<HTMLInputElement>(null);
  const provision = useServerFn(provisionTeacherAccount);
  const remove = useServerFn(deleteTeachers);

  async function load() {
    const { data } = await supabase.from("teachers").select("id, full_name, national_id, specialization, phone, email, user_id, teacher_assignments(id, subject, grade, section)").order("full_name");
    setTeachers(((data as Teacher[]) ?? []).sort((a, b) => arabicNameSort.compare(a.full_name, b.full_name)));
    setLoading(false);
  }
  async function loadStaffIds() {
    const { data } = await supabase.from("staff").select("national_id");
    setStaffIds(new Set((data ?? []).map((r) => r.national_id)));
  }
  useEffect(() => { load(); loadStaffIds(); }, []);

  async function makeStaff() {
    if (!dual) return;
    setBusy(true); setMsg("");
    try {
      await addOther({ data: { source: "teacher", id: dual.t.id, position: dual.position } });
      setMsg(`أُضيف ${dual.t.full_name} إلى الهيئة الإدارية بنفس حساب الدخول، وسيظهر له ذلك عند دخوله.`);
      setDual(null); loadStaffIds();
    } catch (err) { setMsg((err as Error).message); }
    setBusy(false);
  }

  function toggle(id: string) {
    setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }
  const specs = [...new Set(teachers.map((t) => t.specialization).filter(Boolean))];
  const status = (t: Teacher) => (t.user_id ? "active" : t.email ? "ready" : "noemail");
  const shown = teachers.filter((t) => {
    const k = q.trim();
    if (k && ![t.full_name, t.national_id, t.phone, t.email ?? ""].some((v) => v.includes(k))) return false;
    if (statusF !== "all" && status(t) !== statusF) return false;
    if (specF !== "all" && t.specialization !== specF) return false;
    return true;
  });
  const allChecked = shown.length > 0 && shown.every((t) => selected.has(t.id));

  function openEdit() {
    const t = teachers.find((x) => selected.has(x.id));
    if (!t) return;
    setForm({ id: t.id, full_name: t.full_name, national_id: t.national_id, specialization: t.specialization, phone: t.phone, email: t.email ?? "", assignments: t.teacher_assignments.map(({ subject, grade, section }) => ({ subject, grade, section })) });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const f = { ...form, full_name: form.full_name.trim(), national_id: form.national_id.trim(), specialization: form.specialization.trim(), phone: form.phone.trim(), email: form.email.trim().toLowerCase() };
    if (f.full_name.length < 3) return setMsg("أدخل اسم المعلم.");
    if (!/^\d{10}$/.test(f.national_id)) return setMsg("رقم الهوية يجب أن يكون ١٠ أرقام.");
    if (f.phone && !/^05\d{8}$/.test(f.phone)) return setMsg("رقم الجوال بصيغة 05xxxxxxxx.");
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return setMsg("البريد الإلكتروني غير صحيح.");
    setBusy(true); setMsg("");
    const row = { full_name: f.full_name, national_id: f.national_id, specialization: f.specialization, phone: f.phone, email: f.email || null };
    const res = f.id ? await supabase.from("teachers").update(row).eq("id", f.id).select("id").single() : await supabase.from("teachers").insert(row).select("id").single();
    if (res.error) { setBusy(false); return setMsg(res.error.code === "23505" ? "رقم الهوية مسجل لمعلم آخر." : "تعذر الحفظ."); }
    const id = res.data.id;
    await supabase.from("teacher_assignments").delete().eq("teacher_id", id);
    if (f.assignments.length) await supabase.from("teacher_assignments").insert(f.assignments.map((a) => ({ ...a, teacher_id: id })));
    const prev = teachers.find((t) => t.id === id);
    if (prev?.user_id && f.email && prev.email !== f.email) {
      try { await provision({ data: { teacherId: id } }); } catch (err) { setMsg((err as Error).message); }
    }
    setBusy(false); setForm(null); setSelected(new Set()); load();
  }

  async function onExcel(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setMsg(""); setBusy(true);
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const sheetName = wb.SheetNames[0];
      const sheet = sheetName ? wb.Sheets[sheetName] : undefined;
      if (!sheet) throw new Error("لا توجد ورقة بيانات في الملف.");
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
      const pick = (r: Record<string, unknown>, keys: string[]) => { for (const k of Object.keys(r)) if (keys.some((x) => k.trim().includes(x))) return String(r[k]).trim(); return ""; };
      const clean = rows.map((r) => {
        let phone = pick(r, ["الجوال", "جوال"]).replace(/\D/g, "");
        if (phone.length === 9 && phone.startsWith("5")) phone = "0" + phone;
        const email = pick(r, ["البريد", "الإيميل", "الايميل"]).toLowerCase();
        return { full_name: pick(r, ["اسم"]), national_id: pick(r, ["الهوية", "السجل"]).replace(/\D/g, ""), specialization: pick(r, ["التخصص"]), phone, ...(email ? { email } : {}) };
      }).filter((r) => r.full_name && /^\d{10}$/.test(r.national_id));
      if (!clean.length) throw new Error("لم يتم العثور على بيانات صالحة. تأكد من الأعمدة: اسم المعلم، رقم الهوية، التخصص، رقم الجوال.");
      const { error } = await supabase.from("teachers").upsert(clean, { onConflict: "national_id" });
      if (error) throw new Error("تعذر رفع البيانات.");
      setMsg(`تم رفع ${ar(clean.length)} معلم${rows.length > clean.length ? ` وتجاهل ${ar(rows.length - clean.length)} صف غير صالح` : ""}.`);
      load();
    } catch (err) { setMsg((err as Error).message); }
    setBusy(false);
  }

  function downloadTemplate() {
    const ws = XLSX.utils.aoa_to_sheet([["اسم المعلم", "رقم الهوية", "التخصص", "رقم الجوال", "البريد الإلكتروني"], ["محمد أحمد", "1012345678", "الرياضيات", "0501234567", "teacher@example.com"]]);
    ws["!cols"] = [{ wch: 26 }, { wch: 14 }, { wch: 18 }, { wch: 14 }, { wch: 28 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "المعلمون");
    XLSX.writeFile(wb, "نموذج-المعلمين.xlsx");
  }

  async function removeSelected() {
    if (!selected.size || !confirm(`حذف ${ar(selected.size)} معلم مع حساباتهم؟`)) return;
    setBusy(true);
    try { await remove({ data: { ids: [...selected] } }); setSelected(new Set()); load(); } catch (err) { setMsg((err as Error).message); }
    setBusy(false);
  }

  function openPassword(t: Teacher) {
    if (!t.email) return setMsg("أضف البريد الإلكتروني للمعلم أولًا ليتمكن من الدخول.");
    setCred({ teacher: t, password: randomPassword(), saved: false });
  }

  async function savePassword() {
    if (!cred) return;
    if (!/^(?=.*[A-Za-z\u0600-\u06FF])(?=.*\d).{8,}$/.test(cred.password)) return setMsg("كلمة السر ٨ أحرف على الأقل وتشمل حروفًا وأرقامًا.");
    setBusy(true); setMsg("");
    try {
      const r = await provision({ data: { teacherId: cred.teacher.id, password: cred.password } });
      setCred({ ...cred, email: r.email, saved: true }); load();
    } catch (err) { setMsg((err as Error).message); }
    setBusy(false);
  }

  const teacherActions = (t: Teacher) => (<div className="flex flex-wrap items-center gap-2">
                      <Button variant="ghost" onClick={() => openPassword(t)} className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition hover:border-gold ${t.user_id ? "border-border text-primary" : "border-gold/50 bg-gold/10 text-foreground"}`}>
                        <KeyRound className="h-3.5 w-3.5" />{t.user_id ? "كلمة السر" : "إنشاء حساب"}
                      </Button>
                      {!staffIds.has(t.national_id) && <Button variant="ghost" onClick={() => { setMsg(""); setDual({ t, position: DUAL_POSITIONS[0] ?? "إداري" }); }} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-primary transition hover:border-gold"><Plus className="h-3.5 w-3.5" />إضافة للهيئة الإدارية</Button>}
                    </div>);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto grid h-16 max-w-6xl grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-5 sm:px-8">
          <Link to="/users" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">إدارة المستخدمين <span className="mx-1">/</span> <span className="font-medium text-foreground">المعلمون</span></div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
        <div className="ds-rise mb-6 grid min-w-0 gap-4 border-b border-border pb-6 sm:flex sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="ds-glyph shrink-0"><IconTeachers className="h-6 w-6" /></div>
            <div>
              <h1 className="font-display text-2xl leading-relaxed sm:text-3xl">المعلمون</h1>
              <p className="mt-1 text-sm text-muted-foreground">عدد المعلمين: {ar(teachers.length)}{shown.length !== teachers.length ? ` · المعروض: ${ar(shown.length)}` : ""}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => setForm({ ...emptyForm })} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground transition hover:-translate-y-0.5"><Plus className="h-4 w-4" />إضافة معلم</Button>
            <Button variant="ghost" onClick={() => fileRef.current?.click()} disabled={busy} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-bold text-primary transition hover:border-gold"><FileSpreadsheet className="h-4 w-4" />رفع من إكسل</Button>
            <Button variant="ghost" onClick={downloadTemplate} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground transition hover:text-primary" title="تنزيل نموذج إكسل"><Download className="h-4 w-4" />النموذج</Button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" hidden onChange={onExcel} />
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={openEdit} disabled={selected.size !== 1} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-primary transition enabled:hover:border-gold disabled:opacity-40"><Pencil className="h-4 w-4" />تعديل</Button>
          <Button variant="ghost" onClick={removeSelected} disabled={!selected.size || busy} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-destructive transition disabled:opacity-40"><Trash2 className="h-4 w-4" />حذف</Button>
          <span className="text-xs text-muted-foreground">{selected.size ? `محدد: ${ar(selected.size)}` : "أشّر على المعلم لتعديله"}</span>
        </div>
        <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_180px_180px]">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم أو الهوية أو الجوال أو البريد" className={inputCls} aria-label="بحث" />
          <select value={statusF} onChange={(e) => setStatusF(e.target.value)} className={inputCls} aria-label="حالة الحساب">
            <option value="all">كل الحسابات</option><option value="active">حساب مفعّل</option><option value="ready">بلا حساب (له بريد)</option><option value="noemail">بلا بريد</option>
          </select>
          <select value={specF} onChange={(e) => setSpecF(e.target.value)} className={inputCls} aria-label="التخصص">
            <option value="all">كل التخصصات</option>{specs.map((x) => <option key={x}>{x}</option>)}
          </select>
        </div>
        {msg && <p role="status" className="mb-3 rounded-lg border border-gold/40 bg-gold/10 px-4 py-2 text-sm">{msg}</p>}


        <div className="mb-3 flex items-center justify-between lg:hidden">
          <label className="flex items-center gap-2 text-sm text-muted-foreground"><input type="checkbox" aria-label="تحديد الكل" checked={allChecked} onChange={() => setSelected(allChecked ? new Set() : new Set(shown.map((t) => t.id)))} className="size-4 accent-primary" />تحديد الكل</label>
          <span className="text-xs text-muted-foreground">{ar(shown.length)} معلمًا</span>
        </div>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:hidden">
          {loading ? <p className="py-8 text-center text-muted-foreground">جارٍ التحميل…</p> : !shown.length ? <p className="py-8 text-center text-muted-foreground">لا توجد نتائج مطابقة.</p> : shown.map((t, i) => (
            <DirectoryCard key={t.id} number={ar(i + 1)} control={<input type="checkbox" aria-label={`تحديد ${t.full_name}`} checked={selected.has(t.id)} onChange={() => toggle(t.id)} className="size-5 accent-primary" />} footer={teacherActions(t)}>
              <DirectoryIdentity name={t.full_name} email={t.email} tasks={tasksOf(t.full_name)} dualRole={staffIds.has(t.national_id) ? "هيئة إدارية أيضًا" : undefined} />
              <dl className="grid grid-cols-2 gap-3 border-t border-border pt-3">
                <DirectoryField label="رقم الهوية" value={t.national_id} numeric />
                <DirectoryField label="رقم الجوال" value={t.phone} numeric />
                <DirectoryField label="التخصص" value={t.specialization} />
                <DirectoryField label="حالة الحساب" value={t.user_id ? "مفعّل" : t.email ? "لم يُنشأ" : "بلا بريد"} />
              </dl>
              <details className="border-t border-border pt-3">
                <summary className="cursor-pointer text-sm font-medium text-primary">الفصول المسندة · {ar(groupAssignments(t.teacher_assignments).length)}</summary>
                <div className="mt-3 space-y-3">{groupAssignments(t.teacher_assignments).map((group) => <div key={`${group.grade}-${group.section}`} className="min-w-0 border-r-2 border-gold pr-3"><div className="text-xs font-bold text-primary">{group.grade} · فصل {group.section}</div><p className="mt-1 break-words text-xs leading-6 text-muted-foreground">{group.assignments.map((a) => a.subject).join("، ")}</p></div>)}{!t.teacher_assignments.length && <p className="text-xs text-muted-foreground">لا توجد فصول مسندة</p>}</div>
              </details>
            </DirectoryCard>
          ))}
        </div>

        <div className="hidden overflow-x-auto rounded-lg border border-border bg-card lg:block">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th className="w-10 p-3"><input type="checkbox" aria-label="تحديد الكل" checked={allChecked} onChange={() => setSelected(allChecked ? new Set() : new Set(shown.map((t) => t.id)))} className="h-4 w-4 accent-[var(--primary)]" /></th>
                <th className="w-12 p-3 text-right">م</th>
                <th className="p-3 text-right">اسم المعلم</th>
                <th className="p-3 text-right">رقم الهوية</th>
                <th className="p-3 text-right">التخصص</th>
                <th className="p-3 text-right">الفصول المسندة</th>
                <th className="p-3 text-right">رقم الجوال</th>
                <th className="p-3 text-right">حالة الحساب</th>
                <th className="p-3 text-right">الحساب</th>
              </tr>
            </thead>
            <tbody>
              {loading ? <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">جارٍ التحميل…</td></tr>
                : !teachers.length ? <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">لا يوجد معلمون بعد. أضف معلمًا أو ارفع ملف إكسل.</td></tr>
                : !shown.length ? <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">لا توجد نتائج مطابقة.</td></tr>
                : shown.map((t, i) => (
                  <tr key={t.id} className={`border-t border-border transition-colors ${selected.has(t.id) ? "bg-primary/5" : "hover:bg-muted/30"}`}>
                    <td className="p-3 text-center"><input type="checkbox" aria-label={`تحديد ${t.full_name}`} checked={selected.has(t.id)} onChange={() => toggle(t.id)} className="h-4 w-4 accent-[var(--primary)]" /></td>
                    <td className="p-3 font-bold text-gold">{ar(i + 1)}</td>
                    <td className="min-w-[260px] max-w-[340px] p-4 align-top"><DirectoryIdentity name={t.full_name} email={t.email} tasks={tasksOf(t.full_name)} dualRole={staffIds.has(t.national_id) ? "هيئة إدارية أيضًا" : undefined} /></td>
                    <td className="p-3 tabular-nums" dir="ltr">{t.national_id}</td>
                    <td className="p-3">{t.specialization || "—"}</td>
                    <td className="w-[320px] max-w-[320px] p-3">
                      {t.teacher_assignments.length ? (() => {
                        const classGroups = groupAssignments(t.teacher_assignments);
                        return (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                            <span>{ar(t.teacher_assignments.length)} إسنادات</span>
                            <span className="shrink-0 rounded-full bg-gold/15 px-2 py-0.5 font-bold text-foreground">{ar(classGroups.length)} {classGroups.length === 1 ? "فصل" : "فصول"}</span>
                          </div>
                          <div className="max-h-24 space-y-1.5 overflow-y-auto pl-1" aria-label={`الفصول المسندة إلى ${t.full_name}`}>
                            {classGroups.map((group) => (
                              <div key={`${group.grade}-${group.section}`} className="flex items-start gap-2 rounded-lg border border-primary/15 bg-primary/5 px-2.5 py-2">
                                <span className="shrink-0 rounded-md bg-primary px-2 py-1 text-[10px] font-bold text-primary-foreground">{group.grade} {group.section}</span>
                                <span className="min-w-0 flex-1 text-[10px] leading-5 text-foreground">{group.assignments.map((assignment) => assignment.subject).join("، ")}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                        );
                      })() : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="p-3 tabular-nums" dir="ltr">{t.phone || "—"}</td>
                    <td className="p-3"><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${t.user_id ? "bg-primary/10 text-primary" : t.email ? "bg-gold/15 text-foreground" : "bg-muted text-muted-foreground"}`}>{t.user_id ? "مفعّل" : t.email ? "لم يُنشأ" : "بلا بريد"}</span></td>
                    <td className="p-3">{teacherActions(t)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </main>

      {dual && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4 backdrop-blur-sm" onClick={() => setDual(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-xl">إضافة {dual.t.full_name} للهيئة الإدارية</h2>
              <Button variant="ghost" type="button" onClick={() => setDual(null)} aria-label="إغلاق" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted"><X className="h-4 w-4" /></Button>
            </div>
            <p className="mb-3 text-sm text-muted-foreground">يبقى معلمًا ويُضاف كعضو إداري بنفس حساب الدخول، وتظهر له الصفتان عند دخوله.</p>
            <label className="mb-1 block text-xs font-bold text-primary">الدور الإداري</label>
            <select value={dual.position} onChange={(e) => setDual({ ...dual, position: e.target.value })} className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm">{DUAL_POSITIONS.map((p) => <option key={p}>{p}</option>)}</select>
            {msg && <p className="mt-3 text-sm text-destructive">{msg}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="ghost" type="button" onClick={() => setDual(null)} className="h-11 rounded-lg border border-border px-5 text-sm">إلغاء</Button>
              <Button variant="ghost" type="button" onClick={makeStaff} disabled={busy} className="h-11 rounded-lg bg-primary px-6 text-sm font-bold text-primary-foreground disabled:opacity-50">{busy ? "جارٍ الإضافة…" : "إضافة"}</Button>
            </div>
          </div>
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4 backdrop-blur-sm" onClick={() => setForm(null)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-display text-xl">{form.id ? "تعديل بيانات المعلم" : "إضافة معلم"}</h2>
              <Button variant="ghost" type="button" onClick={() => setForm(null)} aria-label="إغلاق" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted"><X className="h-4 w-4" /></Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {([["full_name", "اسم المعلم", "text"], ["national_id", "رقم الهوية", "text"], ["specialization", "التخصص", "text"], ["phone", "رقم الجوال", "tel"], ["email", "البريد الإلكتروني (للدخول)", "email"]] as const).map(([k, label, type]) => (
                <label key={k} className={k === "email" ? "sm:col-span-2" : ""}>
                  <span className="mb-1.5 block text-xs font-bold text-primary">{label}</span>
                  <input type={type} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} dir={k === "full_name" || k === "specialization" ? "rtl" : "ltr"} className={inputCls} />
                </label>
              ))}
            </div>
            <div className="mt-6 rounded-xl border border-border p-4">
              <span className="mb-3 block text-xs font-bold text-primary">الفصول المسندة</span>
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_90px_auto]">
                <select value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} className={inputCls} aria-label="المادة">{SUBJECTS.map((s) => <option key={s}>{s}</option>)}</select>
                <select value={draft.grade} onChange={(e) => setDraft({ ...draft, grade: e.target.value })} className={inputCls} aria-label="الصف">{GRADES.map((s) => <option key={s}>{s}</option>)}</select>
                <select value={draft.section} onChange={(e) => setDraft({ ...draft, section: e.target.value })} className={inputCls} aria-label="الفصل">{SECTIONS.map((s) => <option key={s} value={s}>فصل {normSection(s)}</option>)}</select>
                <Button variant="ghost" type="button" onClick={() => !form.assignments.some((a) => a.subject === draft.subject && a.grade === draft.grade && a.section === draft.section) && setForm({ ...form, assignments: [...form.assignments, draft] })} className="inline-flex h-11 items-center justify-center gap-1 rounded-lg bg-gold px-4 text-sm font-bold text-foreground"><Plus className="h-4 w-4" />إسناد</Button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {form.assignments.map((a, i) => (
                  <span key={i} className="inline-flex items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1 text-xs">
                    {a.subject} · {a.grade} / فصل {normSection(a.section)}
                    <Button variant="ghost" type="button" aria-label="إزالة" onClick={() => setForm({ ...form, assignments: form.assignments.filter((_, j) => j !== i) })}><X className="h-3 w-3" /></Button>
                  </span>
                ))}
                {!form.assignments.length && <span className="text-xs text-muted-foreground">لا توجد فصول مسندة</span>}
              </div>
            </div>
            {msg && <p className="mt-4 text-sm text-destructive">{msg}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" type="button" onClick={() => setForm(null)} className="h-11 rounded-lg border border-border px-5 text-sm">إلغاء</Button>
              <Button variant="ghost" disabled={busy} className="h-11 rounded-lg bg-primary px-6 text-sm font-bold text-primary-foreground disabled:opacity-60">{busy ? "جارٍ الحفظ…" : "حفظ"}</Button>
            </div>
          </form>
        </div>
      )}

      {cred && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4 backdrop-blur-sm" onClick={() => setCred(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <h2 className="font-display text-xl">{cred.teacher.user_id ? "كلمة سر المعلم" : "إنشاء حساب المعلم"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{cred.teacher.full_name} — <span dir="ltr">{cred.teacher.email}</span></p>
            <label className="mt-5 block">
              <span className="mb-1.5 block text-xs font-bold text-primary">كلمة السر (يمكنك تعديلها)</span>
              <div className="flex gap-2">
                <input value={cred.password} onChange={(e) => setCred({ ...cred, password: e.target.value, saved: false })} dir="ltr" className={`${inputCls} font-mono tracking-wider`} />
                <Button variant="ghost" type="button" onClick={() => setCred({ ...cred, password: randomPassword(), saved: false })} className="h-11 shrink-0 rounded-lg border border-border px-3 text-xs font-bold text-primary hover:border-gold">توليد</Button>
              </div>
            </label>
            {cred.saved && (
              <div className="mt-4 rounded-lg border border-gold/40 bg-gold/10 p-3 text-sm">
                تم الحفظ. أرسل للمعلم البريد وكلمة السر، ويستطيع تغييرها من الإعدادات بعد الدخول.
                <Button variant="ghost" type="button" onClick={() => navigator.clipboard.writeText(`البريد: ${cred.email}\nكلمة السر: ${cred.password}`)} className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-primary"><Copy className="h-3.5 w-3.5" />نسخ بيانات الدخول</Button>
              </div>
            )}
            {msg && !cred.saved && <p className="mt-3 text-sm text-destructive">{msg}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { setCred(null); setMsg(""); }} className="h-11 rounded-lg border border-border px-5 text-sm">إغلاق</Button>
              <Button variant="ghost" onClick={savePassword} disabled={busy || cred.saved} className="h-11 rounded-lg bg-primary px-6 text-sm font-bold text-primary-foreground disabled:opacity-50">{busy ? "جارٍ الحفظ…" : "حفظ كلمة السر"}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function randomPassword() {
  const L = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz", D = "23456789";
  const b = crypto.getRandomValues(new Uint32Array(10));
  let p = "";
  for (let i = 0; i < 10; i++) p += (i % 3 === 2 ? D : L)[(b[i] ?? 0) % (i % 3 === 2 ? D : L).length];
  return p;
}
