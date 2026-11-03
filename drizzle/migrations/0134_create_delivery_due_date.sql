ALTER TABLE public.delivery_followups ADD COLUMN IF NOT EXISTS due_date date;
COMMENT ON COLUMN public.delivery_followups.due_date IS 'آخر موعد للتسليم؛ NULL يعني بلا موعد محدد';