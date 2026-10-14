import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const extractReportOutline = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(input => z.object({ reportId: z.string().uuid(), images: z.array(z.string().startsWith('data:image/').max(8_000_000)).min(1).max(4), previousTitle: z.string().max(2000) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: report, error } = await context.supabase.from('performance_reports').select('user_id').eq('id', data.reportId).single();
    if (error || report.user_id !== context.userId) throw new Error('التعديل متاح لصاحب التقرير فقط');
    const key = process.env['LOVABLE_API_KEY']; if (!key) throw new Error('خدمة استخراج الملفات غير مهيأة');
    const { readReportOutline } = await import('./ai/report-outline.server');
    return readReportOutline(key, data.images, data.previousTitle);
  });