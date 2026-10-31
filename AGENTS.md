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

- Use Cloud email auth and an admin-protected dashboard; separate profiles and roles for security.
- Use the official shared CDN Sultan logo in login and dashboard for consistent branding.
- Keep printable documents scoped to dedicated print wrappers: schedules use A4 landscape, while reports and official letters use A4 portrait, preventing app chrome and wide layouts from leaking into print.
- Admin staff lateness/assembly live in `staff_lateness`/`staff_assembly` (column `teacher_id` = staff id) — teacher tables FK to teachers, so separate tables avoid breaking schema changes.
- Store each job description's organizational link, objective, qualifications, tasks, and assigned names together so editing and printing always use one saved source.
- Store permission requests in one record with a JSON list of secured periods; this keeps approval, review, and printing consistent.
- Store classroom visit plans by academic year and semester, with child entry rows; this keeps each semester independently editable and printable.
- Recognition indicators live in one registry (src/lib/recognition.ts INDICATORS); add new platform indicators there only so scoring, settings and alerts pick them up automatically.
- Continuing PD programs are stored one row per program with a stored calendar year (from start date or chosen manually), so annual totals never mix years.
- Project portfolios from CV/templates/evidence. Reports use owner writes, admin reads, stable IDs/private files, reviewed all-page OCR and shared A4 captures for preview/print/PDF to prevent drift.
- Keep portfolio cover choices as a single typed registry with optional CDN backgrounds, so saved selections and previews stay synchronized.
- Store the performance-only display name inside the CV data and keep it independent from directory identity, so manual choices never alter names elsewhere.
- Render portfolio evidence immediately after the index, grouped by item into four equal tiles per A4 page, so each bold item heading stays with its evidence.
- Print portfolio experience on one adaptive full-width A4 page and keep courses on one adaptive page, so content stays readable without clipping.
- Use a dedicated semantic section-navigation card style across the app, keeping data, report, and form cards on their existing content styles.
- Admin follow-up stores each role's extracted task list as JSON on one row and daily marks per (role, task, date), so history and percentages derive from the same records.
- Accountability PDF templates retain canvas overlays; statements and minutes use paginated official documents with existing values JSON; minutes numbers are database-assigned and immutable to avoid duplicates.
- Teacher self-views (src/components/self-views.tsx) read own visits via my_visit_plan_ids() and recognition via recognition_log(), so no broad table access opens.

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
- Conduct uses `conduct_followups`: teacher_id or manual_* and items JSON, avoiding duplication.
- Fit conduct A4 prints after fonts/images load to keep all text on one sheet.
- Today uses dated absences, not assembly. Assembly derives absence from attendance without copying rows, preventing stale marks.
- External evaluation uses eval_* tables: status changes only via eval_set_status() and audit/notifications via triggers, so the timeline cannot be forged from the UI; 'late' is derived from due_date, never stored.

- Active assignment decisions drive per-person access: my_assignment_titles() feeds plan categories and follow-up codes, and an assignments trigger links matching external-eval roles/requirements, so no duplicate manual linking is needed.
- School reports center (school_reports) stores report config, galleries and an approval snapshot only; statistics are computed live from existing module tables via src/lib/school-reports-data.ts, so no source data is duplicated.
- Execution reports live in execution_reports (owner/admin RLS) with shared custom types in execution_report_types and files in the school-reports bucket under {uid}/exec, so they stay independent from school_reports.
- Curriculum weekly entry groups plans by (teacher, subject, grade) and writes one execution row per class lesson with edit_mode group/individual, so group edits can skip individually edited classes without merging records.
