<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep the interface presentation-only until individual education sections are specified; this prevents premature workflows and data assumptions.
- Use Lovable Cloud email authentication with an admin-only protected dashboard; profiles and roles remain separate for security.
- Use the official uploaded Sultan logo through the shared CDN asset in both login and dashboard branding; this keeps the visual identity consistent.
- Keep printable documents scoped to dedicated print wrappers: schedules use A4 landscape, while reports and official letters use A4 portrait, preventing app chrome and wide layouts from leaking into print.
- Admin staff lateness/assembly live in `staff_lateness`/`staff_assembly` (column `teacher_id` = staff id) — teacher tables FK to teachers, so separate tables avoid breaking schema changes.
- Store each job description's organizational link, objective, qualifications, tasks, and assigned names together so editing and printing always use one saved source.
- Store permission requests in one record with a JSON list of secured periods; this keeps approval, review, and printing consistent.
- Store classroom visit plans by academic year and semester, with child entry rows; this keeps each semester independently editable and printable.
- Recognition indicators live in one registry (src/lib/recognition.ts INDICATORS); add new platform indicators there only so scoring, settings and alerts pick them up automatically.
- Continuing PD programs are stored one row per program with a stored calendar year (from start date or chosen manually), so annual totals never mix years.
- Build the performance portfolio as a read-through projection of existing CV, template, and evidence records to prevent duplicated or stale achievement data.
- Keep portfolio cover choices as a single typed registry with optional CDN backgrounds, so saved selections and previews stay synchronized.
- Store the performance-only display name inside the CV data and keep it independent from directory identity, so manual choices never alter names elsewhere.
- Render portfolio evidence immediately after the index, grouped by item into four equal tiles per A4 page, so each bold item heading stays with its evidence.
- Print portfolio experience on one adaptive full-width A4 page and keep courses on one adaptive page, so content stays readable without clipping.
- Use a dedicated semantic section-navigation card style across the app, keeping data, report, and form cards on their existing content styles.
- Admin follow-up stores each role's extracted task list as JSON on one row and daily marks per (role, task, date), so history and percentages derive from the same records.
- Accountability PDF templates retain canvas overlays; statements and minutes use paginated official documents with existing values JSON; minutes numbers are database-assigned and immutable to avoid duplicates.
- Teacher self-views for visits and recognition live in src/components/self-views.tsx; teachers read only their own approved visit plans/visits via RLS helper my_visit_plan_ids(), and the recognition log via the recognition_log() security-definer function, so no broad table access is opened.

- School plans live in one `school_plans` table (category + editable title + items JSON with status) with PDFs in the private `school-plans` bucket, so fixed and unlimited plans share one editor.
- Deputy weekly plans use a dedicated editor with weekly_data keyed by academic year and week start on the existing school_plans row, so academic, school, and student-affairs marks and extra work remain independent without widening access policies.
- Weekly academic plan numeric tasks retain stable source IDs and separate daily counts; proposed work generation uses an authenticated plan-scoped server function and fills only empty suggestions, preserving manual entries.
- School deputy weekly lateness/absence counts use separate daily arrays for excused and unexcused values on the same task; retain the existing counts array as excused values so previously saved numbers are preserved.
- Substitution exclusions are stored apart from the schedule, so removing a need never deletes a timetable period.
- Staff-only accounts read the daily schedule/substitutions via a security-definer projection, avoiding broad teacher-directory access.
- Admin follow-up self-view: non-admins see only roles whose assigned person_name matches their own name (my_followup_codes()), read-only, so the supervisor stays the only one who marks.
- Load the admin annual PD overview through one role-verified server projection, so teachers and active staff appear without widening directory RLS.
- Madrasati weekly print uses a dedicated sibling document of visible filtered rows, so app chrome never leaks into print.
- Role surveys use admin-only job/follow-up tasks and question task links in generation/analysis/plans to avoid generic needs.
- Curriculum tracking uses curriculum_* tables; only admins write executions (trigger keeps history), teachers read own approved plans via my_curriculum_*_ids(), so status is never self-reported.
- Conduct follow-ups live in `conduct_followups` (teacher_id link, manual_* only when no teacher; items JSON per record) so teacher data is never duplicated.
