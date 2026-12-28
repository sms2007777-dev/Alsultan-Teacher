<!-- LOVABLE:BEGIN -->
- Participation full reports include all box responses independently of screen filters; deletion uses an authenticated owner-checked, version-checked locked RPC to remove the box and responses atomically.
- Each doc request has one standalone link row (doc_request_links, admin-only) checked server-side for active/expiry/scope; teacher/staff links require sign-in and match the account, parent/student links take typed identity, so uploads always bind to the request and owner without exposing others.
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
- Document requests use doc_requests (explicit target user ids, derived open/closed state) and doc_submissions guarded by a trigger; parents/students submit via hashed token links with signed uploads, so beneficiaries never see others' files and any new request needs no custom form.
<!-- LOVABLE:END -->
- Store day modes separately; share training-absence predicates so leave flags and past records stay unchanged.

- Use Cloud email auth and admin dashboard; separate profiles and roles for security.
- Community partnership records are annual, structured section snapshots with optimistic updates; active partnership assignments authorize RLS and a name/work-only directory projection, while hashed expiring survey tokens expose only survey submission and aggregate inputs.
- User directories share presentation-only identity and card primitives; mobile cards and desktop tables use the same records and handlers to prevent behavior drift.
- Use CDN Sultan logo in login/dashboard.
- Print dedicated wrappers: schedules landscape; reports portrait, no app chrome.
- Class and teacher timetables project the same teacher_schedule rows; all admin edits/import replacements use one locked, optimistic-concurrency RPC so conflicts and failed imports cannot silently lose lessons. Normalize class identity for comparison and display without rewriting historical source records.
- Admin staff lateness/assembly live in `staff_lateness`/`staff_assembly` (column `teacher_id` = staff id) — teacher tables FK to teachers, so separate tables avoid breaking schema changes.
- Job descriptions keep org link, objective, qualifications, tasks and assignees together for one saved edit/print source.
- Keep secured periods in permission JSON; resolve repayment classes from creditor day/period projections for consistent print.
- Store visit plans per year/semester with child rows for independent editing/printing.
- Generate student plans via individual-plans with fresh state per student; retain wizard JSON for history.
- Recognition indicators live in one registry (src/lib/recognition.ts INDICATORS); add new platform indicators there only so scoring, settings and alerts pick them up automatically.
- Store PD programs per program/year to keep annual totals separate.
- Portfolios use CV/templates/evidence, owner writes/admin reads, private files, stable IDs, reviewed OCR and shared A4 captures to prevent drift.
- Owner professional-evidence deletion uses an authenticated server function and an owner-scoped transactional RPC for reason logging and row deletion; checked storage removal and rollback prevent false success.
- Portfolio covers use one typed registry with optional CDN backgrounds to synchronize selections/previews.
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
- Attendance rates use saved holidays/both absence tables; join dual IDs by national ID and exclude uploaded leave. Calendar edits/PDFs share school_calendar so operations agree.
- Collective absence reports share one date-detail table between screen and print, using the same filtered records so days, dates and totals agree.
- Detailed lateness reports share one filtered row set and summary between screen and portrait print, using saved minutes without recalculating historical records.
- External evaluation uses eval_* tables: status changes only via eval_set_status() and audit/notifications via triggers, so the timeline cannot be forged from the UI; 'late' is derived from due_date, never stored.
- Eval display classifies evidence without changing approval or percentages; account capability and write guard restrict approval.
- School-plan PDFs use review-first extraction and linked item tracking; saved values win, and files change only after successful save.

- Active assignments drive access via my_assignment_titles(); the assignments trigger links eval roles/requirements without duplicate linking.
- school_reports stores config, galleries and approval snapshots; school-reports-data.ts computes live statistics without source duplication.
- execution_reports uses owner/admin RLS, execution_report_types and private school-reports/{uid}/exec files, independent of school_reports.
- Curriculum weekly entry groups by teacher+subject+grade; one execution row per class lesson with edit_mode, so group edits can skip individual ones.
- PDF previews draw embedded glyph outlines (`disableFontFace: true`, `useSystemFonts: false`) to avoid Arabic font corruption.
- Family cards use signed test snapshots; excellence bypasses approval. Parent links use hashed expiring tokens. Remedial steps use teacher-verified RPC approval to prevent forgery.
- Volunteering stores teacher activity/year entries; derived totals keep years separate.
- Nafes uses perf_evidence category nafes and grade item_no with private owner files, preserving professional scores.
- Exam criteria and declarations persist as template kinds in exam_records; question decisions fit an isolated A4 sheet after fonts/images load without affecting other exam reports.
- Exam committee decisions and shared settings use tagged committee JSON records; snapshot phrases, jobs, members and tasks per decision, keep legacy rows separate, and use one document for preview and fitted A4 print to prevent drift.



- Hadouri departure uses nullable time/date on attendance_import_entries, header-scoped PDF/Excel extraction and the existing locked import RPC; enrich missing values only, reject conflicting or ambiguous dates, and show next-day departures on the original attendance-day screen/print without changing absence or lateness.

- Question decisions use tagged exam_records JSON snapshots of teacher, term, year, criteria and per-subject exam types; shared question-decision.ts serialization preserves saved reprints independently of template edits. Their print fits font size after fonts/seals load without zooming the full-width document, keeping balanced A4 margins and one page; explicit teacher values preserve assignment lookup. Changing teacher starts an independent decision, and the shared update-ID guard permits edits only to the opened teacher’s record.

- Subject concurrency limits live on tt_subjects; subject-concurrency.ts counts distinct sections per cell and shared cells per day for generator, editor, fairness and audit, so room overrides cannot bypass playground limits. Copy-year preserves them; shared-limit approval cannot be overridden.

- Hadouri print fits font size and cell padding at full A4 content width, remeasuring after school-stamp-ready so signatures and seals fit without transform/zoom; unusually long notes paginate rather than becoming unreadable.
- Performance evidence navigation precedes personal review content in the shared performance hub; embed self-visits without a second page shell so the entry cards remain discoverable without changing data access.
- Student cards share periodic inference with results-progress; match full identities within grade/section, permit only unique orthographic aliases, and never mutate saved analyses to repair projections.

- Students reuse parent contacts; save_student_directory_with_transfer atomically checks admin/version and saves names/classes. Exact source links retain card grades and names across transfers/renames. Deletion removes contacts only; exams block it.




- Committees live in committee_cycles/*; old committee_* tables are a read-only archive linked by committee_sessions.legacy_id, so moves never duplicate; blank cycle dates/counts are derived at read time (effectiveCycle) and never saved.
