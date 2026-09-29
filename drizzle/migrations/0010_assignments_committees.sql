CREATE TABLE public.school_profile (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  school_name text NOT NULL DEFAULT '',
  edu_dept text NOT NULL DEFAULT '',
  principal_name text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_name text NOT NULL,
  category text NOT NULL,
  task text NOT NULL,
  decision_no text NOT NULL DEFAULT '',
  decision_date date NOT NULL DEFAULT CURRENT_DATE,
  start_date date,
  end_date date,
  body text NOT NULL DEFAULT '',
  signed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.committee_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  committee_code text NOT NULL,
  person_name text NOT NULL,
  member_role text NOT NULL DEFAULT 'member' CHECK (member_role IN ('chair','rapporteur','member')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.committee_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  committee_code text NOT NULL,
  title text NOT NULL,
  done boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.committee_meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  committee_code text NOT NULL,
  meeting_date date NOT NULL,
  title text NOT NULL DEFAULT '',
  agenda text NOT NULL DEFAULT '',
  decisions text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.school_profile, public.assignments, public.committee_members, public.committee_tasks, public.committee_meetings TO authenticated;
GRANT ALL ON public.school_profile, public.assignments, public.committee_members, public.committee_tasks, public.committee_meetings TO service_role;
ALTER TABLE public.school_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_meetings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage school profile" ON public.school_profile FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins manage assignments" ON public.assignments FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins manage committee members" ON public.committee_members FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins manage committee tasks" ON public.committee_tasks FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins manage committee meetings" ON public.committee_meetings FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));