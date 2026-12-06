import { describe, expect, it } from 'vitest';
import { subjectTimetable } from './subject-timetable';
const cards = ['s1','s2','s3'].map((section_id, i) => ({ id: `c${i}`, section_id, subject_id: 'pe', weekly: 3, tt_teacher_id: null, room_id: null, class_group_id: null, consecutive: 1 }));
const options = { days: [0,1,2], maxDaily: 2, capacity: 2, firstPeriod: 1, afterBreak: [4], avoidFirst: false, avoidAfterBreak: false };
describe('جدول المادة', () => {
  it('يرصد تجاوز ثلاثة فصول لسعة فصلين', () => {
    const result = subjectTimetable(cards, cards.map((c) => ({ card_id: c.id, day: 0, period: 2 })), 'pe', options);
    expect(result.overCapacity).toHaveLength(1); expect(result.cells.get('0|2')?.sections).toHaveLength(3);
  });
  it('يرصد أكثر من حصتين يوميًا للفصل', () => {
    const result = subjectTimetable(cards, [1,2,3].map((period) => ({ card_id: 'c0', day: 0, period })), 'pe', options);
    expect(result.violations).toEqual([{ sectionId:'s1', day:0, count:3 }]);
  });
  it('لا يحذر من الأولى أو بعد الفسحة إلا عند تفعيلها', () => {
    const slots = [1,4].map((period) => ({card_id:'c0',day:0,period}));
    expect(subjectTimetable(cards,slots,'pe',options).undesirable).toHaveLength(0);
    expect(subjectTimetable(cards,slots,'pe',{...options,avoidFirst:true,avoidAfterBreak:true}).undesirable).toHaveLength(2);
  });
  it('يحسب الإجمالي والأيام المزدحمة من المادة المختارة فقط', () => {
    const slots = [{card_id:'c0',day:1,period:1},{card_id:'c1',day:1,period:2},{card_id:'other',day:0,period:1}];
    const result=subjectTimetable(cards,slots,'pe',options);expect(result.total).toBe(2);expect(result.busiest).toEqual([1]);
  });
});