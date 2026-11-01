import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { WState } from '@/components/results-wizard';
import type { SuccessAnalysis } from './student-success';
import { automaticCardMeasurement, cardSnapshot, studentMeasurement } from './parent-cards';
import { officialOf, planApprovalSnapshot, sameSnapshot } from './remedial-official';
import { gradeDisplay } from './grade-order';
import { validShare, type ParentFollowup } from './parent-followup';
const identity = z.object({ analysisId: z.string().uuid(), planId: z.string().min(1).max(100), student: z.string().min(1).max(200) });
async function hashToken(token: string) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))).map(b => b.toString(16).padStart(2, '0')).join(''); }
export const createParentFollowup = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(identity).handler(async ({ data, context }) => {
  const { data: analysis, error } = await context.supabase.from('result_analyses').select('id,wizard,subject,grade,max_score').eq('id', data.analysisId).single();
  if (error || !analysis) throw new Error('الخطة غير متاحة');
  const w = analysis.wizard as unknown as WState;
  const plan = w.plans?.find(p => p.id === data.planId);
  const draft = plan?.parentCards?.[data.student];
  if (!plan || plan.type !== 'rem' || !draft || !plan.students.includes(data.student)) throw new Error('احفظ بطاقة الطالب العلاجية أولًا');
  const { data: approval } = await context.supabase.from('parent_card_approvals').select('teacher_name,signature,approved_at,snapshot_key').eq('analysis_id', data.analysisId).eq('plan_id', data.planId).eq('student_name', data.student).maybeSingle();
  if (!approval?.signature) throw new Error('يلزم اعتماد المعلم وتوقيعه قبل إنشاء الرابط');
  const { data: tests, error: testsError } = await context.supabase.from('result_analyses').select('id,title,subject,grade,section,max_score,exam_type,exam_date,created_at,students,wizard').eq('subject', analysis.subject);
  if (testsError) throw new Error('تعذّر التحقق من الدرجات');
  const measurement = automaticCardMeasurement((tests ?? []) as unknown as SuccessAnalysis[], data.analysisId, data.student);
  if (measurement.ambiguous) throw new Error('اسم الطالب مكرر؛ راجع الفصل قبل المشاركة');
  const students = w.classes.slice(0,w.set.count).flatMap(c => c.st.map(s => ({ n:s.n,c:c.name,score:w.set.mode==='compare'?s.b:s.a })));
  const max = Number(w.set.max) || analysis.max_score;
  const key = JSON.stringify({ card:cardSnapshot(plan,data.student,draft,studentMeasurement(students,data.student,plan.post,max),max,{subject:analysis.subject,grade:gradeDisplay(analysis.grade),school:w.info.school,teacher:w.info.teacher}),tests:measurement });
  if (key !== approval.snapshot_key) throw new Error('تغيرت البطاقة أو درجات الاختبارات؛ أعد اعتماد المعلم');
  const snapshot: ParentFollowup = { student:data.student,subject:analysis.subject,grade:gradeDisplay(analysis.grade),school:w.info.school,title:plan.title,official:officialOf(plan),draft,measurement,approval:{teacher_name:approval.teacher_name,signature:approval.signature,approved_at:approval.approved_at},issuedAt:new Date().toISOString() };
  const token = crypto.randomUUID().replaceAll('-','') + crypto.randomUUID().replaceAll('-','');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data: link,error:write } = await supabaseAdmin.from('parent_followup_links').insert({ token_hash:await hashToken(token),analysis_id:data.analysisId,plan_id:data.planId,student_name:data.student,created_by:context.userId,approval_key:key,snapshot:JSON.parse(JSON.stringify({ view:snapshot,planSnapshot:planApprovalSnapshot(plan) })) }).select('id,expires_at').single();
  if(write || !link) throw new Error('تعذّر إنشاء الرابط');
  return { token,id:link.id,expiresAt:link.expires_at,snapshot };
});
export const readParentFollowup = createServerFn({method:'POST'}).inputValidator(z.object({ token:z.string().regex(/^[a-f0-9]{64}$/) })).handler(async ({data}):Promise<ParentFollowup|null> => {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const {data:link,error} = await supabaseAdmin.from('parent_followup_links').select('analysis_id,plan_id,student_name,snapshot,approval_key,expires_at,revoked_at').eq('token_hash',await hashToken(data.token)).maybeSingle();
  if(error || !link || !validShare(link.expires_at,link.revoked_at,Date.now())) return null;
  const [{data:approval},{data:analysis}] = await Promise.all([
    supabaseAdmin.from('parent_card_approvals').select('snapshot_key').eq('analysis_id',link.analysis_id).eq('plan_id',link.plan_id).eq('student_name',link.student_name).maybeSingle(),
    supabaseAdmin.from('result_analyses').select('wizard').eq('id',link.analysis_id).maybeSingle(),
  ]);
  const stored = link.snapshot as unknown as {view:ParentFollowup;planSnapshot:unknown};
  const plan = (analysis?.wizard as unknown as WState | undefined)?.plans?.find(p=>p.id===link.plan_id);
  if(!plan || approval?.snapshot_key!==link.approval_key || !sameSnapshot(stored.planSnapshot,planApprovalSnapshot(plan))) return null;
  return stored.view;
});