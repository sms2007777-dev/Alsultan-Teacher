import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { supportingStaff } from './staff-performance';

export const loadStaffPerformance = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: admin, error: roleError } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
    if (roleError) throw new Error('تعذر التحقق من الصلاحيات');
    let peopleQuery = context.supabase.from('staff').select('id, full_name, position, user_id, is_active').eq('is_active', true);
    if (!admin) peopleQuery = peopleQuery.eq('user_id', context.userId);
    const [people, reviews] = await Promise.all([
      peopleQuery.order('full_name'),
      context.supabase.from('staff_performance_reviews').select('*').order('updated_at', { ascending: false }),
    ]);
    if (people.error || reviews.error) throw new Error('تعذر تحميل بطاقات الهيئة الإدارية');
    return { people: (people.data ?? []).filter(p => supportingStaff(p.position)), reviews: reviews.data ?? [], isAdmin: admin === true };
  });