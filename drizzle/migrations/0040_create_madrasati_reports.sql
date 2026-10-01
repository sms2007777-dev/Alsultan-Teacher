create table public.madrasati_reports (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  file_name text not null default '',
  summary text not null default '',
  uploaded_by uuid,
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.madrasati_reports to authenticated;
grant all on public.madrasati_reports to service_role;
alter table public.madrasati_reports enable row level security;
create policy "admins manage madrasati reports" on public.madrasati_reports for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));

create table public.madrasati_report_rows (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.madrasati_reports(id) on delete cascade,
  week_start date not null,
  teacher_id uuid references public.teachers(id) on delete set null,
  teacher_name text not null default '',
  prep integer not null default 0,
  homework integer not null default 0,
  enrichment integer not null default 0,
  exams integer not null default 0,
  other integer not null default 0,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index madrasati_report_rows_week_idx on public.madrasati_report_rows(week_start);
grant select, insert, update, delete on public.madrasati_report_rows to authenticated;
grant all on public.madrasati_report_rows to service_role;
alter table public.madrasati_report_rows enable row level security;
create policy "admins manage madrasati report rows" on public.madrasati_report_rows for all to authenticated
  using (public.has_role(auth.uid(), 'admin')) with check (public.has_role(auth.uid(), 'admin'));