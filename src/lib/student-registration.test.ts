import {describe,it,expect} from 'vitest';
import {requiredRegistrationFiles,registrationInput,emptyRegistration,registrationOverdue} from './student-registration';
describe('قواعد تسجيل الطلاب',()=>{
it('أول ابتدائي يحتاج المرفقات الأربعة',()=>expect(requiredRegistrationFiles({...emptyRegistration})).toEqual(['identity','birth','vaccination','photo']));
it('المنقول يحتاج السجل وإشعار النقل',()=>expect(requiredRegistrationFiles({...emptyRegistration,admission_type:'transfer',grade:'خامس'})).toEqual(['identity','academic','transfer']));
it('غير السعودي يحتاج وثيقة الإقامة أو الجواز أو الحدود',()=>expect(requiredRegistrationFiles({...emptyRegistration,identity_type:'border',details:{...emptyRegistration.details,nationality:'يمني'}})).toContain('residency'));
it('يقبل رقم الحدود دون رقم هوية أو إقامة',()=>{const v={...emptyRegistration,student_name:'طالب تجريبي اسم رباعي',identity_type:'border',identity_number:'1234567890',guardian_name:'ولي أمر',phone:'0500000000',details:{...emptyRegistration.details,nationality:'يمني',birth_date:'2019-01-01',birth_place:'الرياض',guardian_identity:'1234567890',national_address:'عنوان وطني'}};expect(registrationInput.safeParse(v).success).toBe(true);});
it('لا يقبل طلب منقول دون المدرسة السابقة',()=>expect(registrationInput.safeParse({...emptyRegistration,admission_type:'transfer'}).success).toBe(false));
it('المؤرشف في نور لا يُحسب متأخرًا',()=>expect(registrationOverdue({status:'noor',due_date:'2026-01-01'},'2026-12-11')).toBe(false));
it('تأخر الملف بعد الموعد فقط',()=>{expect(registrationOverdue({status:'received',due_date:'2026-12-10'},'2026-12-11')).toBe(true);expect(registrationOverdue({status:'received',due_date:'2026-12-11'},'2026-12-11')).toBe(false);});
});
