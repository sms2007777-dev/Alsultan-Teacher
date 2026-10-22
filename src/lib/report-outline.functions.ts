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
export const generateReportGoals = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(input => z.object({ reportId: z.string().uuid(), idea: z.string().min(2).max(3000), title: z.string().max(2000) }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: report, error } = await context.supabase.from('performance_reports').select('user_id').eq('id', data.reportId).single();
    if (error || report.user_id !== context.userId) throw new Error('التعديل متاح لصاحب التقرير فقط');
    const key = process.env['LOVABLE_API_KEY']; if (!key) throw new Error('خدمة التوليد غير مهيأة');
    const res = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'google/gemini-3-flash-preview', messages: [
        { role: 'system', content: 'أنت خبير تربوي سعودي. اكتب أهدافًا لتقرير مدرسي بالعربية الفصحى: من ٤ إلى ٦ أهداف إجرائية قابلة للقياس، كل هدف في سطر يبدأ برقم عربي ثم نقطة. لا تكتب مقدمة أو خاتمة.' },
        { role: 'user', content: `عنوان التقرير: ${data.title || '—'}\nفكرة التقرير: ${data.idea}` }] }) });
    if (res.status === 429) throw new Error('تجاوزت حد الطلبات، حاول بعد قليل');
    if (res.status === 402) throw new Error('رصيد الذكاء الاصطناعي غير كافٍ');
    if (!res.ok) throw new Error('تعذّر توليد الأهداف');
    const json = await res.json() as { choices?: { message?: { content?: string } }[] };
    return { text: (json.choices?.[0]?.message?.content ?? '').trim() };
  });
