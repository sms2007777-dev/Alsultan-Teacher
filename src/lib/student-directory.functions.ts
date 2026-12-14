import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { normalizeWhatsAppPhone } from './communication';
import { studentDirectoryInput, type DirectoryStudent } from './student-directory';
import { compareGradeLabels } from './grade-order';
export const getStudentDirectory = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const access=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(access.error || !access.data) throw new Error('إدارة الطلاب متاحة للمدير فقط.');
  const rows:DirectoryStudent[]=[];
  for(let offset=0;;offset+=500){
    const result=await context.supabase.from('communication_contacts').select('id,source_key,student_name,full_name,phone,grade,updated_at').eq('category','parent').neq('student_name','').order('id').range(offset,offset+499);
    if(result.error) throw new Error('تعذر تحميل الطلاب؛ حاول مجددًا.');
    rows.push(...(result.data??[])); if((result.data??[]).length<500) break;
  }
  const classes=await context.supabase.from('classes').select('grade,section').order('grade');
  if(classes.error) throw new Error('تعذر تحميل الفصول.');
  return {rows,classes:(classes.data??[]).sort((a,b)=>compareGradeLabels(a.grade,b.grade)||compareGradeLabels(a.section,b.section))};
});
export const saveDirectoryStudent=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(studentDirectoryInput).handler(async({data,context})=>{
  const result=await context.supabase.rpc('save_student_directory_with_transfer',{_id:data.id!,_expected:data.expected!,_name:data.name,_phone:data.phone?normalizeWhatsAppPhone(data.phone)!:'',_grade:data.grade});
  if(result.error) throw new Error(result.error.code==='P0001'?result.error.message:'تعذر حفظ الطالب؛ لم يُحفظ أي تعديل.');
  return result.data as {id:string;analyses:number;moved?:boolean};
});
export const deleteDirectoryStudent=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id:z.string().uuid(),expected:z.string()})).handler(async({data,context})=>{
  const access=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(access.error || !access.data) throw new Error('إدارة الطلاب متاحة للمدير فقط.');
  const result=await context.supabase.from('communication_contacts').delete().eq('id',data.id).eq('category','parent').eq('updated_at',data.expected).select('id').maybeSingle();
  if(result.error) throw new Error(result.error.code==='23503'?'لا يمكن حذف الطالب لارتباطه بسجل اختبار؛ أبقِ سجله محفوظًا.':'تعذر حذف الطالب.');
  if(!result.data) throw new Error('تغير سجل الطالب؛ حدّث الصفحة قبل الحذف.');
  return true;
});
