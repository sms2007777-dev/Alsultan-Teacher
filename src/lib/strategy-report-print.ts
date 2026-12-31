type ReportInput = {
  strategy: { name: string; category: string; purpose: string; steps: string[] };
  lesson: string; grade: string; section: string; date: string; notes: string;
  images: Array<{ name: string; url: string }>;
  dept: string; school: string; logo: string; origin: string;
};
const esc = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));

/** One isolated document for browser preview, desktop printing and same-page mobile printing. */
export function strategyReportHtml(input: ReportInput) {
  const { strategy, images } = input;
  const list = (title: string, items: string[]) => `<section class="sr-section"><h2>${title}</h2><ol>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ol></section>`;
  const header = (subtitle: string) => `<header class="sr-header"><img src="${esc(input.logo)}" alt="شعار وزارة التعليم"><div><b>المملكة العربية السعودية</b><br>وزارة التعليم<br>الإدارة العامة للتعليم ${esc(input.dept)}<br>${esc(input.school)}</div></header><div class="sr-title"><span>تقرير تنفيذ استراتيجية تعليمية</span><h1>${esc(strategy.name)}</h1><p>${subtitle}</p></div>`;
  const total = 2 + Math.ceil(images.length / 4);
  const page = (content: string, number: number) => `<article class="sr-page">${content}<footer class="sr-footer"><span>منصة السلطان المدرسية</span><span>${number.toLocaleString('ar-SA')} / ${total.toLocaleString('ar-SA')}</span></footer></article>`;
  const first = page(`${header('التعريف والأهداف وخطوات التنفيذ')}
    <table class="sr-meta"><tbody><tr><th>المجال</th><td colspan="3">${esc(strategy.category)}</td></tr><tr><th>الدرس</th><td colspan="3">${esc(input.lesson)}</td></tr><tr><th>الصف</th><td>${esc(input.grade)}</td><th>الشعبة</th><td>${esc(input.section)}</td></tr><tr><th>التاريخ</th><td colspan="3">${esc(input.date)}</td></tr></tbody></table>
    <section class="sr-section"><h2>تعريف الاستراتيجية</h2><p>${esc(strategy.name)}: ${esc(strategy.purpose)} وهي طريقة منظمة يمكن توظيفها لتحقيق نواتج التعلم المحددة في الدرس.</p></section>
    ${list('أهداف الاستراتيجية', ['تحقيق ناتج التعلم المرتبط بموضوع الدرس.', 'تنمية مشاركة المتعلمين والتفاعل الهادف.', 'تعزيز الفهم والتطبيق والتفكير.', 'توفير شواهد تساعد على متابعة تقدم المتعلمين.'])}
    ${list('خطوات التنفيذ', strategy.steps)}`, 1);
  const second = page(`${header('الأدوار والوسائل والأثر التعليمي')}
    <div class="sr-roles"><section class="sr-section"><h2>دور المعلم</h2><p>تهيئة بيئة التعلم، وشرح المهمة ومعايير النجاح، وتنظيم الوقت والأدوار، وتيسير التعلم، وملاحظة الأداء، وتقديم تغذية راجعة دون تقديم الإجابات نيابة عن المتعلمين.</p></section><section class="sr-section"><h2>دور المتعلم</h2><p>المشاركة في المهمة، والتفاعل باحترام، وتوظيف المعرفة والمهارات، وتوضيح التفكير، ومراجعة العمل في ضوء التغذية الراجعة.</p></section></div>
    <section class="sr-section"><h2>الأدوات والوسائل</h2><ul class="sr-tools">${['السبورة أو الشاشة', 'بطاقات وأنشطة مطبوعة', 'مصادر تعلم مناسبة', 'أدوات رقمية عند الحاجة'].map(item => `<li><span class="sr-check"></span>${item}</li>`).join('')}</ul></section>
    <section class="sr-section"><h2>الأثر التعليمي المتوقع</h2><p>زيادة وضوح المفهوم ومشاركة المتعلمين وتحسن قدرتهم على أداء المهمة المستهدفة؛ ويُوثق الأثر الفعلي بعد التنفيذ من خلال شواهد وتقويم المعلم.</p></section>
    <section class="sr-section"><h2>ملاحظات المعلم</h2><p class="sr-notes">${esc(input.notes || 'لم تُضف ملاحظات.')}</p></section>
    <section class="sr-section"><h2>التوثيق المصور</h2><p>${images.length ? 'الصور المرفقة في صفحات التوثيق التالية.' : 'لا توجد صور مرفقة.'}</p></section>
    <div class="sr-sign"><span>إعداد المعلم: ____________________</span><span>التوقيع: ____________________</span></div>`, 2);
  const photoPages: string[] = [];
  for (let offset = 0; offset < images.length; offset += 4) {
    photoPages.push(page(`${header('التوثيق المصور لتنفيذ الاستراتيجية')}<div class="sr-photos">${images.slice(offset, offset + 4).map((image, index) => `<figure><img src="${esc(image.url)}" alt="صورة توثيقية ${offset + index + 1}"><figcaption><b>شاهد ${(offset + index + 1).toLocaleString('ar-SA')}</b><span>${esc(image.name)}</span></figcaption></figure>`).join('')}</div>`, 3 + offset / 4));
  }
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><base href="${esc(input.origin)}/"><title>\u200b</title><style>
    @font-face{font-family:StrategyThmanyah;src:url('/fonts/thmanyahsans-Regular.woff2') format('woff2');font-weight:400}
    @font-face{font-family:StrategyThmanyah;src:url('/fonts/thmanyahsans-Bold.woff2') format('woff2');font-weight:700}
    @page{size:A4 portrait;margin:12mm;@top-left{content:''}@top-center{content:''}@top-right{content:''}@bottom-left{content:''}@bottom-center{content:''}@bottom-right{content:''}}
    .sr-document{--sr-royal:#0B1F5C;--sr-line:#DCE6FF;--sr-soft:#F4F6FB;--sr-text:#0F1B3D;direction:rtl;font-family:StrategyThmanyah,sans-serif;color:var(--sr-text);font-size:10.5pt;line-height:1.65}
    .sr-document *{box-sizing:border-box}
    .sr-page{width:186mm;min-height:270mm;padding:5mm 5mm 3mm;display:flex;flex-direction:column;background:white;break-after:page}
    .sr-page:last-child{break-after:auto}
    .sr-header{display:flex;align-items:center;justify-content:center;gap:8mm;border-bottom:1px solid var(--sr-line);padding-bottom:4mm;break-inside:avoid}
    .sr-header img{width:34mm;height:21mm;object-fit:contain}
    .sr-header div{font-size:9pt;line-height:1.6;border-right:1px solid var(--sr-line);padding-right:7mm;color:var(--sr-royal)}
    .sr-title{text-align:center;padding:4mm 0;break-inside:avoid}.sr-title>span{font-size:10pt;color:var(--sr-royal)}
    .sr-title h1{font-size:21pt;line-height:1.4;margin:1mm 0;color:var(--sr-royal)}.sr-title p{font-size:9pt;margin:0;color:#53617F}
    .sr-meta{border-collapse:collapse;width:100%;margin:1mm 0 3mm;font-size:10pt;table-layout:fixed;break-inside:avoid}.sr-meta th,.sr-meta td{border:1px solid var(--sr-line);padding:2mm 3mm;text-align:right;overflow-wrap:anywhere}.sr-meta th{width:20%;background:var(--sr-soft);color:var(--sr-royal)}
    .sr-section{margin:2.5mm 0;break-inside:avoid}.sr-section h2{font-size:12pt;line-height:1.5;color:var(--sr-royal);margin:0 0 2mm;padding:1.5mm 3mm;border-right:3px solid var(--sr-royal);background:var(--sr-soft);break-after:avoid}
    .sr-section p{margin:0;padding:0 2mm;overflow-wrap:anywhere}.sr-section ol{margin:0;padding:0 8mm 0 2mm}.sr-section li{padding:1mm 0;break-inside:avoid}
    .sr-roles{display:grid;grid-template-columns:1fr 1fr;gap:4mm;break-inside:avoid}.sr-roles .sr-section{border:1px solid var(--sr-line);padding:2mm}
    .sr-tools{display:grid;grid-template-columns:1fr 1fr;gap:1mm 4mm;list-style:none;margin:0;padding:0 2mm}.sr-tools li{display:flex;align-items:center;gap:2mm}.sr-check{width:4mm;height:4mm;border:1px solid #53617F;flex-shrink:0}
    .sr-notes{white-space:pre-wrap}.sr-sign{display:flex;justify-content:space-between;gap:4mm;border-top:1px solid var(--sr-line);padding:4mm 1mm;margin-top:3mm;break-inside:avoid;font-size:10pt}
    .sr-footer{display:flex;justify-content:space-between;border-top:1px solid var(--sr-line);padding-top:2mm;margin-top:auto;font-size:7.5pt;color:#53617F;break-inside:avoid}
    .sr-photos{display:grid;grid-template-columns:1fr 1fr;gap:5mm;margin-top:3mm}.sr-photos figure{margin:0;border:1px solid var(--sr-line);border-radius:2mm;padding:2mm;break-inside:avoid}.sr-photos img{display:block;width:100%;height:70mm;object-fit:contain}.sr-photos figcaption{display:grid;text-align:center;font-size:8pt;line-height:1.4;gap:1mm;padding-top:2mm;overflow-wrap:anywhere}.sr-photos figcaption span{color:#53617F}
    @media screen{body{margin:0;background:#EAEFF8}.sr-document{padding:20mm 0 8mm}.sr-page{margin:0 auto 6mm;box-shadow:0 2px 14px #0B1F5C18}}
    @media print{body{margin:0!important}.sr-document{padding:0}.sr-page{margin:0;box-shadow:none;print-color-adjust:exact}body #sultan-print-footer{display:none!important}}
  </style></head><body><main class="sr-document">${first}${second}${photoPages.join('')}</main></body></html>`;
}
