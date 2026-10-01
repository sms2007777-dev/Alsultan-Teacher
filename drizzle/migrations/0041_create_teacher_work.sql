create table public.teacher_work_records (
  id uuid primary key default gen_random_uuid(),
  period_key text not null,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  item text not null,
  value text not null default '',
  updated_by uuid,
  updated_at timestamptz not null default now(),
  unique (period_key, teacher_id, item)
);
grant select, insert, update, delete on public.teacher_work_records to authenticated;
grant all on public.teacher_work_records to service_role;
alter table public.teacher_work_records enable row level security;
create policy "admins manage teacher work" on public.teacher_work_records for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));

create table public.teacher_work_settings (
  id integer primary key default 1,
  disabled_items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.teacher_work_settings to authenticated;
grant all on public.teacher_work_settings to service_role;
alter table public.teacher_work_settings enable row level security;
create policy "admins manage teacher work settings" on public.teacher_work_settings for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));