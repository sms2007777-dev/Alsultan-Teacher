import { describe, expect, it } from 'vitest';
import { cleanQuestionPixels } from './omr-question-image';
import { essayBlock, essayHeight, essayImageHeight, essayIssues, paginateEssays, ESSAY, type EssayItem } from './omr-layout';
const q: EssayItem = { id: 'photo', number: 2, text: '', points: 5, subject: 'علوم', lines: 5, image: { path: 'image.png', width: 1600, height: 600 } };
describe('صورة السؤال المقالي', () => {
  it('تنقي الخلفية دون حذف الرصاص أو تغيير ترتيب التفاصيل', () => {
    const source = new Uint8ClampedArray([0,0,0,255, 120,120,120,255, 210,210,210,255, 245,245,245,255]);
    const result = cleanQuestionPixels(source);
    expect(Array.from(result)).toEqual([0,0,0,255,123,123,123,255,222,222,222,255,255,255,255,255]);
    expect(source[4]).toBe(120);
  });
  it('يسمح بالسؤال المصور دون نص إضافي مع بقاء رقم السؤال والدرجة', () => {
    expect(essayIssues([q])).toEqual([]);
    expect(essayIssues([{ ...q, image: { ...q.image!, path: '' } }])).toContain('السؤال 2: النص فارغ');
  });
  it('يحجز الصورة بين عنوان السؤال وأسطر الإجابة دون تمديدها', () => {
    const b = essayBlock(q, ESSAY.top, 0);
    expect(essayImageHeight(q)).toBe(62.25);
    expect(b.linesTop - b.imageTop).toBe(66.25);
    expect(essayImageHeight({ ...q, image: { ...q.image!, height: 3000 } })).toBe(65);
  });
  it('ينقل السؤال المصور كاملًا إلى بداية الصفحة التالية', () => {
    const pages = paginateEssays([q, { ...q, id: 'next', number: 3 }]);
    expect(pages).toHaveLength(2);
    expect(pages[1]!.items[0]!.y).toBe(ESSAY.top);
    expect(pages[1]!.items[0]!.linesTop).toBe(pages[0]!.items[0]!.linesTop);
    expect(pages[1]!.items[0]!.y + essayHeight(q)).toBeLessThan(ESSAY.bottom);
  });
  it('يمنع قص صورة السؤال وأسطر الإجابة عند تجاوز الصفحة', () => {
    expect(essayIssues([{ ...q, lines: 20 }]).join(' ')).toContain('قلّل أسطر الإجابة');
  });
});