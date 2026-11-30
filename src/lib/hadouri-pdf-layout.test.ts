import { describe, expect, it } from 'vitest';
import { hadouriPageLines, type HadouriPdfCell } from './hadouri-pdf-layout';
import { draftFromLine } from './hadouri';

const cell = (text: string, x: number, y: number, width = 20): HadouriPdfCell => ({ text, x, y, width });
const header = [cell('رقم الھویة', 300, 500), cell('حضور', 240, 500), cell('تأخر', 190, 500), cell('إنصراف', 90, 500)];
const person = { id: 'teacher-test', full_name: 'اسم تجريبي', staff: false, role: 'معلم', national_id: '1234567890' };

describe('Hadouri PDF columns', () => {
  it('uses 07:00 arrival, not 00:15 lateness or 12:50 departure', () => {
    const lines = hadouriPageLines([...header, cell('1234567890', 300, 480), cell('7:00', 240, 480), cell('00:15', 190, 480), cell('12:50', 90, 480)], 1);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.arrival).toBe('07:00');
    const line = lines[0];
    if (!line) throw new Error('missing employee');
    const draft = draftFromLine(line.source, line.page, 0, [person], line.arrival);
    expect(draft.personKey).toBe('teacher:teacher-test');
    expect(draft.status).toBe('present');
    expect(draft.reviewed).toBe(false);
  });
  it('reassembles individually positioned absence glyphs', () => {
    const lines = hadouriPageLines([...header, cell('1234567890', 300, 480), cell('ب', 10, 480, 5), cell('ا', 15, 480, 3), cell('ی', 18, 480, 4), cell('غ', 22, 480, 5)], 1);
    const line = lines[0];
    if (!line) throw new Error('missing employee');
    expect(draftFromLine(line.source, 1, 0, [person], line.arrival).status).toBe('absent');
  });
  it('does not turn a departure-only stamp into attendance', () => {
    const lines = hadouriPageLines([...header, cell('1234567890', 300, 480), cell('12:50', 90, 480)], 1);
    const line = lines[0];
    if (!line) throw new Error('missing employee');
    expect(draftFromLine(line.source, 1, 0, [person], line.arrival).status).toBe('');
  });
  it('keeps unknown layouts ambiguous instead of guessing the arrival', () => {
    const lines = hadouriPageLines([cell('1234567890', 300, 480), cell('07:00', 240, 480), cell('00:15', 190, 480)], 1);
    expect(lines[0]?.arrival).toBeUndefined();
  });
});