alter table public.school_profile
  add column if not exists deputy_education_name text,
  add column if not exists deputy_students_name text,
  add column if not exists deputy_school_name text;

update public.school_profile set
  deputy_education_name = 'سلطان الخيبري',
  deputy_students_name = 'مسعود علي آل بوحه',
  deputy_school_name = 'سلطان الخيبري'
where id = 1;