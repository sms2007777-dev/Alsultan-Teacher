import { useEffect, useState } from "react";
import moeLogo from "@/assets/moe-official-logo.png";

/**
 * ترويسة طباعة موحّدة — الحقول قابلة للكتابة يدويًا مباشرة في معاينة الطباعة:
 * يمين: وزارة التعليم / الإدارة العامة للتعليم … / مدرسة …
 * المنتصف: شعار وزارة التعليم
 * اليسار: التاريخ الهجري والميلادي
 * القيم تُحفظ على الجهاز وتُستعاد في كل نماذج الطباعة. الحقل الفارغ يُطبع نقاطًا للتعبئة بالقلم.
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
        .ph-row{display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:8px;flex-wrap:wrap;overflow:visible}
        .ph-side{flex:1 1 170px;min-width:0;font-size:9.5pt;line-height:1.9;font-weight:600}
        .ph-dates{flex:1 1 170px;min-width:0;font-size:9pt;line-height:1.9;text-align:left}
        .ph-line{display:flex;align-items:baseline;gap:4px;white-space:nowrap}
        .ph-dates .ph-line{justify-content:flex-end}
        .ph-in{flex:1 1 auto;min-width:60px;width:100%;font:inherit;color:inherit;background:#fffbea;border:none;border-bottom:1px dashed #b08d2e;padding:0 3px;outline:none;direction:rtl}
        .ph-in:focus{background:#fff3c4;border-bottom-color:#1e3a8a}
        .ph-in::placeholder{color:#555;opacity:1}
        .ph-logo{height:54px;width:auto;max-width:92px;object-fit:contain;flex-shrink:0}
        .ph-title{text-align:center;font-size:14pt;font-weight:700;margin:4px 0 6px}
        .ph-sub{text-align:center;font-size:9.5pt;margin:0 0 8px}
        .ph-hint{font-size:8pt;color:#8a6d1f;text-align:center;margin:-4px 0 6px}
        @media print{
          .ph-in{background:transparent !important;border:none !important}
          .ph-hint{display:none !important}
        }
        @media (max-width:640px){
          .ph-side{font-size:8pt;line-height:1.8}
          .ph-dates{font-size:7.5pt;line-height:1.8}
          .ph-logo{height:42px;max-width:70px}
          .ph-title{font-size:11pt}
          .ph-sub{font-size:8pt}
        }
      `}</style>
      <div className="ph-row">
        <div className="ph-side">
          <div className="ph-line">وزارة التعليم</div>
          <div className="ph-line">
            <span>الإدارة العامة للتعليم</span>
            <input className="ph-in" value={f.dept} onChange={set("dept")} placeholder="…………………" aria-label="الإدارة العامة للتعليم" />
          </div>
          <div className="ph-line">
            <span>مدرسة</span>
            <input className="ph-in" value={f.school} onChange={set("school")} placeholder="……………………………" aria-label="اسم المدرسة" />
          </div>
        </div>
        <img className="ph-logo" src={moeLogo} alt="شعار وزارة التعليم" />
        <div className="ph-dates">
          <div className="ph-line">
            <span>التاريخ الهجري:</span>
            <input className="ph-in" value={f.hijri} onChange={set("hijri")} placeholder="…… / …… / ……… هـ" aria-label="التاريخ الهجري" />
          </div>
          <div className="ph-line">
            <span>التاريخ الميلادي:</span>
            <input className="ph-in" value={f.greg} onChange={set("greg")} placeholder="…… / …… / ……… م" aria-label="التاريخ الميلادي" />
          </div>
        </div>
      </div>
      <p className="ph-hint">اضغط على الحقول المظللة لكتابة بيانات الترويسة — تُحفظ تلقائيًا ولا يظهر التظليل في الطباعة</p>
      {title && <h2 className="ph-title">{title}</h2>}
      {sub && <p className="ph-sub">{sub}</p>}
    </>
  );
}
