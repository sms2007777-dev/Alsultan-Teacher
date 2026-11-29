import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { normalizeWhatsAppPhone, missingTemplateFields, mayTransitionMessage, type MessageState } from './communication';
const id = z.string().uuid();
export const getCommunicationAccess = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  const {data,error}=await context.supabase.rpc('can_view_daily_followup'); if(error) throw new Error('تعذر التحقق من صلاحية التواصل.'); return data === true;
});
export const getCommunicationCenter = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async ({context}) => {
  const {data:allowed,error:accessError}=await context.supabase.rpc('can_view_daily_followup'); if(accessError || !allowed) throw new Error('مركز التواصل متاح للمدير والوكلاء فقط.');
  const [settings,templates,batches]=await Promise.all([
    context.supabase.from('communication_settings').select('*').eq('user_id',context.userId).maybeSingle(),
    context.supabase.from('communication_templates').select('kind,body').eq('user_id',context.userId).order('kind').limit(100),
    context.supabase.from('communication_batches').select('*').eq('user_id',context.userId).order('created_at',{ascending:false}).limit(50),
  ]);
  if(settings.error || templates.error || batches.error) throw new Error('تعذر تحميل مركز التواصل.');
  const directory=[];
  for(let offset=0;;offset+=500) { const {data,error}=await context.supabase.rpc('communication_directory',{_offset:offset}); if(error) throw new Error('تعذر تحميل قائمة المستلمين.'); directory.push(...(data??[])); if((data??[]).length<500) break; }
  return { settings: settings.data ?? {user_id:context.userId,school_name:'',signature:'',country_code:'966',allow_edit:true},templates:templates.data??[],batches:batches.data??[],directory };
});
export const saveCommunicationSettings = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({school_name:z.string().trim().min(1).max(200),signature:z.string().max(2000),country_code:z.string().regex(/^[1-9]\d{0,3}$/),allow_edit:z.boolean()})).handler(async ({data,context})=>{
  const {error}=await context.supabase.from('communication_settings').upsert({...data,user_id:context.userId}); if(error) throw new Error('تعذر حفظ إعدادات التواصل.'); return true;
});
export const saveCommunicationTemplate = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({kind:z.string().min(1).max(50),body:z.string().trim().min(1).max(20000)})).handler(async ({data,context})=>{
  const {error}=await context.supabase.from('communication_templates').upsert({...data,user_id:context.userId},{onConflict:'user_id,kind'}); if(error) throw new Error('تعذر حفظ القالب.'); return true;
});
export const saveCommunicationContact = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({source_key:z.string().max(500).nullable(),full_name:z.string().trim().min(2).max(200),phone:z.string().max(40),category:z.enum(['parent','teacher','staff','other']),student_name:z.string().max(200),grade:z.string().max(100)})).handler(async ({data,context})=>{
  if(!normalizeWhatsAppPhone(data.phone)) throw new Error('رقم الواتساب ناقص أو غير صحيح.');
  const {error}=data.source_key ? await context.supabase.from('communication_contacts').upsert({...data,updated_at:new Date().toISOString()},{onConflict:'source_key'}) : await context.supabase.from('communication_contacts').insert(data);
  if(error) throw new Error('تعذر حفظ رقم التواصل.'); return true;
});
export const createCommunicationBatch = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({title:z.string().trim().min(1).max(200),items:z.array(z.object({key:z.string().min(1).max(500),name:z.string().min(1).max(200),phone:z.string().max(40),kind:z.string().max(50),body:z.string().trim().min(1).max(20000)})).min(1)})).handler(async ({data,context})=>{
  const items=data.items.map(item=> { const phone=normalizeWhatsAppPhone(item.phone); if(!phone) throw new Error(`تحقق من رقم ${item.name}.`); if(missingTemplateFields(item.body).length) throw new Error('أكمل بيانات الرسالة قبل المتابعة.'); return {...item,phone}; });
  if(new Set(items.map(i=>i.key)).size!==items.length) throw new Error('يوجد مستلم مكرر.');
  const {data:batch,error}=await context.supabase.rpc('communication_create_batch',{_title:data.title,_items:items}); if(error || !batch) throw new Error('تعذر حفظ قائمة الإرسال؛ لم تُفتح أي رسالة.'); return batch;
});
export const getCommunicationBatch = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id})).handler(async ({data,context})=>{
  const batch=await context.supabase.from('communication_batches').select('*').eq('id',data.id).eq('user_id',context.userId).single(); if(batch.error) throw new Error('قائمة الإرسال غير متاحة.');
  const messages=[]; for(let offset=0;;offset+=500) { const result=await context.supabase.from('communication_messages').select('*').eq('batch_id',data.id).eq('user_id',context.userId).order('sequence').range(offset,offset+499); if(result.error) throw new Error('تعذر تحميل الرسائل.'); messages.push(...(result.data??[])); if((result.data??[]).length<500) break; }
  return {batch:batch.data,messages};
});
export const changeCommunicationMessage = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id,expected:z.enum(['queued','opened','confirmed','skipped']),status:z.enum(['opened','confirmed','skipped'])})).handler(async ({data,context})=>{
  if(!mayTransitionMessage(data.expected as MessageState,data.status)) throw new Error('لا يمكن تغيير حالة الرسالة بهذه الطريقة.');
  const now=new Date().toISOString(); const patch=data.status==='opened'?{status:data.status,opened_at:now}:data.status==='confirmed'?{status:data.status,confirmed_at:now}:{status:data.status};
  const result=await context.supabase.from('communication_messages').update(patch).eq('id',data.id).eq('user_id',context.userId).eq('status',data.expected).select('id').maybeSingle(); if(result.error || !result.data) throw new Error('تغيرت حالة الرسالة أو تعذر الحفظ؛ حدّث القائمة قبل المحاولة.'); return true;
});
export const setCommunicationBatchStatus = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({id,status:z.enum(['active','paused','completed'])})).handler(async ({data,context})=>{
  const {data:row,error}=await context.supabase.from('communication_batches').update({status:data.status}).eq('id',data.id).eq('user_id',context.userId).select('id').maybeSingle(); if(error || !row) throw new Error('تعذر حفظ حالة قائمة الإرسال.'); return true;
});
export const getCommunicationHistory = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator(z.object({page:z.number().int().min(0),search:z.string().max(200),status:z.string(),kind:z.string()})).handler(async ({data,context})=>{
  let query=context.supabase.from('communication_messages').select('*',{count:'exact'}).eq('user_id',context.userId).order('created_at',{ascending:false}).order('sequence');
  if(data.search.trim()) query=query.ilike('recipient_name',`%${data.search.replace(/[%_,()]/g,'')}%`);
  if(data.status) query=query.eq('status',data.status); if(data.kind) query=query.eq('kind',data.kind);
  const result=await query.range(data.page*50,data.page*50+49); if(result.error) throw new Error('تعذر تحميل سجل الرسائل.'); return {rows:result.data??[],total:result.count??0};
});
export const importStudentContacts = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({rows:z.array(z.object({student_id:z.string().trim().min(1).max(50),student_name:z.string().trim().min(2).max(200),grade:z.string().trim().min(1).max(50),section:z.string().max(20),phone:z.string().max(40)})).min(1).max(3000)})).handler(async ({data,context})=>{
  const {data:allowed,error:accessError}=await context.supabase.rpc('can_view_daily_followup'); if(accessError || !allowed) throw new Error('مركز التواصل متاح للمدير والوكلاء فقط.');
  const now=new Date().toISOString();
  const rows=data.rows.map(r=>{ const phone=normalizeWhatsAppPhone(r.phone); if(!phone) throw new Error(`تحقق من رقم ${r.student_name}.`); return {source_key:`import-student:${r.student_id}`,full_name:`ولي أمر ${r.student_name}`,phone,category:'parent',student_name:r.student_name,grade:r.section?`${r.grade} / ${r.section}`:r.grade,updated_at:now}; });
  for(let i=0;i<rows.length;i+=500){ const {error}=await context.supabase.from('communication_contacts').upsert(rows.slice(i,i+500),{onConflict:'source_key'}); if(error) throw new Error(`تعذر حفظ الطلاب (حُفظ ${i} قبل التوقف).`); }
  return {saved:rows.length};
});
export const deleteCommunicationMessages = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(z.object({ids:z.array(id).min(1).max(500)})).handler(async ({data,context})=>{
  const {data:rows,error}=await context.supabase.from('communication_messages').delete().in('id',data.ids).eq('user_id',context.userId).select('id'); if(error) throw new Error('تعذر حذف الرسائل.'); return {deleted:rows?.length??0};
});
