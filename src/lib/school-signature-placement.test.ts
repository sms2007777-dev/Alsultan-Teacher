import { describe, expect, it } from 'vitest';
import { isPrincipalSignatureLabel } from './school-signature-placement';
describe('موضع توقيع المدير', () => {
  it('يقبل الصفة أو الصفة مع الاسم أو خانة الاعتماد الموجودة', () => {
    for (const label of ['مدير المدرسة', 'مدير المدرسة: عبدالحكيم الأحمري', 'مدير المدرسة / عبدالحكيم الأحمري', 'يعتمد، مدير المدرسة', 'يعتمد مدير المدرسة :', 'اسم مدير المدرسة', 'مدير: ................']) expect(isPrincipalSignatureLabel(label)).toBe(true);
  });
  it('لا يضع التوقيع على المخاطب أو تعليمات التقرير أو أسماء وظائف الآخرين', () => {
    for (const label of ['المكرم / مدير المدرسة', 'على مدير المدرسة إعداد كشوف التصحيح', 'إن مدير المدرسة، بناء على الصلاحيات', 'وكيل المدرسة', 'رأي مدير المدرسة', 'خطة مدير المدرسة']) expect(isPrincipalSignatureLabel(label)).toBe(false);
  });
});
