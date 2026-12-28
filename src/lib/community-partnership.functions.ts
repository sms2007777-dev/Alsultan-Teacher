import { createServerFn } from '@tanstack/react-start';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { committeeDirectory, assignmentWork } from './exam-committees';
import { COMMUNITY_SECTIONS, OPEN_QUESTIONS } from './community-partnership';
import type { Database } from '@/integrations/supabase/types';

const yearSchema=z.string().regex(/^\d{4}$/);
const strings=z.record(z.string().max(100),z.string().max(300000));
const dataSchema=z.object({values:strings,groups:z.record(z.string().max(100),z.array(strings).max(300)),signature:z.string().max(300000).optional(),principal:z.string().max(200).optional(),leader:z.string().max(200).optional()});
export const loadCommunity=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x:{year:string})=>({year:yearSchema.parse(x.year)})).handler(async({data,context})=>{
 const {data:allowed,error}=await context.supabase.rpc('can_manage_community');if(error)throw error;if(!allowed)return {allowed:false,register:null,records:[],responses:[],parentResponses:[]};
 const r=await context.supabase.from('community_registers').select('*').eq('academic_year',data.year).maybeSingle();if(r.error)throw r.error;
 if(!r.data)return {allowed:true,register:null,records:[],responses:[],parentResponses:[]};
 const [records,responses]=await Promise.all([context.supabase.from('community_records').select('*').eq('register_id',r.data.id).order('created_at'),context.supabase.from('community_responses').select('*').eq('register_id',r.data.id).order('created_at')]);
 const parents=await context.supabase.from('parent_partnership_responses').select('*').eq('register_id',r.data.id).order('created_at',{ascending:false});
 if(records.error||responses.error||parents.error)throw records.error||responses.error||parents.error;return {allowed:true,register:r.data,records:records.data ?? [],responses:responses.data ?? [],parentResponses:parents.data ?? []};
});
export const communityDirectoryFn=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const access=await context.supabase.rpc('can_manage_community');if(access.error||!access.data)throw Error('لا تملك صلاحية إدارة الشراكة');
 // An authorized leader needs presentation-only identities, never directory PII.
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const [t,s,p,a,school]=await Promise.all([supabaseAdmin.from('teachers').select('full_name'),supabaseAdmin.from('staff').select('full_name,position'),supabaseAdmin.from('profiles').select('display_name,job_title'),supabaseAdmin.from('assignments').select('person_name,category,task,start_date,expires_on'),supabaseAdmin.from('school_profile').select('principal_name').eq('id',1).maybeSingle()]);
 if([t,s,p,a,school].some(x=>x.error))throw Error('تعذر تحميل أسماء المنسوبين');const today=new Date().toISOString().slice(0,10);
 const principal=school.data?.principal_name?.trim() || 'عبدالحكيم الأحمري';
 return {principal,people:committeeDirectory([{name:principal,work:'مدير المدرسة'},...(t.data ?? []).map(x=>({name:x.full_name,work:'معلم'})),...(s.data ?? []).map(x=>({name:x.full_name,work:x.position})),...(p.data ?? []).map(x=>({name:x.display_name,work:x.job_title})),...(a.data ?? []).filter(x=>(!x.start_date||x.start_date<=today)&&(!x.expires_on||x.expires_on>=today)).map(x=>({name:x.person_name,work:assignmentWork(x.category,x.task)}))])};
});
export const saveCommunitySettings=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x:{year:string;settings:Record<string,string>})=>z.object({year:yearSchema,settings:strings}).parse(x)).handler(async({data,context})=>{
 const r=await context.supabase.from('community_registers').upsert({academic_year:data.year,settings:data.settings,created_by:context.userId},{onConflict:'academic_year'}).select('*').single();if(r.error)throw r.error;return r.data;
});
export const saveCommunityRecord=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x:{id?:string;registerId:string;section:string;title:string;data:z.infer<typeof dataSchema>;expected?:string})=>z.object({id:z.string().uuid().optional(),registerId:z.string().uuid(),section:z.enum(COMMUNITY_SECTIONS.map(s=>s.id) as [string,...string[]]),title:z.string().trim().min(1).max(300),data:dataSchema,expected:z.string().optional()}).parse(x)).handler(async({data,context})=>{
 const payload={register_id:data.registerId,section:data.section,title:data.title,data:data.data};
 if(data.id){if(!data.expected)throw Error('أعد فتح السجل قبل تعديله');const r=await context.supabase.from('community_records').update(payload).eq('id',data.id).eq('register_id',data.registerId).eq('updated_at',data.expected).select('id').maybeSingle();if(r.error)throw r.error;if(!r.data)throw Error('تغير السجل من جهاز آخر؛ أعد فتحه قبل الحفظ');return r.data.id;}
 const r=await context.supabase.from('community_records').insert({...payload,created_by:context.userId}).select('id').single();if(r.error)throw r.error;return r.data.id;
});
export const deleteCommunityRecord=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x:{id:string})=>z.object({id:z.string().uuid()}).parse(x)).handler(async({data,context})=>{const r=await context.supabase.from('community_records').delete().eq('id',data.id).select('id').single();if(r.error)throw r.error;return true;});
async function hashToken(token:string){const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');}
export const communitySurveyLink=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((x:{registerId:string;open:boolean})=>z.object({registerId:z.string().uuid(),open:z.boolean()}).parse(x)).handler(async({data,context})=>{
 const token=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
 const r=await context.supabase.from('community_registers').update({survey_hash:await hashToken(token),survey_open:data.open,survey_expires_at:new Date(Date.now()+180*86400000).toISOString()}).eq('id',data.registerId).select('id').single();if(r.error)throw r.error;return {token:data.open?token:null};
});
function publicClient(){const key=process.env['SUPABASE_PUBLISHABLE_KEY'];const url=process.env['SUPABASE_URL'];if(!key||!url)throw Error('تعذر الاتصال');return createClient<Database>(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>{const h=new Headers(init?.headers);if(key.startsWith('sb_')&&h.get('Authorization')===`Bearer ${key}`)h.delete('Authorization');h.set('apikey',key);return fetch(input,{...init,headers:h});}}});}
const tokenSchema=z.string().regex(/^[a-f0-9]{64}$/);
export const getCommunitySurvey=createServerFn({method:'POST'}).inputValidator((x:{token:string})=>z.object({token:tokenSchema}).parse(x)).handler(async({data})=>{const r=await publicClient().rpc('community_survey_info',{_hash:await hashToken(data.token)});if(r.error)throw Error('رابط الاستبيان مغلق أو منتهي');return r.data as {year:string;school:string};});
export const submitCommunitySurvey=createServerFn({method:'POST'}).inputValidator((x:{token:string;submissionId:string;type:'parent'|'community';answers:Record<string,string>})=>{
 const parsed=z.object({token:tokenSchema,submissionId:z.string().uuid(),type:z.enum(['parent','community']),answers:z.record(z.string(),z.string().max(1500))}).parse(x);
 for(let i=1;i<=16;i++){const value=parsed.answers[String(i)];if(value===undefined||(!OPEN_QUESTIONS.includes(i)&&!['yes','sometimes','no'].includes(value)))throw Error('أكمل إجابات الاستبيان');}return parsed;
}).handler(async({data})=>{const r=await publicClient().rpc('community_survey_submit',{_hash:await hashToken(data.token),_submission:data.submissionId,_type:data.type,_answers:data.answers});if(r.error)throw Error('تعذر إرسال الإجابات؛ قد يكون الرابط مغلقًا');return {saved:true};});