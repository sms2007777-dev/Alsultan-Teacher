import { z } from 'zod';
import { normalizeWhatsAppPhone } from './communication';
import { gradeRank } from './grade-order';
import type { Database } from '@/integrations/supabase/types';
export const REGISTRATION_STATES = { received:'مستلم', missing:'ناقص مرفقات', ready:'مكتمل وجاهز', noor:'سُجّل في نور' } as const;
export const REGISTRATION_FILES = { identity:'الهوية / سجل الأسرة', birth:'شهادة الميلاد', vaccination:'كرت التطعيمات', photo:'صورة شخصية', academic:'الشهادة / السجل الأكاديمي', transfer:'إشعار النقل', residency:'الإقامة / الجواز / رقم الحدود', other:'مرفق إضافي' } as const;
export type FileKind = keyof typeof REGISTRATION_FILES;
export type Registration = Database['public']['Tables']['student_registrations']['Row'];
const text = (max=200) => z.string().trim().max(max);
export const registrationDetails = z.object({nationality:text(80).min(2,'أدخل الجنسية'),birth_date:text(10).regex(/^\d{4}-\d{2}-\d{2}$/,'أدخل تاريخ الميلاد').refine(v=>!isNaN(Date.parse(v))&&v<=new Date().toISOString().slice(0,10),'تاريخ الميلاد غير صالح'),birth_place:text().min(2),previous_school:text(),guardian_identity:text(20).regex(/^\d{5,20}$/,'تحقق من هوية ولي الأمر'),relationship:text(80).min(2),second_phone:text(40).refine(v=>!v||!!normalizeWhatsAppPhone(v),'رقم الجوال الإضافي غير صحيح'),national_address:text(1000).min(5),health_notes:text(2000),transport:text(100)});
export const registrationInput=z.object({student_name:text().refine(v=>v.split(/\s+/).length>=4,'أدخل الاسم الرباعي'),identity_type:z.enum(['national','residency','border']),identity_number:text(20).regex(/^\d{5,20}$/,'أدخل رقم الهوية أو الإقامة أو الحدود بالأرقام'),admission_type:z.enum(['new','transfer']),grade:z.enum(['أول','ثاني','ثالث','رابع','خامس','سادس']),guardian_name:text().min(2),phone:text(40).transform(v=>normalizeWhatsAppPhone(v)??'').refine(v=>/^9665\d{8}$/.test(v),'أدخل رقم جوال سعودي صحيحًا'),details:registrationDetails}).superRefine((v,c)=>{if(v.admission_type==='transfer'&&!v.details.previous_school)c.addIssue({code:'custom',path:['details','previous_school'],message:'أدخل المدرسة السابقة للطالب المنقول'});});
export type RegistrationInput=z.infer<typeof registrationInput>;
export type RegistrationAttachment={kind:FileKind;path:string;name:string;mime:'application/pdf'|'image/jpeg'|'image/png';size:number};
export const attachmentSchema=z.object({kind:z.enum(['identity','birth','vaccination','photo','academic','transfer','residency','other']),path:z.string().max(200),name:text(200).min(1),mime:z.enum(['application/pdf','image/jpeg','image/png']),size:z.number().int().positive().max(5*1024*1024)});
export function publicRegistrationAttachmentsValid(id:string,files:RegistrationAttachment[]):boolean {
 const kinds=new Set<string>(),paths=new Set<string>();
 return files.every(file=>{
  const ext=file.mime==='application/pdf'?'pdf':file.mime==='image/png'?'png':'jpg';
  if(file.path!==`${id}/${file.kind}.${ext}`||kinds.has(file.kind)||paths.has(file.path))return false;
  kinds.add(file.kind);paths.add(file.path);return true;
 });
}
export function registrationAttachments(row:Pick<Registration,'attachments'>):RegistrationAttachment[]{const parsed=z.array(attachmentSchema).safeParse(row.attachments);return parsed.success?parsed.data:[];}
export function requiredRegistrationFiles(v:{admission_type:string;identity_type:string;grade:string;details:unknown}):FileKind[]{const d=v.details as Partial<RegistrationInput['details']>;const keys:FileKind[]=['identity'];if(v.admission_type==='new'&&gradeRank(v.grade)===1)keys.push('birth','vaccination','photo');if(v.admission_type==='transfer')keys.push('academic','transfer');if(!['سعودي','سعودية','السعودية'].includes(d?.nationality??''))keys.push('residency');return keys;}
export function registrationMissing(row:Registration){const present=new Set(registrationAttachments(row).map(f=>f.kind));return requiredRegistrationFiles(row).filter(k=>!present.has(k));}
export function registrationOverdue(row:Pick<Registration,'status'|'due_date'>,today=new Date().toISOString().slice(0,10)){return row.status!=='noor'&&!!row.due_date&&row.due_date<today;}
export function registrationExport(rows:Registration[]){return rows.map(r=>{const d=r.details as Partial<RegistrationInput['details']>;return {'العام الدراسي':r.academic_year,'اسم الطالب الرباعي':r.student_name,'نوع الهوية':r.identity_type==='border'?'رقم الحدود':r.identity_type==='residency'?'إقامة':'هوية وطنية','رقم الهوية أو الإقامة أو الحدود':r.identity_number,'الجنسية':d.nationality??'','تاريخ الميلاد':d.birth_date??'','مكان الميلاد':d.birth_place??'','الصف المطلوب':r.grade,'نوع التسجيل':r.admission_type==='transfer'?'منقول':'جديد','المدرسة السابقة':d.previous_school??'','اسم ولي الأمر':r.guardian_name,'هوية ولي الأمر':d.guardian_identity??'','صلة القرابة':d.relationship??'','الجوال':r.phone,'جوال إضافي':d.second_phone??'','العنوان الوطني':d.national_address??'','الملاحظات الصحية':d.health_notes??'','طريقة النقل':d.transport??'','حالة الملف':REGISTRATION_STATES[r.status as keyof typeof REGISTRATION_STATES],'مرجع التسجيل في نور':r.noor_reference,'النواقص':registrationMissing(r).map(k=>REGISTRATION_FILES[k]).join('، ')};});}
export const emptyRegistration:RegistrationInput={student_name:'',identity_type:'national',identity_number:'',admission_type:'new',grade:'أول',guardian_name:'',phone:'',details:{nationality:'سعودي',birth_date:'',birth_place:'',previous_school:'',guardian_identity:'',relationship:'الأب',second_phone:'',national_address:'',health_notes:'',transport:''}};
