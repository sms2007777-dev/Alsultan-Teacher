import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
const access = z.object({ test: z.string().uuid(), code: z.string().trim().min(16).max(64).regex(/^[a-fA-F0-9]+$/) });
export const getDiagnosticStudentTest = createServerFn({ method: 'POST' }).inputValidator((d) => access.parse(d)).handler(async ({ data }) => {
 setResponseHeader('Cache-Control','no-store');
 const { readStudentTest } = await import('./diagnostic-delivery.server');
 return readStudentTest(data.test,data.code);
});
export const submitDiagnosticStudent = createServerFn({ method: 'POST' }).inputValidator((d) => access.extend({ answers: z.record(z.string().uuid(), z.union([z.number().int().min(0).max(4),z.string().max(4000),z.null()])) }).parse(d)).handler(async ({ data }) => {
 setResponseHeader('Cache-Control','no-store');
 const { submitStudentTest } = await import('./diagnostic-delivery.server');
 return submitStudentTest(data.test,data.code,data.answers);
});
export const createDiagnosticStudentCodes = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((d) => z.object({ test:z.string().uuid(),students:z.array(z.string().uuid()).min(1).max(500) }).parse(d)).handler(async ({ data,context }) => {
 const { data: detail,error }=await context.supabase.rpc('diagnostic_application_detail',{_test:data.test});
 if(error || !detail) throw new Error('لا يحق لك فتح الاختبار');
 const { applicationDetail }=await import('./diagnostic-delivery');
 const parsed=applicationDetail.parse(detail);
 const own=new Set(parsed.students.map((s)=>s.id));
 if(data.students.some((id)=>!own.has(id))) throw new Error('الطلاب ليسوا ضمن فصولك');
 const { hashCode, generateCode }=await import('./diagnostic-delivery.server');
 const rows:{id:string;code:string}[]=[];
 for(const id of [...new Set(data.students)]) {
  const code=generateCode();const hash=await hashCode(code);
  const result=await context.supabase.rpc('set_diagnostic_student_token',{_test:data.test,_student:id,_hash:hash});
  if(result.error) throw new Error('تعذر إنشاء أرقام المشاركة؛ أعد المحاولة');
  rows.push({id,code});
 }
 return rows;
});
