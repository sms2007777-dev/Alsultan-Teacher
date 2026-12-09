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
    expect(lines[0]?.departure).toBe('12:50');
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

  it('reads the daily attendance report: arrival column, wrapped names and the unregistered list as absent', () => {
    const daily = [
      cell('تقرير الحضور اليومي/قائمة الحضور', 226, 736, 143),
      cell('الرقم', 467, 713), cell('الإسم', 397, 713), cell('السجل المدني', 314, 713, 35), cell('توقيت الحضور', 245, 713, 39), cell('توقيت الإنصراف', 173, 713, 43), cell('عدد الساعات', 108, 713, 34),
      cell('اسم', 393, 640), cell('1', 471, 636, 4), cell('1234567890', 312, 636, 44), cell('07:09 AM', 247, 636, 34), cell('تجريبي', 393, 632),
      cell('تقرير الحضور اليومي/الغير مسجلين', 227, 343, 141),
      cell('الرقم', 431, 320), cell('الموظفين غير المسجلين', 267, 320, 62), cell('السجل المدني', 142, 320, 35),
      cell('1', 435, 307, 4), cell('أحمد علي محمد', 278, 307, 40), cell('1111111111', 137, 307, 44),
    ];
    const lines = hadouriPageLines(daily, 1);
    expect(lines).toHaveLength(2);
    expect(lines[0]?.arrival).toBe('07:09');
    expect(lines[0]?.source).toContain('اسم تجريبي');
    expect(lines[1]?.absent).toBe(true);
    const absentee = { ...person, id: 'absent', full_name: 'أحمد علي محمد', national_id: '1111111111' };
    const drafts = lines.map((l, i) => draftFromLine(l.source, 1, i, [person, absentee], l.arrival, l.absent));
    expect(drafts.map(d => [d.personKey, d.status, d.arrival])).toEqual([['teacher:teacher-test', 'present', '07:09'], ['teacher:absent', 'absent', '']]);
  });
});

it('extracts dated next-day departure from its own column', () => {
  const lines = hadouriPageLines([...header, cell('1234567890', 300, 480), cell('07:00', 240, 480), cell('2026-12-09 00:15', 65, 480, 55)], 1);
  expect(lines[0]?.arrival).toBe('07:00');
  expect(lines[0]?.departure).toBe('2026-12-09 00:15');
});

it('extracts a separate departure date column', () => {
  const lines = hadouriPageLines([...header, cell('تاريخ الانصراف', 20, 500), cell('1234567890', 300, 480), cell('07:00', 240, 480), cell('00:15', 90, 480), cell('2026-12-09', 15, 480, 35)], 1);
  expect(lines[0]?.departure).toBe('00:15 2026-12-09');
});
