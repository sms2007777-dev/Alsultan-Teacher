import moeLogo from "@/assets/moe-official-logo.png";

/**
 * ترويسة طباعة موحّدة (تُملأ يدويًا بعد الطباعة):
 * يمين: وزارة التعليم / الإدارة العامة للتعليم … / مدرسة …
 * المنتصف: شعار وزارة التعليم
 * اليسار: حقلا التاريخ الهجري والميلادي للتعبئة اليدوية
 */
export function PrintHeader({ title, sub }: { title?: string; sub?: string }) {
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, borderBottom: "2px solid #000", paddingBottom: 6, marginBottom: 8 }}>
        <div style={{ fontSize: "9.5pt", lineHeight: 1.9, fontWeight: 600 }}>
          وزارة التعليم
          <br />
          الإدارة العامة للتعليم ……………………
          <br />
          مدرسة …………………………………
        </div>
        <img src={moeLogo} alt="شعار وزارة التعليم" style={{ height: 54, width: "auto", maxWidth: 92, objectFit: "contain", flexShrink: 0 }} />
        <div style={{ fontSize: "9pt", lineHeight: 1.9, textAlign: "left", whiteSpace: "nowrap" }}>
          التاريخ الهجري: …… / …… / ………… هـ
          <br />
          التاريخ الميلادي: …… / …… / ………… م
        </div>
      </div>
      {title && <h2 style={{ textAlign: "center", fontSize: "14pt", fontWeight: 700, margin: "4px 0 6px" }}>{title}</h2>}
      {sub && <p style={{ textAlign: "center", fontSize: "9.5pt", margin: "0 0 8px" }}>{sub}</p>}
    </>
  );
}
