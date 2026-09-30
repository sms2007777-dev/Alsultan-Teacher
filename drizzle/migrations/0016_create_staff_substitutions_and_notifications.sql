-- سند الحصص الفارغة لغير المعلمين (الهيئة الإدارية)
ALTER TABLE public.substitutions
  ADD COLUMN substitute_staff_id uuid REFERENCES public.staff(id);

COMMENT ON COLUMN public.substitutions.substitute_staff_id IS 'المعوِّض من الهيئة الإدارية (غير المعلمين)؛ يُستخدم عند سند حصة لشخص غير معلم';

-- إشعارات الإدارة
CREATE TABLE public.admin_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'staff_substitution',
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  sub_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  is_read boolean NOT NULL DEFAULT false
);

GRANT SELECT, INSERT, UPDATE ON public.admin_notifications TO authenticated;
GRANT ALL ON public.admin_notifications TO service_role;

ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins read notifications"
  ON public.admin_notifications FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins insert notifications"
  ON public.admin_notifications FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Admins update notifications"
  ON public.admin_notifications FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));