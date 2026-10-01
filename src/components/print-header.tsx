import moeLogo from "@/assets/moe-official-logo.png";

/**
 * ترويسة طباعة موحّدة (تُملأ يدويًا بعد الطباعة):
 * يمين: وزارة التعليم (أول سطر) / الإدارة العامة للتعليم … / مدرسة …
 * المنتصف: شعار وزارة التعليم
 * اليسار: حقلا التاريخ الهجري والميلادي للتعبئة اليدوية
 * الأسطر الثلاثة تبقى ظاهرة كاملة على الشاشات الضيقة (الجوال) دون اقتطاع.
 */
export function PrintHeader({ title, sub }: { title?: string; sub?: string }) {
  return (
    <>
      <style>{`
        .ph-row{display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:8px;flex-wrap:wrap;overflow:visible}
        .ph-side{flex:1 1 150px;min-width:0;font-size:9.5pt;line-height:1.9;font-weight:600;overflow-wrap:break-word}
        .ph-dates{flex:1 1 150px;min-width:0;font-size:9pt;line-height:1.9;text-align:left;overflow-wrap:break-word}
        .ph-logo{height:54px;width:auto;max-width:92px;object-fit:contain;flex-shrink:0}
        .ph-title{text-align:center;font-size:14pt;font-weight:700;margin:4px 0 6px}
        .ph-sub{text-align:center;font-size:9.5pt;margin:0 0 8px}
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
          وزارة التعليم
          <br />
          الإدارة العامة للتعليم …………
          <br />
          مدرسة …………………………
        </div>
        <img className="ph-logo" src={moeLogo} alt="شعار وزارة التعليم" />
        <div className="ph-dates">
          التاريخ الهجري: …… / …… / ……… هـ
          <br />
          التاريخ الميلادي: …… / …… / ……… م
        </div>
      </div>
      {title && <h2 className="ph-title">{title}</h2>}
      {sub && <p className="ph-sub">{sub}</p>}
    </>
  );
}
