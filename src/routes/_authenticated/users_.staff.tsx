import { Button } from "@/components/ui/button";
import { DirectoryCard, DirectoryField, DirectoryIdentity } from "@/components/directory-person";
import { useAssignmentTasks } from "@/lib/assignment-tasks";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { ArrowRight, Copy, GraduationCap, KeyRound, Pencil, Plus, Power, Trash2, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { IconStaff } from "@/components/sultan-icons";
import { addAsOtherRole } from "@/lib/dual-role.functions";
import { deleteStaff, provisionStaffAccount, setStaffActive } from "@/lib/staff.functions";

export const Route = createFileRoute("/_authenticated/users_/staff")({
  beforeLoad: ({ context }) => {
    if (!context.isAdmin) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "الهيئة الإدارية | منصة السلطان المدرسية" },
      { name: "description", content: "إضافة حسابات الهيئة الإدارية وتعديلها وتعطيلها مع تحديد الأدوار والصلاحيات." },
      { property: "og:title", content: "الهيئة الإدارية | منصة السلطان المدرسية" },
      { property: "og:description", content: "حسابات الهيئة الإدارية وأدوارها وصلاحياتها." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StaffPage,
});

const POSITIONS = ["مدير المدرسة", "إداري", "وكيل", "موجه طلابي", "رائد النشاط", "معلم الموهوبين", "أمين مصادر التعلم", "محضر المختبر", "حارس المدرسة"];
const PERMISSIONS = ["عرض لوحة القيادة", "إدارة المستخدمين", "الجداول والحصص", "الحضور والغياب", "الاختبارات والتقويم", "شؤون الطلاب", "الأنشطة", "التقارير", "الجودة والتميّز"];
const ar = (n: number) => n.toLocaleString("ar-SA", { useGrouping: false });
const arabicNameSort = new Intl.Collator("ar-SA", { sensitivity: "base", ignorePunctuation: true });
const inputCls = "h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

type Staff = { id: string; full_name: string; national_id: string; phone: string; email: string | null; position: string; permissions: string[]; is_active: boolean; user_id: string | null };
type Form = Omit<Staff, "id" | "user_id" | "is_active" | "email"> & { id?: string; email: string };

function randomPassword() {
  const L = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz", D = "23456789";
  const b = crypto.getRandomValues(new Uint32Array(10));
  let p = "";
  for (let i = 0; i < 10; i++) { const set = i % 3 === 2 ? D : L; p += set[(b[i] ?? 0) % set.length]; }
  return p;
}

function StaffPage() {
  const tasksOf = useAssignmentTasks();
  const [rows, setRows] = useState<Staff[]>([]);
  const [q, setQ] = useState("");
  const [posF, setPosF] = useState("all");
  const [form, setForm] = useState<Form | null>(null);
  const [cred, setCred] = useState<{ s: Staff; password: string; saved: boolean } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const provision = useServerFn(provisionStaffAccount);
  const setActive = useServerFn(setStaffActive);
  const remove = useServerFn(deleteStaff);
  const addOther = useServerFn(addAsOtherRole);
  const [teacherIds, setTeacherIds] = useState<Set<string>>(new Set());

  async function load() {
    const { data } = await supabase.from("staff").select("id, full_name, national_id, phone, email, position, permissions, is_active, user_id").order("full_name");
    setRows(((data as Staff[]) ?? []).sort((a, b) => arabicNameSort.compare(a.full_name, b.full_name)));
  }
  async function loadTeacherIds() {
    const { data } = await supabase.from("teachers").select("national_id");
    setTeacherIds(new Set((data ?? []).map((r) => r.national_id)));
  }
  useEffect(() => { load(); loadTeacherIds(); }, []);

  async function makeTeacher(s: Staff) {
    if (!confirm(`إضافة ${s.full_name} كمعلم أيضًا بنفس حساب الدخول؟`)) return;
    setBusy(true); setMsg("");
    try { await addOther({ data: { source: "staff", id: s.id } }); setMsg(`أُضيف ${s.full_name} إلى المعلمين، وسيظهر له ذلك عند دخوله.`); loadTeacherIds(); }
    catch (err) { setMsg((err as Error).message); }
    setBusy(false);
  }

  const shown = rows.filter((r) => (posF === "all" || r.position === posF) && (!q || [r.full_name, r.national_id, r.phone, r.email ?? ""].some((v) => v.includes(q.trim()))));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const f = { ...form, full_name: form.full_name.trim(), national_id: form.national_id.trim(), phone: form.phone.trim(), email: form.email.trim().toLowerCase() };
    if (f.full_name.length < 3) return setMsg("أدخل الاسم.");
    if (!/^\d{10}$/.test(f.national_id)) return setMsg("رقم الهوية يجب أن يكون ١٠ أرقام.");
    if (f.phone && !/^05\d{8}$/.test(f.phone)) return setMsg("رقم الجوال بصيغة 05xxxxxxxx.");
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return setMsg("البريد الإلكتروني غير صحيح.");
    setBusy(true); setMsg("");
    const row = { full_name: f.full_name, national_id: f.national_id, phone: f.phone, email: f.email || null, position: f.position, permissions: f.permissions };
    const res = f.id ? await supabase.from("staff").update(row).eq("id", f.id) : await supabase.from("staff").insert(row);
    setBusy(false);
    if (res.error) return setMsg(res.error.code === "23505" ? "رقم الهوية مسجل مسبقًا." : "تعذر الحفظ.");
    setForm(null); load();
  }

  async function toggleActive(s: Staff) {
    if (s.is_active && !confirm(`تعطيل حساب ${s.full_name}؟ لن يتمكن من الدخول.`)) return;
    setBusy(true);
    try { await setActive({ data: { staffId: s.id, active: !s.is_active } }); load(); } catch (err) { setMsg((err as Error).message); }
    setBusy(false);
  }

  async function del(s: Staff) {
    if (!confirm(`حذف ${s.full_name} وحسابه نهائيًا؟`)) return;
    await remove({ data: { ids: [s.id] } }); load();
  }

  async function savePassword() {
    if (!cred) return;
    if (!/^(?=.*[A-Za-z\u0600-\u06FF])(?=.*\d).{8,}$/.test(cred.password)) return setMsg("كلمة السر ٨ أحرف على الأقل وتشمل حروفًا وأرقامًا.");
    setBusy(true); setMsg("");
    try { await provision({ data: { staffId: cred.s.id, password: cred.password } }); setCred({ ...cred, saved: true }); load(); } catch (err) { setMsg((err as Error).message); }
    setBusy(false);
  }

  const staffActions = (s: Staff) => (<div className="flex flex-wrap gap-2">
                      <Button variant="ghost" onClick={() => { if (!s.email) return setMsg("أضف البريد الإلكتروني أولًا."); setMsg(""); setCred({ s, password: randomPassword(), saved: false }); }} title={s.user_id ? "كلمة السر" : "إنشاء حساب"} aria-label="كلمة السر" className="grid h-10 w-10 place-items-center rounded-md border border-border text-primary hover:border-gold"><KeyRound className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" onClick={() => { setMsg(""); setForm({ id: s.id, full_name: s.full_name, national_id: s.national_id, phone: s.phone, email: s.email ?? "", position: s.position, permissions: s.permissions }); }} title="تعديل" aria-label="تعديل" className="grid h-10 w-10 place-items-center rounded-md border border-border text-primary hover:border-gold"><Pencil className="h-3.5 w-3.5" /></Button>
                      {!teacherIds.has(s.national_id) && <Button variant="ghost" onClick={() => makeTeacher(s)} disabled={busy} title="إضافة كمعلم بنفس الحساب" aria-label="إضافة كمعلم" className="grid h-10 w-10 place-items-center rounded-md border border-border text-primary hover:border-gold"><GraduationCap className="h-3.5 w-3.5" /></Button>}
                      <Button variant="ghost" onClick={() => toggleActive(s)} disabled={busy} title={s.is_active ? "تعطيل" : "تفعيل"} aria-label={s.is_active ? "تعطيل" : "تفعيل"} className={`grid h-10 w-10 place-items-center rounded-md border border-border ${s.is_active ? "text-gold" : "text-primary"}`}><Power className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" onClick={() => del(s)} title="حذف" aria-label="حذف" className="grid h-10 w-10 place-items-center rounded-md border border-border text-destructive"><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>);

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto grid h-16 max-w-6xl grid-cols-[auto_minmax(0,1fr)] items-center gap-3 px-5 sm:px-8">
          <Link to="/users" className="grid h-10 w-10 place-items-center rounded-lg border border-border bg-card text-primary transition-all hover:-translate-y-0.5 hover:border-gold hover:text-gold" aria-label="رجوع"><ArrowRight className="h-5 w-5" /></Link>
          <div className="text-sm text-muted-foreground">إدارة المستخدمين <span className="mx-1">/</span> <span className="font-medium text-foreground">الهيئة الإدارية</span></div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-5 pb-16 pt-8 sm:px-8">
        <div className="ds-rise mb-6 grid min-w-0 gap-4 border-b border-border pb-6 sm:flex sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <div className="ds-glyph shrink-0"><IconStaff className="h-6 w-6" /></div>
            <div>
              <h1 className="font-display text-2xl leading-relaxed sm:text-3xl">الهيئة الإدارية</h1>
              <p className="mt-1 text-sm text-muted-foreground">العدد: {ar(rows.length)} · المفعّلون: {ar(rows.filter((r) => r.is_active).length)}</p>
            </div>
          </div>
          <Button variant="ghost" onClick={() => { setMsg(""); setForm({ full_name: "", national_id: "", phone: "", email: "", position: POSITIONS[0] ?? "إداري", permissions: ["عرض لوحة القيادة"] }); }} className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-bold text-primary-foreground transition hover:-translate-y-0.5"><Plus className="h-4 w-4" />إضافة عضو</Button>
        </div>
        <div className="mb-3 grid gap-2 sm:grid-cols-[1fr_220px]">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="بحث بالاسم أو الهوية أو الجوال أو البريد" className={inputCls} aria-label="بحث" />
          <select value={posF} onChange={(e) => setPosF(e.target.value)} className={inputCls} aria-label="الدور"><option value="all">كل الأدوار</option>{POSITIONS.map((p) => <option key={p}>{p}</option>)}</select>
        </div>
        {msg && !form && !cred && <p role="status" className="mb-3 rounded-lg border border-gold/40 bg-gold/10 px-4 py-2 text-sm">{msg}</p>}

        <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:hidden">
          {!shown.length ? <p className="py-8 text-center text-muted-foreground">لا توجد نتائج مطابقة.</p> : shown.map((s, i) => (
            <DirectoryCard key={s.id} number={ar(i + 1)} control={<span className={`inline-flex rounded-md px-2 py-1 text-xs font-medium ${!s.is_active ? "bg-destructive/10 text-destructive" : s.user_id ? "bg-success/10 text-success" : "bg-gold/15 text-foreground"}`}>{!s.is_active ? "معطّل" : s.user_id ? "مفعّل" : "بلا حساب"}</span>} footer={staffActions(s)}>
              <DirectoryIdentity name={s.full_name} email={s.email} tasks={tasksOf(s.full_name)} dualRole={teacherIds.has(s.national_id) ? "معلم أيضًا" : undefined} />
              <dl className="grid grid-cols-2 gap-3 border-t border-border pt-3">
                <DirectoryField label="الدور" value={s.position} />
                <DirectoryField label="رقم الجوال" value={s.phone} numeric />
                <DirectoryField label="رقم الهوية" value={s.national_id} numeric />
              </dl>
              <details className="border-t border-border pt-3">
                <summary className="cursor-pointer text-sm font-medium text-primary">الصلاحيات · {ar(s.permissions.length)}</summary>
                <div className="mt-3 flex flex-wrap gap-1.5">{s.permissions.map((p) => <span key={p} className="inline-flex max-w-full rounded-md bg-muted px-2 py-1 text-xs leading-5">{p}</span>)}</div>
              </details>
            </DirectoryCard>
          ))}
        </div>

        <div className="hidden overflow-x-auto rounded-lg border border-border bg-card lg:block">
          <table className="w-full min-w-[880px] text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>{["م", "الاسم", "الدور", "الصلاحيات", "الجوال", "الحالة", ""].map((h, i) => <th key={i} className="p-3 text-right">{h}</th>)}</tr>
            </thead>
            <tbody>
              {!shown.length ? <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">{rows.length ? "لا توجد نتائج مطابقة." : "لا يوجد أعضاء بعد."}</td></tr>
                : shown.map((s, i) => (
                  <tr key={s.id} className={`border-t border-border hover:bg-muted/30 ${s.is_active ? "" : "opacity-60"}`}>
                    <td className="p-3 font-bold text-gold">{ar(i + 1)}</td>
                    <td className="min-w-[260px] max-w-[340px] p-4 align-top"><DirectoryIdentity name={s.full_name} email={s.email} tasks={tasksOf(s.full_name)} dualRole={teacherIds.has(s.national_id) ? "معلم أيضًا" : undefined} /></td>
                    <td className="p-3"><span className="inline-flex rounded-md bg-primary/10 px-2 py-1 text-xs leading-5 font-bold text-primary">{s.position}</span></td>
                    <td className="p-3"><div className="flex max-w-[260px] flex-wrap gap-1">{s.permissions.map((p) => <span key={p} className="rounded-md bg-muted px-2 py-0.5 text-[11px]">{p}</span>)}</div></td>
                    <td className="p-3" dir="ltr">{s.phone || "—"}</td>
                    <td className="p-3"><span className={`inline-flex whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-bold ${!s.is_active ? "bg-destructive/10 text-destructive" : s.user_id ? "bg-primary/10 text-primary" : "bg-gold/15"}`}>{!s.is_active ? "معطّل" : s.user_id ? "مفعّل" : "بلا حساب"}</span></td>
                    <td className="p-3">{staffActions(s)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </main>

      {form && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-foreground/40 p-4 backdrop-blur-sm" onClick={() => setForm(null)}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-display text-xl">{form.id ? "تعديل عضو" : "إضافة عضو للهيئة الإدارية"}</h2>
              <Button variant="ghost" type="button" onClick={() => setForm(null)} aria-label="إغلاق" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-muted"><X className="h-4 w-4" /></Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {([["full_name", "الاسم", "rtl"], ["national_id", "رقم الهوية", "ltr"], ["phone", "رقم الجوال", "ltr"], ["email", "البريد الإلكتروني (للدخول)", "ltr"]] as const).map(([k, label, dir]) => (
                <label key={k}><span className="mb-1.5 block text-xs font-bold text-primary">{label}</span><input value={form[k]} dir={dir} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className={inputCls} /></label>
              ))}
              <label className="sm:col-span-2"><span className="mb-1.5 block text-xs font-bold text-primary">الدور</span>
                <div className="flex flex-wrap gap-2">{POSITIONS.map((p) => (
                  <Button variant="ghost" type="button" key={p} onClick={() => setForm({ ...form, position: p })} className={`h-9 rounded-lg border px-3 text-xs font-medium transition ${form.position === p ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-gold"}`}>{p}</Button>
                ))}</div>
              </label>
            </div>
            <div className="mt-5 rounded-xl border border-border p-4">
              <span className="mb-3 block text-xs font-bold text-primary">الصلاحيات</span>
              <div className="grid gap-2 sm:grid-cols-3">{PERMISSIONS.map((p) => (
                <label key={p} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.permissions.includes(p)} onChange={() => setForm({ ...form, permissions: form.permissions.includes(p) ? form.permissions.filter((x) => x !== p) : [...form.permissions, p] })} className="h-4 w-4 accent-[var(--primary)]" />{p}
                </label>
              ))}</div>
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
            <h2 className="font-display text-xl">{cred.s.user_id ? "كلمة السر" : "إنشاء حساب"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{cred.s.full_name} — <span dir="ltr">{cred.s.email}</span></p>
            <div className="mt-5 flex gap-2">
              <input value={cred.password} onChange={(e) => setCred({ ...cred, password: e.target.value, saved: false })} dir="ltr" className={`${inputCls} font-mono`} aria-label="كلمة السر" />
              <Button variant="ghost" type="button" onClick={() => setCred({ ...cred, password: randomPassword(), saved: false })} className="h-11 shrink-0 rounded-lg border border-border px-3 text-xs font-bold text-primary hover:border-gold">توليد</Button>
            </div>
            {cred.saved && (
              <div className="mt-4 rounded-lg border border-gold/40 bg-gold/10 p-3 text-sm">تم الحفظ. يستطيع تغيير كلمة السر من الإعدادات بعد الدخول.
                <Button variant="ghost" type="button" onClick={() => navigator.clipboard.writeText(`البريد: ${cred.s.email}\nكلمة السر: ${cred.password}`)} className="mt-2 flex items-center gap-1 text-xs font-bold text-primary"><Copy className="h-3.5 w-3.5" />نسخ بيانات الدخول</Button>
              </div>
            )}
            {msg && <p className="mt-3 text-sm text-destructive">{msg}</p>}
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => { setCred(null); setMsg(""); }} className="h-11 rounded-lg border border-border px-5 text-sm">إغلاق</Button>
              <Button variant="ghost" onClick={savePassword} disabled={busy || cred.saved} className="h-11 rounded-lg bg-primary px-6 text-sm font-bold text-primary-foreground disabled:opacity-50">{busy ? "جارٍ الحفظ…" : "حفظ"}</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
