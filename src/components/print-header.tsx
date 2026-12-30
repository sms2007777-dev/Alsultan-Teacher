import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import moeLogo from "@/assets/moe-official-logo.png";

/**
 * ترويسة الطباعة الرسمية: شعار الوزارة يمينًا + فاصل + نص الجهة يسارًا، ثم العنوان وخط فاصل.
 * الإدارة واسم المدرسة قابلان للكتابة ويُحفظان في قاعدة البيانات (نسخة احتياطية على الجهاز) فتظهر من أي جهاز.
 */
type Fields = { dept: string; school: string };
const KEY = "sultan-print-header-v1";
const EMPTY: Fields = { dept: "بالمنطقة الشرقية", school: "مدرسة طارق بن زياد" };

export function PrintHeader({ title, sub }: { title?: string | undefined; sub?: string | undefined }) {
  const [f, setF] = useState<Fields>(EMPTY);
  // التحرير للإدارة فقط؛ غيرها يرى الترويسة نصًا ثابتًا ولا يكتب في القاعدة أو الجهاز
  const [canEdit, setCanEdit] = useState(false);
  useEffect(() => {
    void (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data } = await supabase.rpc("has_role", { _user_id: u.user.id, _role: "admin" });
      setCanEdit(Boolean(data));
    })();
  }, []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    let local: Partial<Fields> = {};
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) local = JSON.parse(raw) as Partial<Fields>;
    } catch {
      /* ignore */
    }
    setF({ dept: local.dept?.trim() || EMPTY.dept, school: local.school?.trim() || EMPTY.school });
    void supabase
      .from("school_profile")
      .select("print_dept,print_school")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data }) => {
        if (!data) return;
        const d = data.print_dept?.trim(), sc = data.print_school?.trim();
        if (d || sc) setF((cur) => ({ dept: d || cur.dept, school: sc || cur.school }));
      });
  }, []);
  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = { ...f, [k]: e.target.value };
    setF(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void supabase.from("school_profile").update({ print_dept: next.dept, print_school: next.school }).eq("id", 1).then(() => undefined);
    }, 800);
  };

  return (
    <>
      <style>{`
        .ph-wrap{background:var(--print-paper);color:var(--royal-700);-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .ph-row{display:flex;align-items:center;justify-content:center;gap:20px;padding:4px 0 8px;direction:rtl}
        .ph-side{font-size:10pt;line-height:1.75;font-weight:800;color:var(--royal-700);text-align:right;min-width:0;direction:rtl}
        .ph-line{display:flex;align-items:baseline;gap:4px;white-space:nowrap}
        .ph-div{width:1.5px;align-self:stretch;background:var(--royal-100);min-height:82px}
        .ph-in{flex:1 1 auto;min-width:70px;width:100%;font:inherit;color:inherit;background:var(--royal-50);border:none;border-bottom:1px dashed var(--royal-700);padding:0 3px;outline:none;direction:rtl}
        .ph-in.sm{font-weight:500;min-width:80px;width:110px;text-align:center}
        .ph-in:focus{background:var(--royal-100)}
        .ph-in::placeholder{color:var(--text-3);opacity:1}
        .ph-logo{height:92px;width:auto;max-width:190px;object-fit:contain;image-rendering:auto;flex-shrink:0}
        .ph-title{text-align:center;font-size:15pt;font-weight:800;color:var(--royal-700);margin:6px 0 4px}
        .ph-sub{text-align:center;font-size:9.5pt;margin:0 0 4px;color:var(--print-rule)}
        .ph-dates{display:flex;justify-content:center;gap:18px;font-size:8.5pt;color:var(--print-rule);margin:0 0 4px}
        .ph-dates .ph-line{gap:4px}
        .ph-rule{height:0;border-top:1.5px solid var(--royal-100);margin:4px 0 10px}
        .ph-hint{font-size:8pt;color:var(--print-rule);text-align:center;margin:-6px 0 6px}
        @media print{
          .ph-in{background:transparent !important;border:none !important}
          .ph-hint{display:none !important}
        }
        @media (max-width:640px){
          .ph-side{font-size:8pt}
          .ph-row{gap:12px}
          .ph-logo{height:72px;max-width:140px}
          .ph-title{font-size:12pt}
          .ph-dates{font-size:7.5pt;flex-wrap:wrap;gap:8px}
        }
      `}</style>
      <div className="ph-wrap">
        <div className="ph-row">
          <img className="ph-logo" src={moeLogo} alt="شعار وزارة التعليم" />
          <span className="ph-div" />
          <div className="ph-side">
            <div className="ph-line">المملكة العربية السعودية</div>
            <div className="ph-line">وزارة التعليم</div>
            <div className="ph-line">
              <span>الإدارة العامة للتعليم</span>
              {canEdit ? <input className="ph-in" value={f.dept} onChange={set("dept")} placeholder="بالمنطقة ……" aria-label="الإدارة العامة للتعليم" /> : <span>{f.dept}</span>}
            </div>
            <div className="ph-line">
              {canEdit ? <input className="ph-in" value={f.school} onChange={set("school")} placeholder="اسم المدرسة ……" aria-label="اسم المدرسة" /> : <span>{f.school}</span>}
            </div>
          </div>
        </div>
        {title && <h2 className="ph-title">{title}</h2>}
        {sub && <p className="ph-sub">{sub}</p>}
        <div className="ph-rule" />
        {canEdit && <p className="ph-hint">اضغط على الحقول المظللة لتغيير اسم المدرسة والإدارة — تُحفظ تلقائيًا ولا يظهر التظليل في الطباعة</p>}
      </div>
    </>
  );
}
