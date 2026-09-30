create table public.madrasati_records (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  teacher_id uuid not null references public.teachers(id) on delete cascade,
  category text not null,
  status text not null,
  note text not null default '',
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (week_start, teacher_id, category)
);

grant select, insert, update, delete on public.madrasati_records to authenticated;
grant all on public.madrasati_records to service_role;

alter table public.madrasati_records enable row level security;

create policy "authenticated can read madrasati records"
  on public.madrasati_records for select to authenticated
  using (true);

create policy "admins manage madrasati records"
  on public.madrasati_records for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

create trigger madrasati_records_updated_at
  before update on public.madrasati_records
  for each row execute function public.set_updated_at();