import { useEffect, useState } from "react";
import moeLogo from "@/assets/moe-official-logo.png";

/**
 * ترويسة الطباعة الرسمية (قالب وزارة التعليم): نص الجهة يمينًا + فاصل + الشعار، ثم العنوان وخط فاصل.
 * الإدارة واسم المدرسة والتاريخان قابلة للكتابة وتُحفظ على الجهاز لكل نماذج الطباعة.
 */
type Fields = { dept: string; school: string; hijri: string; greg: string };
const KEY = "sultan-print-header-v1";
const EMPTY: Fields = { dept: "", school: "", hijri: "", greg: "" };

export function PrintHeader({ title, sub }: { title?: string; sub?: string }) {
  const [f, setF] = useState<Fields>(EMPTY);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setF({ ...EMPTY, ...JSON.parse(raw) });
    } catch {
      /* ignore */
    }
  }, []);
  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = { ...f, [k]: e.target.value };
    setF(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  return (
    <>
      <style>{`
        .ph-wrap{background:#fff;color:#1f4e6b;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .ph-row{display:flex;align-items:center;justify-content:center;gap:16px;padding:4px 0 6px;direction:rtl}
        .ph-side{font-size:10pt;line-height:1.75;font-weight:800;color:#1f4e6b;text-align:right;min-width:0}
        .ph-line{display:flex;align-items:baseline;gap:4px;white-space:nowrap}
        .ph-div{width:1.5px;align-self:stretch;background:#9fb9c8;min-height:58px}
        .ph-in{flex:1 1 auto;min-width:70px;width:100%;font:inherit;color:inherit;background:#fffbea;border:none;border-bottom:1px dashed #b08d2e;padding:0 3px;outline:none;direction:rtl}
        .ph-in.sm{font-weight:500;min-width:80px;width:110px;text-align:center}
        .ph-in:focus{background:#fff3c4}
        .ph-in::placeholder{color:#7a8a96;opacity:1}
        .ph-logo{height:66px;width:auto;max-width:150px;object-fit:contain;image-rendering:auto;flex-shrink:0}
        .ph-title{text-align:center;font-size:15pt;font-weight:800;color:#1f4e6b;margin:6px 0 4px}
        .ph-sub{text-align:center;font-size:9.5pt;margin:0 0 4px;color:#33566d}
        .ph-dates{display:flex;justify-content:center;gap:18px;font-size:8.5pt;color:#33566d;margin:0 0 4px}
        .ph-dates .ph-line{gap:4px}
        .ph-rule{height:0;border-top:1.5px solid #a9c7d6;margin:4px 0 10px}
        .ph-hint{font-size:8pt;color:#8a6d1f;text-align:center;margin:-6px 0 6px}
        @media print{
          .ph-in{background:transparent !important;border:none !important}
          .ph-hint{display:none !important}
        }
        @media (max-width:640px){
          .ph-side{font-size:8pt}
          .ph-logo{height:48px;max-width:105px}
          .ph-title{font-size:12pt}
          .ph-dates{font-size:7.5pt;flex-wrap:wrap;gap:8px}
        }
      `}</style>
      <div className="ph-wrap">
        <div className="ph-row">
          <div className="ph-side">
            <div className="ph-line">المملكة العربية السعودية</div>
            <div className="ph-line">وزارة التعليم</div>
            <div className="ph-line">
              <span>الإدارة العامة للتعليم</span>
              <input className="ph-in" value={f.dept} onChange={set("dept")} placeholder="بالمنطقة ……" aria-label="الإدارة العامة للتعليم" />
            </div>
            <div className="ph-line">
              <input className="ph-in" value={f.school} onChange={set("school")} placeholder="اسم المدرسة ……" aria-label="اسم المدرسة" />
            </div>
          </div>
          <span className="ph-div" />
          <img className="ph-logo" src={moeLogo} alt="شعار وزارة التعليم" />
        </div>
        {title && <h2 className="ph-title">{title}</h2>}
        {sub && <p className="ph-sub">{sub}</p>}
        <div className="ph-dates">
          <div className="ph-line"><span>التاريخ:</span><input className="ph-in sm" value={f.hijri} onChange={set("hijri")} placeholder="…/…/… هـ" aria-label="التاريخ الهجري" /></div>
          <div className="ph-line"><span>الموافق:</span><input className="ph-in sm" value={f.greg} onChange={set("greg")} placeholder="…/…/… م" aria-label="التاريخ الميلادي" /></div>
        </div>
        <div className="ph-rule" />
        <p className="ph-hint">اضغط على الحقول المظللة لتغيير اسم المدرسة والإدارة والتاريخ — تُحفظ تلقائيًا ولا يظهر التظليل في الطباعة</p>
      </div>
    </>
  );
}
