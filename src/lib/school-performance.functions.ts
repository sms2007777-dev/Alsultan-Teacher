import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import type { Json } from '@/integrations/supabase/types';
import { eligibleSchoolModel, SCHOOL_MODELS, SCHOOL_PERFORMANCE_SOURCE, schoolWeightedScore, type SchoolModelId } from './school-performance';

export const loadSchoolPerformance = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [role, people, reviews] = await Promise.all([
      context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' }),
      context.supabase.rpc('school_performance_people'),
      context.supabase.from('school_role_performance_reviews').select('*').order('updated_at', { ascending: false }),
    ]);
    if (role.error || people.error || reviews.error) throw new Error('تعذر تحميل إدارة الأداء الوظيفي؛ أعد المحاولة');
    return { isAdmin: role.data === true, people: people.data ?? [], reviews: reviews.data ?? [] };
  });

const reviewInput = z.object({
  personKey: z.string().max(80), model: z.enum(['deputy', 'counselor', 'lab', 'teacher_activity', 'teacher_health', 'kindergarten']),
  academicYear: z.string().regex(/^\d{4}$/), period: z.enum(['midterm', 'final']),
  scores: z.record(z.number().int().min(1).max(5)), notes: z.record(z.string().max(5000)),
  strengths: z.string().max(10000), improvements: z.string().max(10000), feedback: z.string().max(10000),
  status: z.enum(['draft', 'approved']), expected: z.string().datetime({ offset: true }).nullable(),
});
export const saveSchoolPerformance = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(reviewInput)
  .handler(async ({ data, context }) => {
    const role = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
    if (role.error || role.data !== true) throw new Error('حفظ التقييم واعتماده متاحان للمدير فقط');
    const directory = await context.supabase.rpc('school_performance_people');
    if (directory.error) throw new Error('تعذر التحقق من الموظف');
    const person = directory.data?.find(p => p.person_key === data.personKey);
    if (!person || !eligibleSchoolModel(person, data.model as SchoolModelId)) throw new Error('النموذج لا يطابق العمل المسند لهذا الموظف في المنصة');
    const model = SCHOOL_MODELS[data.model];
    const ids = new Set(model.elements.map(e => e.id));
    if ([...Object.keys(data.scores), ...Object.keys(data.notes)].some(id => !ids.has(id))) throw new Error('تحتوي البطاقة على بنود غير مطابقة للنموذج');
    if (data.status === 'approved' && schoolWeightedScore(model.elements, data.scores) === null) throw new Error('أكمل درجات جميع البنود قبل الاعتماد');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const row = {
      person_key: person.person_key, owner_user_id: person.user_id, person_name: person.full_name, job_title: person.job_title,
      model: data.model, academic_year: data.academicYear, period: data.period, elements: model.elements,
      scores: data.scores, notes: data.notes, strengths: data.strengths, improvements: data.improvements, feedback: data.feedback,
      status: data.status, source_url: SCHOOL_PERFORMANCE_SOURCE, source_page: model.page,
    };
    const result = await supabaseAdmin.rpc('save_school_role_performance', {
      _actor: context.userId, _row: row as Json, ...(data.expected ? { _expected: data.expected } : {}),
    });
    if (result.error) throw new Error(result.error.message);
    return result.data;
  });