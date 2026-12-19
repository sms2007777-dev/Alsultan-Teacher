import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  evalAssignmentPlan,
  evalAssignmentSuggestion,
  evalUnassigned,
  type AssignmentChoice,
  type AssignmentMember,
  type AssignmentPerson,
  type AssignmentReq,
  type AssignmentRow,
} from "@/lib/eval-bulk-assignment";
const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
type Props = {
  reqs: AssignmentReq[];
  asg: AssignmentRow[];
  roles: { id: string; name: string }[];
  members: AssignmentMember[];
  people: AssignmentPerson[];
  onlyUnassigned: boolean;
  onDone: (changed: boolean) => void;
};
export function EvalBulkAssignmentForm(props: Props) {
  const [snapshot] = useState(() => ({
    reqs: props.reqs,
    asg: props.asg,
    roles: props.roles,
    members: props.members,
  }));
  const [people, setPeople] = useState<AssignmentPerson[]>(props.people);
  const [loaded, setLoaded] = useState(false);
  const [only, setOnly] = useState(props.onlyUnassigned);
  const [role, setRole] = useState("");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [choices, setChoices] = useState<Record<string, AssignmentChoice>>({});
  const [primary, setPrimary] = useState("");
  const [helpers, setHelpers] = useState<string[]>([]);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void supabase.rpc("platform_people_directory", {}).then(({ data, error }) => {
      if (error) {
        toast.error("تعذر تحميل اقتراحات المسؤولين؛ أعد فتح النافذة");
        return;
      }
      setPeople(
        (data ?? []).map((p) => ({ user_id: p.user_id, name: p.full_name, title: p.job_title })),
      );
      setLoaded(true);
    });
  }, []);
  const accounts = people.filter((p): p is AssignmentPerson & { user_id: string } => !!p.user_id);
  const missing = evalUnassigned(snapshot.reqs, snapshot.asg);
  const missingIds = new Set(missing.map((r) => r.id));
  const scope = snapshot.reqs.filter(
    (r) =>
      (!only || missingIds.has(r.id)) &&
      (!role || r.role_id === role) &&
      (!q || r.title.includes(q)),
  );
  const selected = snapshot.reqs.filter((r) => picked.has(r.id));
  const suggestions = useMemo(
    () =>
      Object.fromEntries(
        snapshot.reqs.map((r) => [
          r.id,
          evalAssignmentSuggestion(r, snapshot.roles, snapshot.members, people),
        ]),
      ),
    [snapshot, people],
  );
  const plan = evalAssignmentPlan(snapshot.reqs, picked, choices, snapshot.asg);
  const name = (id: string) => accounts.find((p) => p.user_id === id)?.name ?? "غير محدد";
  const setChoice = (id: string, c: AssignmentChoice) => {
    setChoices((v) => ({ ...v, [id]: c }));
    setPreview(false);
  };
  const toggle = (id: string) => {
    setPicked((v) => {
      const next = new Set(v);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setPreview(false);
  };
  const propose = () => {
    setChoices((v) => ({
      ...v,
      ...Object.fromEntries(
        selected.map((r) => {
          const current = snapshot.asg.filter((a) => a.req_id === r.id);
          return [
            r.id,
            {
              primary:
                current.find((a) => a.is_primary)?.user_id ?? suggestions[r.id]?.primary ?? "",
              helpers: current.filter((a) => !a.is_primary).map((a) => a.user_id),
            },
          ];
        }),
      ),
    }));
    setPreview(false);
  };
  const apply = () => {
    setChoices((v) => ({
      ...v,
      ...Object.fromEntries(
        selected.map((r) => [r.id, { primary, helpers: helpers.filter((id) => id !== primary) }]),
      ),
    }));
    setPreview(false);
  };
  const save = async () => {
    if (!preview || !plan.length || plan.some((r) => !r.primary)) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("eval_set_assignments", { _items: plan });
    setBusy(false);
    if (error) {
      toast.error(error.message || "تعذر حفظ الإسناد");
      return;
    }
    toast.success(`حُفظ إسناد ${data ?? 0} متطلب`);
    props.onDone(true);
  };
  return (
    <div className="space-y-4" dir="rtl">
      <p className="text-sm text-muted-foreground">
        اختر المتطلبات، ثم طبّق مسؤولًا ومساعدين على المجموعة أو استخدم اقتراحات الأدوار. لن يُحفظ
        شيء قبل معاينة الإسناد وتأكيده.
      </p>
      {!preview ? (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-sm">
              نطاق الإسناد
              <select
                className={inp}
                value={only ? "missing" : "all"}
                onChange={(e) => setOnly(e.target.value === "missing")}
              >
                <option value="missing">غير المسندة فقط ({missing.length})</option>
                <option value="all">كل المتطلبات</option>
              </select>
            </label>
            <label className="text-sm">
              الدور
              <select className={inp} value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="">كل الأدوار</option>
                {snapshot.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              بحث المتطلبات
              <input className={inp} value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <b>المختار: {selected.length} متطلب</b>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setPicked((v) => new Set([...v, ...scope.map((r) => r.id)]));
                  setPreview(false);
                }}
              >
                تحديد الظاهر
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setPicked(new Set());
                  setPreview(false);
                }}
              >
                إلغاء التحديد
              </Button>
            </div>
          </div>
          <div className="max-h-72 overflow-auto rounded-xl border border-border">
            {scope.map((r) => (
              <div key={r.id} className="border-b border-border p-3 last:border-0">
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1 shrink-0 accent-primary"
                    checked={picked.has(r.id)}
                    onChange={() => toggle(r.id)}
                  />
                  <span className="min-w-0 break-words font-bold">{r.title}</span>
                </label>
                <p className="mt-1 text-xs text-muted-foreground">
                  {snapshot.roles.find((role) => role.id === r.role_id)?.name ?? "بلا دور"} ·{" "}
                  {missingIds.has(r.id) ? "غير مسند" : "مسند حاليًا"}
                </p>
                {missingIds.has(r.id) && (
                  <p className="mt-1 break-words text-xs text-primary">
                    الاقتراح: {suggestions[r.id]?.reason}
                    {suggestions[r.id]?.primary
                      ? ` — ${name(suggestions[r.id]?.primary ?? "")}`
                      : ""}
                  </p>
                )}
              </div>
            ))}
            {!scope.length && <p className="p-4 text-sm">لا توجد متطلبات مطابقة.</p>}
          </div>
          <section
            aria-label="إسناد واحد للمجموعة"
            className="space-y-3 rounded-xl border border-border p-3"
          >
            <h4 className="font-bold">إسناد واحد للمجموعة المختارة</h4>
            <label className="block text-sm">
              المسؤول الأساسي للمجموعة
              <select
                className={inp}
                value={primary}
                onChange={(e) => {
                  setPrimary(e.target.value);
                  setHelpers((v) => v.filter((id) => id !== e.target.value));
                }}
              >
                <option value="">اختر حساب المسؤول</option>
                {accounts.map((p) => (
                  <option key={p.user_id} value={p.user_id}>
                    {p.name} — {p.title}
                  </option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend className="text-sm">المساعدون للمجموعة</legend>
              <div className="grid max-h-36 gap-2 overflow-auto sm:grid-cols-2">
                {accounts
                  .filter((p) => p.user_id !== primary)
                  .map((p) => (
                    <label key={p.user_id} className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={helpers.includes(p.user_id)}
                        onChange={(e) =>
                          setHelpers((v) =>
                            e.target.checked
                              ? [...v, p.user_id]
                              : v.filter((id) => id !== p.user_id),
                          )
                        }
                      />
                      <span>{p.name}</span>
                    </label>
                  ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <Button disabled={!selected.length || !primary} onClick={apply}>
                تطبيق المسؤول والمساعدين على المختار
              </Button>
              <Button variant="outline" disabled={!selected.length || !loaded} onClick={propose}>
                استخدام اقتراحات الأدوار للمختار
              </Button>
            </div>
          </section>
          {!!selected.length && (
            <section aria-label="تعديل المسؤول لكل متطلب" className="space-y-3">
              <h4 className="font-bold">راجع المسؤول لكل متطلب</h4>
              {selected.map((r) => {
                const c = choices[r.id] ?? { primary: "", helpers: [] };
                return (
                  <div key={r.id} className="rounded-lg border border-border p-3">
                    <b className="block break-words text-sm">{r.title}</b>
                    <label className="block text-sm">
                      المسؤول الأساسي: {r.title}
                      <select
                        className={inp}
                        value={c.primary}
                        onChange={(e) =>
                          setChoice(r.id, {
                            primary: e.target.value,
                            helpers: c.helpers.filter((id) => id !== e.target.value),
                          })
                        }
                      >
                        <option value="">اختر حساب المسؤول</option>
                        {accounts.map((p) => (
                          <option key={p.user_id} value={p.user_id}>
                            {p.name} — {p.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {suggestions[r.id]?.reason}
                    </p>
                    <details className="mt-2">
                      <summary className="cursor-pointer text-sm">
                        المساعدون: {c.helpers.length}
                      </summary>
                      <div className="grid max-h-36 gap-2 overflow-auto sm:grid-cols-2">
                        {accounts
                          .filter((p) => p.user_id !== c.primary)
                          .map((p) => (
                            <label key={p.user_id} className="flex items-start gap-2 text-sm">
                              <input
                                type="checkbox"
                                checked={c.helpers.includes(p.user_id)}
                                onChange={(e) =>
                                  setChoice(r.id, {
                                    ...c,
                                    helpers: e.target.checked
                                      ? [...c.helpers, p.user_id]
                                      : c.helpers.filter((id) => id !== p.user_id),
                                  })
                                }
                              />
                              {p.name}
                            </label>
                          ))}
                      </div>
                    </details>
                  </div>
                );
              })}
            </section>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => props.onDone(false)}>
              إلغاء
            </Button>
            <Button
              disabled={!plan.length || plan.some((r) => !r.primary)}
              onClick={() => setPreview(true)}
            >
              معاينة الإسناد قبل الحفظ
            </Button>
          </div>
        </>
      ) : (
        <section aria-label="معاينة الإسناد" className="space-y-3">
          <h4 className="font-bold">معاينة الإسناد — {plan.length} متطلب</h4>
          <p className="text-sm text-muted-foreground">
            سيستبدل هذا الاختيار إسناد المتطلبات المختارة فقط؛ الشواهد والحالات والمواعيد لا تتغير.
          </p>
          {plan.map((row) => (
            <div key={row.req_id} className="rounded-lg border border-border p-3 text-sm">
              <b className="block">{snapshot.reqs.find((r) => r.id === row.req_id)?.title}</b>
              <p>المسؤول الأساسي: {name(row.primary)}</p>
              <p>المساعدون: {row.helpers.length ? row.helpers.map(name).join("، ") : "لا يوجد"}</p>
              {row.expected.length > 0 && (
                <p className="text-xs text-destructive">سيُحدّث الإسناد الحالي لهذا المتطلب.</p>
              )}
            </div>
          ))}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setPreview(false)}>
              العودة للتعديل
            </Button>
            <Button disabled={busy} onClick={() => void save()}>
              {busy ? "جارٍ الحفظ…" : "تأكيد وحفظ الإسناد"}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
