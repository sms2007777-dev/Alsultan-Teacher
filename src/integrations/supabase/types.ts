export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      absence_deduction_decisions: {
        Row: {
          absence_dates: string[]
          closing_text: string
          created_at: string
          created_by: string
          decision_date: string
          grade: string
          id: string
          is_staff: boolean
          job_number: string
          letter_text: string
          national_id: string
          person_id: string
          person_name: string
          principal_name: string
          rank: string
          school_name: string
          specialty: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          absence_dates: string[]
          closing_text?: string
          created_at?: string
          created_by?: string
          decision_date?: string
          grade?: string
          id?: string
          is_staff?: boolean
          job_number?: string
          letter_text: string
          national_id?: string
          person_id: string
          person_name: string
          principal_name?: string
          rank?: string
          school_name?: string
          specialty?: string
          updated_at?: string
        }
        Update: {
          absence_dates?: string[]
          closing_text?: string
          created_at?: string
          created_by?: string
          decision_date?: string
          grade?: string
          id?: string
          is_staff?: boolean
          job_number?: string
          letter_text?: string
          national_id?: string
          person_id?: string
          person_name?: string
          principal_name?: string
          rank?: string
          school_name?: string
          specialty?: string
          updated_at?: string
        }
        Relationships: []
      }
      absence_deduction_settings: {
        Row: {
          id: number
          letter_text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          letter_text?: string
          updated_at?: string
        }
        Update: {
          id?: number
          letter_text?: string
          updated_at?: string
        }
        Relationships: []
      }
      accountability_records: {
        Row: {
          created_at: string
          created_by: string | null
          date_to: string | null
          days: number | null
          id: string
          is_staff: boolean
          kind: string
          late_duration: string
          late_type: string
          minutes_no: number | null
          national_id: string
          person_id: string | null
          person_name: string
          position: string
          record_date: string
          updated_at: string
          values: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date_to?: string | null
          days?: number | null
          id?: string
          is_staff?: boolean
          kind: string
          late_duration?: string
          late_type?: string
          minutes_no?: number | null
          national_id?: string
          person_id?: string | null
          person_name?: string
          position?: string
          record_date?: string
          updated_at?: string
          values?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date_to?: string | null
          days?: number | null
          id?: string
          is_staff?: boolean
          kind?: string
          late_duration?: string
          late_type?: string
          minutes_no?: number | null
          national_id?: string
          person_id?: string | null
          person_name?: string
          position?: string
          record_date?: string
          updated_at?: string
          values?: NonNullable<Json>
        }
        Relationships: []
      }
      accountability_templates: {
        Row: {
          fields: NonNullable<Json>
          file_name: string
          kind: string
          path: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          fields?: NonNullable<Json>
          file_name?: string
          kind: string
          path?: string
          updated_at?: string
        }
        Update: {
          fields?: NonNullable<Json>
          file_name?: string
          kind?: string
          path?: string
          updated_at?: string
        }
        Relationships: []
      }
      admin_followup_marks: {
        Row: {
          id: string
          mark_date: string
          note: string
          role_code: string
          status: string
          task_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          mark_date?: string
          note?: string
          role_code: string
          status?: string
          task_id: string
          updated_at?: string
        }
        Update: {
          id?: string
          mark_date?: string
          note?: string
          role_code?: string
          status?: string
          task_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_followup_marks_role_code_fkey"
            columns: ["role_code"]
            isOneToOne: false
            referencedRelation: "admin_followup_roles"
            referencedColumns: ["code"]
          },
        ]
      }
      admin_followup_roles: {
        Row: {
          code: string
          file_name: string
          person_name: string
          tasks: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          file_name?: string
          person_name?: string
          tasks?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          code?: string
          file_name?: string
          person_name?: string
          tasks?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      admin_notifications: {
        Row: {
          body: string
          created_at: string
          created_by_email: string
          details: NonNullable<Json>
          id: string
          is_read: boolean
          kind: string
          sub_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          created_by_email?: string
          details?: NonNullable<Json>
          id?: string
          is_read?: boolean
          kind?: string
          sub_id?: string | null
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by_email?: string
          details?: NonNullable<Json>
          id?: string
          is_read?: boolean
          kind?: string
          sub_id?: string | null
          title?: string
        }
        Relationships: []
      }
      agenda_notes: {
        Row: {
          day: string
          note: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          day: string
          note?: string
          updated_at?: string
        }
        Update: {
          day?: string
          note?: string
          updated_at?: string
        }
        Relationships: []
      }
      agenda_tasks: {
        Row: {
          cancelled: boolean
          completed_at: string | null
          created_by: string
          due_date: string
          files: NonNullable<Json>
          id: string
          kind: string
          link: string
          owner_name: string
          person_key: string
          priority: string
          report: string
          status: string
          template_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cancelled?: boolean
          completed_at?: string | null
          created_by?: string
          due_date: string
          files?: NonNullable<Json>
          id?: string
          kind?: string
          link?: string
          owner_name?: string
          person_key?: string
          priority?: string
          report?: string
          status?: string
          template_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          cancelled?: boolean
          completed_at?: string | null
          created_by?: string
          due_date?: string
          files?: NonNullable<Json>
          id?: string
          kind?: string
          link?: string
          owner_name?: string
          person_key?: string
          priority?: string
          report?: string
          status?: string
          template_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agenda_tasks_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "agenda_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      agenda_templates: {
        Row: {
          created_by: string
          ends_on: string | null
          id: string
          kind: string
          owner_name: string
          person_key: string
          priority: string
          starts_on: string
          title: string
          updated_at: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          created_by?: string
          ends_on?: string | null
          id?: string
          kind?: string
          owner_name?: string
          person_key?: string
          priority?: string
          starts_on: string
          title: string
          updated_at?: string
          weekday: number
        }
        Update: {
          created_by?: string
          ends_on?: string | null
          id?: string
          kind?: string
          owner_name?: string
          person_key?: string
          priority?: string
          starts_on?: string
          title?: string
          updated_at?: string
          weekday?: number
        }
        Relationships: []
      }
      ai_cache: {
        Row: {
          created_at: string
          key: string
          response: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          key: string
          response: string
        }
        Update: {
          created_at?: string
          key?: string
          response?: string
        }
        Relationships: []
      }
      assignments: {
        Row: {
          academic_year: number
          acknowledged_at: string | null
          acknowledged_by: string | null
          body: string
          category: string
          created_at: string
          decision_date: string
          decision_no: string
          end_date: string | null
          expires_on: string | null
          id: string
          person_name: string
          signed: boolean
          start_date: string | null
          task: string
          tasks: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          academic_year?: number
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          body?: string
          category: string
          created_at?: string
          decision_date?: string
          decision_no?: string
          end_date?: string | null
          expires_on?: string | null
          id?: string
          person_name: string
          signed?: boolean
          start_date?: string | null
          task: string
          tasks?: NonNullable<Json>
        }
        Update: {
          academic_year?: number
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          body?: string
          category?: string
          created_at?: string
          decision_date?: string
          decision_no?: string
          end_date?: string | null
          expires_on?: string | null
          id?: string
          person_name?: string
          signed?: boolean
          start_date?: string | null
          task?: string
          tasks?: NonNullable<Json>
        }
        Relationships: []
      }
      attendance_daily_notes: {
        Row: {
          attendance_date: string
          is_staff: boolean
          note: string
          person_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attendance_date: string
          is_staff: boolean
          note?: string
          person_id: string
          updated_at?: string
        }
        Update: {
          attendance_date?: string
          is_staff?: boolean
          note?: string
          person_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      attendance_day_modes: {
        Row: {
          mode: string
          work_date: string
        }
        ComputedFields: never
        Insert: {
          mode?: string
          work_date: string
        }
        Update: {
          mode?: string
          work_date?: string
        }
        Relationships: []
      }
      attendance_import_entries: {
        Row: {
          arrival_time: string | null
          attendance_date: string
          created_at: string
          departure_corrected_at: string | null
          departure_date: string | null
          departure_time: string | null
          id: string
          imported_by: string
          is_staff: boolean
          minutes: number
          person_id: string
          person_name: string
          season: string
          shift_start: string
          source_hash: string
          source_name: string
          status: string
        }
        ComputedFields: never
        Insert: {
          arrival_time?: string | null
          attendance_date: string
          created_at?: string
          departure_corrected_at?: string | null
          departure_date?: string | null
          departure_time?: string | null
          id?: string
          imported_by: string
          is_staff: boolean
          minutes?: number
          person_id: string
          person_name: string
          season: string
          shift_start: string
          source_hash: string
          source_name: string
          status: string
        }
        Update: {
          arrival_time?: string | null
          attendance_date?: string
          created_at?: string
          departure_corrected_at?: string | null
          departure_date?: string | null
          departure_time?: string | null
          id?: string
          imported_by?: string
          is_staff?: boolean
          minutes?: number
          person_id?: string
          person_name?: string
          season?: string
          shift_start?: string
          source_hash?: string
          source_name?: string
          status?: string
        }
        Relationships: []
      }
      attendance_roster_exclusions: {
        Row: {
          excluded: boolean
          is_staff: boolean
          person_id: string
          scope: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          excluded?: boolean
          is_staff: boolean
          person_id: string
          scope: string
          updated_at?: string
        }
        Update: {
          excluded?: boolean
          is_staff?: boolean
          person_id?: string
          scope?: string
          updated_at?: string
        }
        Relationships: []
      }
      attendance_settings: {
        Row: {
          active_season: string
          id: number
          summer_end: string
          summer_from: string | null
          summer_start: string
          updated_at: string
          winter_end: string
          winter_from: string | null
          winter_start: string
        }
        ComputedFields: never
        Insert: {
          active_season?: string
          id?: number
          summer_end?: string
          summer_from?: string | null
          summer_start?: string
          updated_at?: string
          winter_end?: string
          winter_from?: string | null
          winter_start?: string
        }
        Update: {
          active_season?: string
          id?: number
          summer_end?: string
          summer_from?: string | null
          summer_start?: string
          updated_at?: string
          winter_end?: string
          winter_from?: string | null
          winter_start?: string
        }
        Relationships: []
      }
      circular_events: {
        Row: {
          actor_name: string
          circular_id: string
          circular_title: string
          created_at: string
          event: string
          id: string
          signature: string | null
          user_id: string
          verify_code: string | null
        }
        ComputedFields: never
        Insert: {
          actor_name?: string
          circular_id: string
          circular_title?: string
          created_at?: string
          event: string
          id?: string
          signature?: string | null
          user_id: string
          verify_code?: string | null
        }
        Update: {
          actor_name?: string
          circular_id?: string
          circular_title?: string
          created_at?: string
          event?: string
          id?: string
          signature?: string | null
          user_id?: string
          verify_code?: string | null
        }
        Relationships: []
      }
      circular_letters: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          deputy_name: string
          deputy_title: string
          id: string
          letter_date: string
          letter_no: string
          recipient: string
          signers: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          created_by?: string | null
          deputy_name?: string
          deputy_title?: string
          id?: string
          letter_date?: string
          letter_no?: string
          recipient?: string
          signers?: string
          subject?: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          deputy_name?: string
          deputy_title?: string
          id?: string
          letter_date?: string
          letter_no?: string
          recipient?: string
          signers?: string
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      circular_recipients: {
        Row: {
          circular_id: string
          created_at: string
          id: string
          person_kind: string
          person_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          circular_id: string
          created_at?: string
          id?: string
          person_kind?: string
          person_name?: string
          user_id: string
        }
        Update: {
          circular_id?: string
          created_at?: string
          id?: string
          person_kind?: string
          person_name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "circular_recipients_circular_id_fkey"
            columns: ["circular_id"]
            isOneToOne: false
            referencedRelation: "circulars"
            referencedColumns: ["id"]
          },
        ]
      }
      circulars: {
        Row: {
          attachments: NonNullable<Json>
          audience: string
          circular_date: string
          circular_no: number | null
          circular_ref: string | null
          content: string
          created_at: string
          created_by: string | null
          file_name: string
          file_path: string
          id: string
          internal_letter: boolean
          letter_stamp: boolean
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          audience?: string
          circular_date?: string
          circular_no?: number | null
          circular_ref?: string | null
          content?: string
          created_at?: string
          created_by?: string | null
          file_name?: string
          file_path?: string
          id?: string
          internal_letter?: boolean
          letter_stamp?: boolean
          title?: string
          updated_at?: string
        }
        Update: {
          attachments?: NonNullable<Json>
          audience?: string
          circular_date?: string
          circular_no?: number | null
          circular_ref?: string | null
          content?: string
          created_at?: string
          created_by?: string | null
          file_name?: string
          file_path?: string
          id?: string
          internal_letter?: boolean
          letter_stamp?: boolean
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      class_visit_plan_entries: {
        Row: {
          allow_date_duplicate: boolean
          allow_teacher_duplicate: boolean
          created_at: string
          day_name: string
          id: string
          plan_id: string
          signature: string
          teacher_id: string | null
          updated_at: string
          visit_date: string | null
          visit_no: number
        }
        ComputedFields: never
        Insert: {
          allow_date_duplicate?: boolean
          allow_teacher_duplicate?: boolean
          created_at?: string
          day_name?: string
          id?: string
          plan_id: string
          signature?: string
          teacher_id?: string | null
          updated_at?: string
          visit_date?: string | null
          visit_no: number
        }
        Update: {
          allow_date_duplicate?: boolean
          allow_teacher_duplicate?: boolean
          created_at?: string
          day_name?: string
          id?: string
          plan_id?: string
          signature?: string
          teacher_id?: string | null
          updated_at?: string
          visit_date?: string | null
          visit_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "class_visit_plan_entries_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "class_visit_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_visit_plan_entries_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      class_visit_plans: {
        Row: {
          academic_year: string
          created_at: string
          created_by: string | null
          id: string
          is_approved: boolean
          semester: number
          updated_at: string
          visit_count: number
          visit_round: number
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_approved?: boolean
          semester: number
          updated_at?: string
          visit_count?: number
          visit_round?: number
        }
        Update: {
          academic_year?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_approved?: boolean
          semester?: number
          updated_at?: string
          visit_count?: number
          visit_round?: number
        }
        Relationships: []
      }
      class_visits: {
        Row: {
          analysis: Json | null
          created_at: string
          created_by: string | null
          grade: string
          id: string
          info: NonNullable<Json>
          max_total: number
          notes: string
          scores: NonNullable<Json>
          section: string
          students_absent: number | null
          students_present: number | null
          students_total: number | null
          subject: string
          teacher_id: string
          template_id: string | null
          template_snapshot: NonNullable<Json>
          topic: string
          total: number
          updated_at: string
          visit_date: string
        }
        ComputedFields: never
        Insert: {
          analysis?: Json | null
          created_at?: string
          created_by?: string | null
          grade?: string
          id?: string
          info?: NonNullable<Json>
          max_total?: number
          notes?: string
          scores?: NonNullable<Json>
          section?: string
          students_absent?: number | null
          students_present?: number | null
          students_total?: number | null
          subject?: string
          teacher_id: string
          template_id?: string | null
          template_snapshot?: NonNullable<Json>
          topic?: string
          total?: number
          updated_at?: string
          visit_date?: string
        }
        Update: {
          analysis?: Json | null
          created_at?: string
          created_by?: string | null
          grade?: string
          id?: string
          info?: NonNullable<Json>
          max_total?: number
          notes?: string
          scores?: NonNullable<Json>
          section?: string
          students_absent?: number | null
          students_present?: number | null
          students_total?: number | null
          subject?: string
          teacher_id?: string
          template_id?: string | null
          template_snapshot?: NonNullable<Json>
          topic?: string
          total?: number
          updated_at?: string
          visit_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_visits_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_visits_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "visit_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      classes: {
        Row: {
          academic_year: string
          capacity: number
          created_at: string
          grade: string
          homeroom_teacher_id: string | null
          id: string
          name: string
          section: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year: string
          capacity?: number
          created_at?: string
          grade: string
          homeroom_teacher_id?: string | null
          id?: string
          name?: string
          section: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          capacity?: number
          created_at?: string
          grade?: string
          homeroom_teacher_id?: string | null
          id?: string
          name?: string
          section?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "classes_homeroom_teacher_id_fkey"
            columns: ["homeroom_teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      committee_actions: {
        Row: {
          completed_at: string | null
          created_at: string
          cycle_id: string
          due_date: string
          files: NonNullable<Json>
          id: string
          link: string
          owner_id: string | null
          owner_name: string
          person_key: string
          report: string
          session_id: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          cycle_id: string
          due_date: string
          files?: NonNullable<Json>
          id?: string
          link?: string
          owner_id?: string | null
          owner_name: string
          person_key: string
          report?: string
          session_id?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          cycle_id?: string
          due_date?: string
          files?: NonNullable<Json>
          id?: string
          link?: string
          owner_id?: string | null
          owner_name?: string
          person_key?: string
          report?: string
          session_id?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "committee_actions_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "committee_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "committee_actions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "committee_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      committee_closing_reports: {
        Row: {
          created_at: string
          created_by: string
          cycle_id: string
          id: string
          snapshot: NonNullable<Json>
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          cycle_id: string
          id?: string
          snapshot: NonNullable<Json>
          title: string
        }
        Update: {
          created_at?: string
          created_by?: string
          cycle_id?: string
          id?: string
          snapshot?: NonNullable<Json>
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "committee_closing_reports_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "committee_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      committee_cycle_members: {
        Row: {
          created_at: string
          cycle_id: string
          id: string
          job_title: string
          member_role: string
          person_key: string
          person_name: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cycle_id: string
          id?: string
          job_title?: string
          member_role?: string
          person_key: string
          person_name: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          cycle_id?: string
          id?: string
          job_title?: string
          member_role?: string
          person_key?: string
          person_name?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "committee_cycle_members_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "committee_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      committee_cycles: {
        Row: {
          academic_year: number
          active: boolean
          cadence: string
          committee_code: string
          created_at: string
          duties: string
          ends_on: string | null
          goals: NonNullable<Json>
          id: string
          name: string
          required_meetings: number
          starts_on: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: number
          active?: boolean
          cadence?: string
          committee_code: string
          created_at?: string
          duties?: string
          ends_on?: string | null
          goals?: NonNullable<Json>
          id?: string
          name: string
          required_meetings?: number
          starts_on?: string | null
          updated_at?: string
        }
        Update: {
          academic_year?: number
          active?: boolean
          cadence?: string
          committee_code?: string
          created_at?: string
          duties?: string
          ends_on?: string | null
          goals?: NonNullable<Json>
          id?: string
          name?: string
          required_meetings?: number
          starts_on?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      committee_meetings: {
        Row: {
          agenda: string
          attendees: NonNullable<Json>
          committee_code: string
          created_at: string
          decisions: string
          id: string
          meeting_date: string
          title: string
        }
        ComputedFields: never
        Insert: {
          agenda?: string
          attendees?: NonNullable<Json>
          committee_code: string
          created_at?: string
          decisions?: string
          id?: string
          meeting_date: string
          title?: string
        }
        Update: {
          agenda?: string
          attendees?: NonNullable<Json>
          committee_code?: string
          created_at?: string
          decisions?: string
          id?: string
          meeting_date?: string
          title?: string
        }
        Relationships: []
      }
      committee_members: {
        Row: {
          committee_code: string
          created_at: string
          id: string
          member_role: string
          person_name: string
        }
        ComputedFields: never
        Insert: {
          committee_code: string
          created_at?: string
          id?: string
          member_role?: string
          person_name: string
        }
        Update: {
          committee_code?: string
          created_at?: string
          id?: string
          member_role?: string
          person_name?: string
        }
        Relationships: []
      }
      committee_reminder_notifications: {
        Row: {
          body: string
          created_at: string
          cycle_id: string
          id: string
          kind: string
          read_at: string | null
          reminder_key: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          cycle_id: string
          id?: string
          kind: string
          read_at?: string | null
          reminder_key: string
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          cycle_id?: string
          id?: string
          kind?: string
          read_at?: string | null
          reminder_key?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "committee_reminder_notifications_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "committee_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      committee_sessions: {
        Row: {
          agenda: string
          attendees: NonNullable<Json>
          created_at: string
          cycle_id: string
          decisions: string
          duration_minutes: number
          files: NonNullable<Json>
          id: string
          legacy_id: string | null
          meeting_no: number
          minutes: string
          starts_at: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agenda?: string
          attendees?: NonNullable<Json>
          created_at?: string
          cycle_id: string
          decisions?: string
          duration_minutes?: number
          files?: NonNullable<Json>
          id?: string
          legacy_id?: string | null
          meeting_no?: number
          minutes?: string
          starts_at: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          agenda?: string
          attendees?: NonNullable<Json>
          created_at?: string
          cycle_id?: string
          decisions?: string
          duration_minutes?: number
          files?: NonNullable<Json>
          id?: string
          legacy_id?: string | null
          meeting_no?: number
          minutes?: string
          starts_at?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "committee_sessions_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "committee_cycles"
            referencedColumns: ["id"]
          },
        ]
      }
      committee_tasks: {
        Row: {
          committee_code: string
          created_at: string
          done: boolean
          id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          committee_code: string
          created_at?: string
          done?: boolean
          id?: string
          title: string
        }
        Update: {
          committee_code?: string
          created_at?: string
          done?: boolean
          id?: string
          title?: string
        }
        Relationships: []
      }
      communication_batches: {
        Row: {
          created_at: string
          id: string
          status: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          status?: string
          title: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          status?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      communication_contacts: {
        Row: {
          category: string
          full_name: string
          grade: string
          id: string
          phone: string
          result_links: NonNullable<Json>
          source_key: string | null
          student_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          full_name: string
          grade?: string
          id?: string
          phone?: string
          result_links?: NonNullable<Json>
          source_key?: string | null
          student_name?: string
          updated_at?: string
        }
        Update: {
          category?: string
          full_name?: string
          grade?: string
          id?: string
          phone?: string
          result_links?: NonNullable<Json>
          source_key?: string | null
          student_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      communication_messages: {
        Row: {
          batch_id: string
          body: string
          confirmed_at: string | null
          created_at: string
          id: string
          kind: string
          opened_at: string | null
          phone: string
          recipient_key: string
          recipient_name: string
          sequence: number
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id: string
          body: string
          confirmed_at?: string | null
          created_at?: string
          id?: string
          kind: string
          opened_at?: string | null
          phone: string
          recipient_key: string
          recipient_name: string
          sequence: number
          status?: string
          user_id: string
        }
        Update: {
          batch_id?: string
          body?: string
          confirmed_at?: string | null
          created_at?: string
          id?: string
          kind?: string
          opened_at?: string | null
          phone?: string
          recipient_key?: string
          recipient_name?: string
          sequence?: number
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "communication_messages_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "communication_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      communication_settings: {
        Row: {
          allow_edit: boolean
          country_code: string
          school_name: string
          signature: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allow_edit?: boolean
          country_code?: string
          school_name?: string
          signature?: string
          user_id: string
        }
        Update: {
          allow_edit?: boolean
          country_code?: string
          school_name?: string
          signature?: string
          user_id?: string
        }
        Relationships: []
      }
      communication_templates: {
        Row: {
          body: string
          id: string
          kind: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          id?: string
          kind: string
          user_id: string
        }
        Update: {
          body?: string
          id?: string
          kind?: string
          user_id?: string
        }
        Relationships: []
      }
      community_records: {
        Row: {
          created_at: string
          created_by: string
          data: NonNullable<Json>
          id: string
          register_id: string
          section: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          data?: NonNullable<Json>
          id?: string
          register_id: string
          section: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          data?: NonNullable<Json>
          id?: string
          register_id?: string
          section?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_records_register_id_fkey"
            columns: ["register_id"]
            isOneToOne: false
            referencedRelation: "community_registers"
            referencedColumns: ["id"]
          },
        ]
      }
      community_registers: {
        Row: {
          academic_year: string
          created_at: string
          created_by: string
          id: string
          parent_survey_expires_at: string | null
          parent_survey_hash: string | null
          parent_survey_open: boolean
          settings: NonNullable<Json>
          survey_expires_at: string | null
          survey_hash: string | null
          survey_open: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year: string
          created_at?: string
          created_by: string
          id?: string
          parent_survey_expires_at?: string | null
          parent_survey_hash?: string | null
          parent_survey_open?: boolean
          settings?: NonNullable<Json>
          survey_expires_at?: string | null
          survey_hash?: string | null
          survey_open?: boolean
          updated_at?: string
        }
        Update: {
          academic_year?: string
          created_at?: string
          created_by?: string
          id?: string
          parent_survey_expires_at?: string | null
          parent_survey_hash?: string | null
          parent_survey_open?: boolean
          settings?: NonNullable<Json>
          survey_expires_at?: string | null
          survey_hash?: string | null
          survey_open?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      community_responses: {
        Row: {
          answers: NonNullable<Json>
          created_at: string
          id: string
          register_id: string
          respondent_type: string
          submission_id: string
        }
        ComputedFields: never
        Insert: {
          answers: NonNullable<Json>
          created_at?: string
          id?: string
          register_id: string
          respondent_type: string
          submission_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          created_at?: string
          id?: string
          register_id?: string
          respondent_type?: string
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_responses_register_id_fkey"
            columns: ["register_id"]
            isOneToOne: false
            referencedRelation: "community_registers"
            referencedColumns: ["id"]
          },
        ]
      }
      conduct_acknowledgments: {
        Row: {
          ack_date: string
          created_at: string
          created_by: string | null
          id: string
          person_key: string
          recorder_name: string
        }
        ComputedFields: never
        Insert: {
          ack_date?: string
          created_at?: string
          created_by?: string | null
          id?: string
          person_key: string
          recorder_name?: string
        }
        Update: {
          ack_date?: string
          created_at?: string
          created_by?: string | null
          id?: string
          person_key?: string
          recorder_name?: string
        }
        Relationships: []
      }
      conduct_behavior_notes: {
        Row: {
          action: string
          axis: string
          created_at: string
          created_by: string | null
          description: string
          id: string
          note_date: string
          person_key: string
          recorder_name: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          axis: string
          created_at?: string
          created_by?: string | null
          description: string
          id?: string
          note_date?: string
          person_key: string
          recorder_name?: string
          status?: string
          updated_at?: string
        }
        Update: {
          action?: string
          axis?: string
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          note_date?: string
          person_key?: string
          recorder_name?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      conduct_conflict_disclosures: {
        Row: {
          created_at: string
          created_by: string | null
          decision: string
          description: string
          disclosure_date: string
          id: string
          kind: string
          person_key: string
          recorder_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          decision?: string
          description: string
          disclosure_date?: string
          id?: string
          kind: string
          person_key: string
          recorder_name?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          decision?: string
          description?: string
          disclosure_date?: string
          id?: string
          kind?: string
          person_key?: string
          recorder_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      conduct_followups: {
        Row: {
          created_at: string
          created_by: string | null
          follower_name: string
          follower_role: string
          followup_date: string
          id: string
          improvements: string
          items: NonNullable<Json>
          manual_name: string
          manual_national_id: string
          manual_specialization: string
          recommendations: string
          strengths: string
          teacher_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          follower_name?: string
          follower_role?: string
          followup_date?: string
          id?: string
          improvements?: string
          items?: NonNullable<Json>
          manual_name?: string
          manual_national_id?: string
          manual_specialization?: string
          recommendations?: string
          strengths?: string
          teacher_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          follower_name?: string
          follower_role?: string
          followup_date?: string
          id?: string
          improvements?: string
          items?: NonNullable<Json>
          manual_name?: string
          manual_national_id?: string
          manual_specialization?: string
          recommendations?: string
          strengths?: string
          teacher_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conduct_followups_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      conduct_monthly_evaluations: {
        Row: {
          alert: boolean
          completed: boolean
          created_at: string
          created_by: string | null
          evaluator_name: string
          id: string
          items: NonNullable<Json>
          month: string
          percentage: number | null
          person_key: string
          recommendations: string
          revision: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          alert?: boolean
          completed?: boolean
          created_at?: string
          created_by?: string | null
          evaluator_name?: string
          id?: string
          items?: NonNullable<Json>
          month: string
          percentage?: number | null
          person_key: string
          recommendations?: string
          revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          alert?: boolean
          completed?: boolean
          created_at?: string
          created_by?: string | null
          evaluator_name?: string
          id?: string
          items?: NonNullable<Json>
          month?: string
          percentage?: number | null
          person_key?: string
          recommendations?: string
          revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      conduct_settings: {
        Row: {
          id: number
          items: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          items?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          id?: number
          items?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      curriculum_actions: {
        Row: {
          academic_year: string
          action: string
          created_at: string
          created_by: string | null
          followup: string
          id: string
          issue: string
          resolved_at: string | null
          semester: number
          status: string
          teacher_id: string
          updated_at: string
          week_no: number | null
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          action: string
          created_at?: string
          created_by?: string | null
          followup?: string
          id?: string
          issue?: string
          resolved_at?: string | null
          semester?: number
          status?: string
          teacher_id: string
          updated_at?: string
          week_no?: number | null
        }
        Update: {
          academic_year?: string
          action?: string
          created_at?: string
          created_by?: string | null
          followup?: string
          id?: string
          issue?: string
          resolved_at?: string | null
          semester?: number
          status?: string
          teacher_id?: string
          updated_at?: string
          week_no?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "curriculum_actions_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      curriculum_executions: {
        Row: {
          ahead_agrees: boolean | null
          created_at: string
          edit_mode: string
          exec_date: string
          history: NonNullable<Json>
          id: string
          lesson_id: string
          note: string
          recorded_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ahead_agrees?: boolean | null
          created_at?: string
          edit_mode?: string
          exec_date?: string
          history?: NonNullable<Json>
          id?: string
          lesson_id: string
          note?: string
          recorded_by?: string | null
          status: string
          updated_at?: string
        }
        Update: {
          ahead_agrees?: boolean | null
          created_at?: string
          edit_mode?: string
          exec_date?: string
          history?: NonNullable<Json>
          id?: string
          lesson_id?: string
          note?: string
          recorded_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "curriculum_executions_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: true
            referencedRelation: "curriculum_lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      curriculum_justifications: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          lesson_id: string
          teacher_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind: string
          lesson_id: string
          teacher_id: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          lesson_id?: string
          teacher_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "curriculum_justifications_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "curriculum_lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "curriculum_justifications_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      curriculum_lessons: {
        Row: {
          created_at: string
          id: string
          lesson_date: string | null
          pages: string
          periods: number
          plan_id: string
          seq: number
          title: string
          unit: string
          week_no: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lesson_date?: string | null
          pages?: string
          periods?: number
          plan_id: string
          seq?: number
          title: string
          unit?: string
          week_no?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          lesson_date?: string | null
          pages?: string
          periods?: number
          plan_id?: string
          seq?: number
          title?: string
          unit?: string
          week_no?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "curriculum_lessons_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "curriculum_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      curriculum_plans: {
        Row: {
          academic_year: string
          created_at: string
          created_by: string | null
          file_name: string
          grade: string
          id: string
          is_approved: boolean
          section: string
          semester: number
          subject: string
          teacher_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          created_at?: string
          created_by?: string | null
          file_name?: string
          grade: string
          id?: string
          is_approved?: boolean
          section: string
          semester?: number
          subject: string
          teacher_id: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          created_at?: string
          created_by?: string | null
          file_name?: string
          grade?: string
          id?: string
          is_approved?: boolean
          section?: string
          semester?: number
          subject?: string
          teacher_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "curriculum_plans_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_committees: {
        Row: {
          brief: string
          code: string
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          brief?: string
          code: string
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          brief?: string
          code?: string
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      delivery_exclusions: {
        Row: {
          created_at: string
          name: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          name?: string
          role?: string
          user_id: string
        }
        Update: {
          created_at?: string
          name?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      delivery_followups: {
        Row: {
          columns: NonNullable<Json>
          created_at: string
          created_by: string | null
          due_date: string | null
          entries: NonNullable<Json>
          excluded: NonNullable<Json>
          followup_date: string
          id: string
          notes: string
          preset: string | null
          title: string
          updated_at: string
          with_signature: boolean
        }
        ComputedFields: never
        Insert: {
          columns?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          entries?: NonNullable<Json>
          excluded?: NonNullable<Json>
          followup_date?: string
          id?: string
          notes?: string
          preset?: string | null
          title?: string
          updated_at?: string
          with_signature?: boolean
        }
        Update: {
          columns?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          entries?: NonNullable<Json>
          excluded?: NonNullable<Json>
          followup_date?: string
          id?: string
          notes?: string
          preset?: string | null
          title?: string
          updated_at?: string
          with_signature?: boolean
        }
        Relationships: []
      }
      diagnostic_actions: {
        Row: {
          created_at: string
          created_by: string
          id: string
          kind: string
          outcome_id: string
          plans: NonNullable<Json>
          prior: boolean
          rate: number | null
          remeasure_date: string
          remeasure_test_id: string | null
          responsible: string
          section: string
          start_date: string
          status: string
          students: NonNullable<Json>
          test_id: string
          threshold: number
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          kind: string
          outcome_id: string
          plans?: NonNullable<Json>
          prior?: boolean
          rate?: number | null
          remeasure_date: string
          remeasure_test_id?: string | null
          responsible: string
          section: string
          start_date: string
          status?: string
          students: NonNullable<Json>
          test_id: string
          threshold: number
          updated_at?: string
          version?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          outcome_id?: string
          plans?: NonNullable<Json>
          prior?: boolean
          rate?: number | null
          remeasure_date?: string
          remeasure_test_id?: string | null
          responsible?: string
          section?: string
          start_date?: string
          status?: string
          students?: NonNullable<Json>
          test_id?: string
          threshold?: number
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_actions_outcome_id_fkey"
            columns: ["outcome_id"]
            isOneToOne: false
            referencedRelation: "learning_outcomes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_actions_remeasure_test_id_fkey"
            columns: ["remeasure_test_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_actions_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_applications"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostic_application_students: {
        Row: {
          application_id: string
          name: string
          section: string
          student_id: string
          token_hash: string | null
        }
        ComputedFields: never
        Insert: {
          application_id: string
          name: string
          section: string
          student_id: string
          token_hash?: string | null
        }
        Update: {
          application_id?: string
          name?: string
          section?: string
          student_id?: string
          token_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_application_students_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_applications"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostic_applications: {
        Row: {
          academic_year: number
          created_at: string
          created_by: string
          grade: number
          id: string
          methods: string[]
          open: boolean
          questions: NonNullable<Json>
          subject: string
          title: string
        }
        ComputedFields: never
        Insert: {
          academic_year: number
          created_at?: string
          created_by: string
          grade: number
          id: string
          methods: string[]
          open?: boolean
          questions: NonNullable<Json>
          subject: string
          title: string
        }
        Update: {
          academic_year?: number
          created_at?: string
          created_by?: string
          grade?: number
          id?: string
          methods?: string[]
          open?: boolean
          questions?: NonNullable<Json>
          subject?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_applications_id_fkey"
            columns: ["id"]
            isOneToOne: true
            referencedRelation: "diagnostic_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostic_attempts: {
        Row: {
          answers: NonNullable<Json>
          application_id: string
          created_at: string
          id: string
          method: string
          pages: number[]
          scores: NonNullable<Json>
          student_id: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          application_id: string
          created_at?: string
          id?: string
          method: string
          pages?: number[]
          scores?: NonNullable<Json>
          student_id: string
          updated_at?: string
          version?: number
        }
        Update: {
          answers?: NonNullable<Json>
          application_id?: string
          created_at?: string
          id?: string
          method?: string
          pages?: number[]
          scores?: NonNullable<Json>
          student_id?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_attempts_application_id_student_id_fkey"
            columns: ["application_id", "student_id"]
            isOneToOne: true
            referencedRelation: "diagnostic_application_students"
            referencedColumns: ["application_id", "student_id"]
          },
        ]
      }
      diagnostic_question_outcomes: {
        Row: {
          outcome_id: string
          prior: boolean
          question_id: string
        }
        ComputedFields: never
        Insert: {
          outcome_id: string
          prior?: boolean
          question_id: string
        }
        Update: {
          outcome_id?: string
          prior?: boolean
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_question_outcomes_outcome_id_fkey"
            columns: ["outcome_id"]
            isOneToOne: false
            referencedRelation: "learning_outcomes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_question_outcomes_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_test_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostic_settings: {
        Row: {
          id: boolean
          mastery_threshold: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          mastery_threshold?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          mastery_threshold?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      diagnostic_test_lessons: {
        Row: {
          lesson_id: string
          test_id: string
        }
        ComputedFields: never
        Insert: {
          lesson_id: string
          test_id: string
        }
        Update: {
          lesson_id?: string
          test_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_test_lessons_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "textbook_lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_test_lessons_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostic_test_questions: {
        Row: {
          bank_id: string | null
          id: string
          marks: number
          qtype: string
          sort: number
          test_id: string
          text: string
        }
        ComputedFields: never
        Insert: {
          bank_id?: string | null
          id?: string
          marks: number
          qtype?: string
          sort?: number
          test_id: string
          text: string
        }
        Update: {
          bank_id?: string | null
          id?: string
          marks?: number
          qtype?: string
          sort?: number
          test_id?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_test_questions_bank_id_fkey"
            columns: ["bank_id"]
            isOneToOne: false
            referencedRelation: "question_bank"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_test_questions_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostic_tests: {
        Row: {
          academic_year: number
          approved_at: string | null
          approved_by: string | null
          copied_from: string | null
          created_at: string
          created_by: string
          grade: number
          id: string
          include_previous: boolean
          kind: string
          list_id: string
          occasion: string
          sections: string[]
          status: string
          target_students: string[] | null
          title: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          academic_year?: number
          approved_at?: string | null
          approved_by?: string | null
          copied_from?: string | null
          created_at?: string
          created_by: string
          grade: number
          id?: string
          include_previous?: boolean
          kind: string
          list_id: string
          occasion?: string
          sections: string[]
          status?: string
          target_students?: string[] | null
          title: string
          updated_at?: string
          version?: number
        }
        Update: {
          academic_year?: number
          approved_at?: string | null
          approved_by?: string | null
          copied_from?: string | null
          created_at?: string
          created_by?: string
          grade?: number
          id?: string
          include_previous?: boolean
          kind?: string
          list_id?: string
          occasion?: string
          sections?: string[]
          status?: string
          target_students?: string[] | null
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_tests_copied_from_fkey"
            columns: ["copied_from"]
            isOneToOne: false
            referencedRelation: "diagnostic_tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_tests_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "learning_outcome_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      doc_request_links: {
        Row: {
          active: boolean
          created_at: string
          expires_on: string | null
          request_id: string
          scope: string
          token: string
          token_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          expires_on?: string | null
          request_id: string
          scope?: string
          token: string
          token_hash: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          expires_on?: string | null
          request_id?: string
          scope?: string
          token?: string
          token_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "doc_request_links_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: true
            referencedRelation: "doc_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      doc_requests: {
        Row: {
          allow_image: boolean
          allow_multiple: boolean
          allow_pdf: boolean
          allow_update: boolean
          audience: string
          closed: boolean
          created_at: string
          created_by: string | null
          description: string
          due_date: string
          expected_count: number | null
          id: string
          reminder_at: string | null
          reminder_targets: string[]
          start_date: string
          target_all: boolean
          targets: string[]
          title: string
          token_hash: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_image?: boolean
          allow_multiple?: boolean
          allow_pdf?: boolean
          allow_update?: boolean
          audience: string
          closed?: boolean
          created_at?: string
          created_by?: string | null
          description?: string
          due_date: string
          expected_count?: number | null
          id?: string
          reminder_at?: string | null
          reminder_targets?: string[]
          start_date?: string
          target_all?: boolean
          targets?: string[]
          title: string
          token_hash?: string | null
          updated_at?: string
        }
        Update: {
          allow_image?: boolean
          allow_multiple?: boolean
          allow_pdf?: boolean
          allow_update?: boolean
          audience?: string
          closed?: boolean
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string
          expected_count?: number | null
          id?: string
          reminder_at?: string | null
          reminder_targets?: string[]
          start_date?: string
          target_all?: boolean
          targets?: string[]
          title?: string
          token_hash?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      doc_submissions: {
        Row: {
          created_at: string
          dedupe_key: string | null
          files: NonNullable<Json>
          grade: string
          id: string
          request_id: string
          review_note: string
          reviewed_at: string | null
          section: string
          status: string
          student_name: string
          submitted_at: string
          submitter_name: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dedupe_key?: string | null
          files?: NonNullable<Json>
          grade?: string
          id?: string
          request_id: string
          review_note?: string
          reviewed_at?: string | null
          section?: string
          status?: string
          student_name?: string
          submitted_at?: string
          submitter_name?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          dedupe_key?: string | null
          files?: NonNullable<Json>
          grade?: string
          id?: string
          request_id?: string
          review_note?: string
          reviewed_at?: string | null
          section?: string
          status?: string
          student_name?: string
          submitted_at?: string
          submitter_name?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "doc_submissions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "doc_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      duty_reports: {
        Row: {
          checks: NonNullable<Json>
          created_at: string
          created_by: string | null
          duty_date: string
          id: string
          notes: string
          person_name: string
          suggestions: string
        }
        ComputedFields: never
        Insert: {
          checks?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          duty_date: string
          id?: string
          notes?: string
          person_name?: string
          suggestions?: string
        }
        Update: {
          checks?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          duty_date?: string
          id?: string
          notes?: string
          person_name?: string
          suggestions?: string
        }
        Relationships: []
      }
      duty_roster: {
        Row: {
          assignment_mode: string
          created_at: string
          duty_date: string
          id: string
          is_staff: boolean
          person_id: string
          person_name: string
          status: string
        }
        ComputedFields: never
        Insert: {
          assignment_mode?: string
          created_at?: string
          duty_date: string
          id?: string
          is_staff?: boolean
          person_id: string
          person_name: string
          status?: string
        }
        Update: {
          assignment_mode?: string
          created_at?: string
          duty_date?: string
          id?: string
          is_staff?: boolean
          person_id?: string
          person_name?: string
          status?: string
        }
        Relationships: []
      }
      duty_semester_settings: {
        Row: {
          academic_year: string
          id: string
          semester: number
          targets: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          id?: string
          semester?: number
          targets?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          academic_year?: string
          id?: string
          semester?: number
          targets?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      duty_swaps: {
        Row: {
          created_at: string
          from_date: string
          from_name: string
          id: string
          reason: string
          to_date: string
          to_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_date: string
          from_name: string
          id?: string
          reason?: string
          to_date: string
          to_name: string
        }
        Update: {
          created_at?: string
          from_date?: string
          from_name?: string
          id?: string
          reason?: string
          to_date?: string
          to_name?: string
        }
        Relationships: []
      }
      educational_resources: {
        Row: {
          chapter: string | null
          content_hash: string
          created_at: string
          created_by: string
          file_path: string
          folder: string | null
          grade: number | null
          id: string
          kind: string
          page_count: number
          semester: number | null
          source_hash: string
          source_name: string
          subject: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          chapter?: string | null
          content_hash: string
          created_at?: string
          created_by?: string
          file_path: string
          folder?: string | null
          grade?: number | null
          id?: string
          kind: string
          page_count?: number
          semester?: number | null
          source_hash: string
          source_name: string
          subject?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          chapter?: string | null
          content_hash?: string
          created_at?: string
          created_by?: string
          file_path?: string
          folder?: string | null
          grade?: number | null
          id?: string
          kind?: string
          page_count?: number
          semester?: number | null
          source_hash?: string
          source_name?: string
          subject?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      enrichment_docs: {
        Row: {
          created_at: string
          created_by: string
          description: string
          doc_date: string
          id: string
          students: string[]
          subject: string
          teacher_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          description: string
          doc_date?: string
          id?: string
          students?: string[]
          subject?: string
          teacher_name?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string
          doc_date?: string
          id?: string
          students?: string[]
          subject?: string
          teacher_name?: string
        }
        Relationships: []
      }
      eval_assignees: {
        Row: {
          id: string
          is_primary: boolean
          name: string
          req_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_primary?: boolean
          name?: string
          req_id: string
          user_id: string
        }
        Update: {
          id?: string
          is_primary?: boolean
          name?: string
          req_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "eval_assignees_req_id_fkey"
            columns: ["req_id"]
            isOneToOne: false
            referencedRelation: "eval_requirements"
            referencedColumns: ["id"]
          },
        ]
      }
      eval_events: {
        Row: {
          action: string
          actor_email: string
          actor_id: string | null
          created_at: string
          id: string
          note: string
          req_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_email?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          note?: string
          req_id?: string | null
        }
        Update: {
          action?: string
          actor_email?: string
          actor_id?: string | null
          created_at?: string
          id?: string
          note?: string
          req_id?: string | null
        }
        Relationships: []
      }
      eval_evidence: {
        Row: {
          created_at: string
          description: string
          file_name: string
          id: string
          item_id: string | null
          mime: string
          path: string
          replaces_id: string | null
          req_id: string
          size: number
          superseded: boolean
          uploader_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          file_name: string
          id?: string
          item_id?: string | null
          mime?: string
          path: string
          replaces_id?: string | null
          req_id: string
          size?: number
          superseded?: boolean
          uploader_name?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          description?: string
          file_name?: string
          id?: string
          item_id?: string | null
          mime?: string
          path?: string
          replaces_id?: string | null
          req_id?: string
          size?: number
          superseded?: boolean
          uploader_name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "eval_evidence_replaces_id_fkey"
            columns: ["replaces_id"]
            isOneToOne: false
            referencedRelation: "eval_evidence"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eval_evidence_req_id_fkey"
            columns: ["req_id"]
            isOneToOne: false
            referencedRelation: "eval_requirements"
            referencedColumns: ["id"]
          },
        ]
      }
      eval_nodes: {
        Row: {
          archived: boolean
          created_at: string
          id: string
          level: string
          parent_id: string | null
          sort: number
          title: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          created_at?: string
          id?: string
          level?: string
          parent_id?: string | null
          sort?: number
          title: string
        }
        Update: {
          archived?: boolean
          created_at?: string
          id?: string
          level?: string
          parent_id?: string | null
          sort?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "eval_nodes_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "eval_nodes"
            referencedColumns: ["id"]
          },
        ]
      }
      eval_notifications: {
        Row: {
          body: string
          created_at: string
          dedupe: string | null
          id: string
          is_read: boolean
          req_id: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          dedupe?: string | null
          id?: string
          is_read?: boolean
          req_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          dedupe?: string | null
          id?: string
          is_read?: boolean
          req_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      eval_requirements: {
        Row: {
          accepted_evidence: string
          archived: boolean
          created_at: string
          created_by: string | null
          description: string
          due_date: string | null
          due_manual: boolean
          evidence_items: NonNullable<Json>
          id: string
          instructions: string
          kind: string
          model_file: Json | null
          node_id: string | null
          priority: string
          review_notes: string
          role_id: string | null
          source_date: string | null
          source_name: string
          source_url: string
          status: string
          title: string
          updated_at: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_evidence?: string
          archived?: boolean
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          due_manual?: boolean
          evidence_items?: NonNullable<Json>
          id?: string
          instructions?: string
          kind?: string
          model_file?: Json | null
          node_id?: string | null
          priority?: string
          review_notes?: string
          role_id?: string | null
          source_date?: string | null
          source_name?: string
          source_url?: string
          status?: string
          title: string
          updated_at?: string
          verified_at?: string | null
        }
        Update: {
          accepted_evidence?: string
          archived?: boolean
          created_at?: string
          created_by?: string | null
          description?: string
          due_date?: string | null
          due_manual?: boolean
          evidence_items?: NonNullable<Json>
          id?: string
          instructions?: string
          kind?: string
          model_file?: Json | null
          node_id?: string | null
          priority?: string
          review_notes?: string
          role_id?: string | null
          source_date?: string | null
          source_name?: string
          source_url?: string
          status?: string
          title?: string
          updated_at?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "eval_requirements_node_id_fkey"
            columns: ["node_id"]
            isOneToOne: false
            referencedRelation: "eval_nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eval_requirements_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "eval_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      eval_role_members: {
        Row: {
          id: string
          name: string
          role_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name?: string
          role_id: string
          user_id: string
        }
        Update: {
          id?: string
          name?: string
          role_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "eval_role_members_role_id_fkey"
            columns: ["role_id"]
            isOneToOne: false
            referencedRelation: "eval_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      eval_roles: {
        Row: {
          can_review: boolean
          created_at: string
          id: string
          name: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          can_review?: boolean
          created_at?: string
          id?: string
          name: string
          sort?: number
        }
        Update: {
          can_review?: boolean
          created_at?: string
          id?: string
          name?: string
          sort?: number
        }
        Relationships: []
      }
      eval_self_assessments: {
        Row: {
          academic_year: string
          created_at: string
          data: NonNullable<Json>
          id: string
          owner_id: string
          period: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          owner_id?: string
          period?: string
          title?: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          owner_id?: string
          period?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      eval_settings: {
        Row: {
          id: boolean
          updated_at: string
          visit_date: string | null
          weekly_reminder: boolean
          weekly_reminder_last: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          updated_at?: string
          visit_date?: string | null
          weekly_reminder?: boolean
          weekly_reminder_last?: string | null
        }
        Update: {
          id?: boolean
          updated_at?: string
          visit_date?: string | null
          weekly_reminder?: boolean
          weekly_reminder_last?: string | null
        }
        Relationships: []
      }
      exam_records: {
        Row: {
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          id: string
          kind: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          kind: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          kind?: string
          updated_at?: string
        }
        Relationships: []
      }
      execution_report_types: {
        Row: {
          created_at: string
          created_by: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      execution_reports: {
        Row: {
          academic_year: string
          audience: string
          beneficiaries: number | null
          created_at: string
          exec_date: string | null
          executor: string
          id: string
          intro: string
          items: NonNullable<Json>
          objectives: string
          owner_id: string
          participants: NonNullable<Json>
          place: string
          procedure: string
          recommendations: string
          report_type: string
          results: string
          semester: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          audience?: string
          beneficiaries?: number | null
          created_at?: string
          exec_date?: string | null
          executor?: string
          id?: string
          intro?: string
          items?: NonNullable<Json>
          objectives?: string
          owner_id?: string
          participants?: NonNullable<Json>
          place?: string
          procedure?: string
          recommendations?: string
          report_type?: string
          results?: string
          semester?: string
          title?: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          audience?: string
          beneficiaries?: number | null
          created_at?: string
          exec_date?: string | null
          executor?: string
          id?: string
          intro?: string
          items?: NonNullable<Json>
          objectives?: string
          owner_id?: string
          participants?: NonNullable<Json>
          place?: string
          procedure?: string
          recommendations?: string
          report_type?: string
          results?: string
          semester?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      game_attempts: {
        Row: {
          challenge: string
          competition_id: string
          completed_at: string | null
          correct_count: number
          created_at: string
          elapsed_ms: number
          id: string
          last_receipt: Json | null
          participant_name: string
          phase: string
          question_index: number
          question_started_at: string
          questions: NonNullable<Json>
          score: number
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          challenge: string
          competition_id: string
          completed_at?: string | null
          correct_count?: number
          created_at?: string
          elapsed_ms?: number
          id?: string
          last_receipt?: Json | null
          participant_name: string
          phase?: string
          question_index?: number
          question_started_at?: string
          questions: NonNullable<Json>
          score?: number
          token_hash: string
        }
        Update: {
          challenge?: string
          competition_id?: string
          completed_at?: string | null
          correct_count?: number
          created_at?: string
          elapsed_ms?: number
          id?: string
          last_receipt?: Json | null
          participant_name?: string
          phase?: string
          question_index?: number
          question_started_at?: string
          questions?: NonNullable<Json>
          score?: number
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "game_attempts_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "game_competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      game_competitions: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          timed: boolean
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          owner_id: string
          timed?: boolean
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          timed?: boolean
          title?: string
        }
        Relationships: []
      }
      grading_followups: {
        Row: {
          created_at: string
          feedback: string
          follow_type: string
          id: string
          notes: string
          observer_id: string
          observer_name: string
          photos: NonNullable<Json>
          result: string
          teacher_id: string
          visit_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          feedback?: string
          follow_type: string
          id?: string
          notes?: string
          observer_id?: string
          observer_name?: string
          photos?: NonNullable<Json>
          result: string
          teacher_id: string
          visit_date?: string
        }
        Update: {
          created_at?: string
          feedback?: string
          follow_type?: string
          id?: string
          notes?: string
          observer_id?: string
          observer_name?: string
          photos?: NonNullable<Json>
          result?: string
          teacher_id?: string
          visit_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "grading_followups_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      impact_measurements: {
        Row: {
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          title?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          id?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      job_descriptions: {
        Row: {
          code: string
          created_at: string
          direct_supervisor: string
          holders: NonNullable<Json>
          id: string
          is_custom: boolean
          job_goal: string
          organizational_link: string
          required_qualifications: string
          subordinates: string
          tasks: NonNullable<Json>
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          direct_supervisor?: string
          holders?: NonNullable<Json>
          id?: string
          is_custom?: boolean
          job_goal?: string
          organizational_link?: string
          required_qualifications?: string
          subordinates?: string
          tasks?: NonNullable<Json>
          title: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          direct_supervisor?: string
          holders?: NonNullable<Json>
          id?: string
          is_custom?: boolean
          job_goal?: string
          organizational_link?: string
          required_qualifications?: string
          subordinates?: string
          tasks?: NonNullable<Json>
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      late_register_entries: {
        Row: {
          actions: NonNullable<Json>
          assignment: string
          created_at: string
          created_by: string | null
          id: string
          is_staff: boolean
          job_title: string
          manual_minutes: number | null
          national_id: string
          person_id: string | null
          person_name: string
          specialization: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actions?: NonNullable<Json>
          assignment?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_staff?: boolean
          job_title?: string
          manual_minutes?: number | null
          national_id?: string
          person_id?: string | null
          person_name: string
          specialization?: string
          updated_at?: string
        }
        Update: {
          actions?: NonNullable<Json>
          assignment?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_staff?: boolean
          job_title?: string
          manual_minutes?: number | null
          national_id?: string
          person_id?: string | null
          person_name?: string
          specialization?: string
          updated_at?: string
        }
        Relationships: []
      }
      late_register_settings: {
        Row: {
          id: number
          levels: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          levels?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          id?: number
          levels?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      lateness_deduction_decisions: {
        Row: {
          academic_year: number
          closing_text: string
          created_at: string
          created_by: string
          decision_date: string
          deduction_days: number
          executed_at: string | null
          executed_by: string | null
          grade: string
          id: string
          is_staff: boolean
          job_number: string
          letter_text: string
          national_id: string
          period_from: string
          period_to: string
          person_id: string
          person_name: string
          previous_days: number
          principal_name: string
          rank: string
          school_name: string
          specialty: string
          total_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: number
          closing_text?: string
          created_at?: string
          created_by?: string
          decision_date?: string
          deduction_days: number
          executed_at?: string | null
          executed_by?: string | null
          grade?: string
          id?: string
          is_staff?: boolean
          job_number?: string
          letter_text: string
          national_id?: string
          period_from: string
          period_to: string
          person_id: string
          person_name: string
          previous_days?: number
          principal_name?: string
          rank?: string
          school_name?: string
          specialty?: string
          total_minutes: number
          updated_at?: string
        }
        Update: {
          academic_year?: number
          closing_text?: string
          created_at?: string
          created_by?: string
          decision_date?: string
          deduction_days?: number
          executed_at?: string | null
          executed_by?: string | null
          grade?: string
          id?: string
          is_staff?: boolean
          job_number?: string
          letter_text?: string
          national_id?: string
          period_from?: string
          period_to?: string
          person_id?: string
          person_name?: string
          previous_days?: number
          principal_name?: string
          rank?: string
          school_name?: string
          specialty?: string
          total_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      lateness_deduction_settings: {
        Row: {
          id: number
          letter_text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          letter_text?: string
          updated_at?: string
        }
        Update: {
          id?: number
          letter_text?: string
          updated_at?: string
        }
        Relationships: []
      }
      learning_outcome_drafts: {
        Row: {
          file_name: string | null
          file_path: string | null
          items: NonNullable<Json>
          list_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          file_name?: string | null
          file_path?: string | null
          items?: NonNullable<Json>
          list_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          file_name?: string | null
          file_path?: string | null
          items?: NonNullable<Json>
          list_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "learning_outcome_drafts_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: true
            referencedRelation: "learning_outcome_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_outcome_grades: {
        Row: {
          depth: string
          grade: number
          note: string
          outcome_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          depth: string
          grade: number
          note?: string
          outcome_id: string
          updated_at?: string
        }
        Update: {
          depth?: string
          grade?: number
          note?: string
          outcome_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_outcome_grades_outcome_id_fkey"
            columns: ["outcome_id"]
            isOneToOne: false
            referencedRelation: "learning_outcomes"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_outcome_lessons: {
        Row: {
          created_at: string
          lesson_id: string
          outcome_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          lesson_id: string
          outcome_id: string
        }
        Update: {
          created_at?: string
          lesson_id?: string
          outcome_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_outcome_lessons_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "textbook_lessons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "learning_outcome_lessons_outcome_id_fkey"
            columns: ["outcome_id"]
            isOneToOne: false
            referencedRelation: "learning_outcomes"
            referencedColumns: ["id"]
          },
        ]
      }
      learning_outcome_lists: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          created_by: string | null
          file_name: string | null
          file_path: string | null
          id: string
          subject: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          file_name?: string | null
          file_path?: string | null
          id?: string
          subject: string
          updated_at?: string
          version?: number
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string | null
          file_name?: string | null
          file_path?: string | null
          id?: string
          subject?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      learning_outcomes: {
        Row: {
          active: boolean
          created_at: string
          domain: string
          id: string
          list_id: string
          number: string
          number_key: string
          sort: number
          stopped_at: string | null
          text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          domain?: string
          id?: string
          list_id: string
          number: string
          number_key: string
          sort?: number
          stopped_at?: string | null
          text: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          domain?: string
          id?: string
          list_id?: string
          number?: string
          number_key?: string
          sort?: number
          stopped_at?: string | null
          text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "learning_outcomes_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "learning_outcome_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      madrasati_records: {
        Row: {
          category: string
          created_at: string
          id: string
          note: string
          status: string
          teacher_id: string
          updated_at: string
          updated_by: string | null
          week_start: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          id?: string
          note?: string
          status: string
          teacher_id: string
          updated_at?: string
          updated_by?: string | null
          week_start: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          note?: string
          status?: string
          teacher_id?: string
          updated_at?: string
          updated_by?: string | null
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "madrasati_records_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      madrasati_report_rows: {
        Row: {
          created_at: string
          enrichment: number
          exams: number
          homework: number
          id: string
          note: string
          other: number
          prep: number
          report_id: string
          teacher_id: string | null
          teacher_name: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enrichment?: number
          exams?: number
          homework?: number
          id?: string
          note?: string
          other?: number
          prep?: number
          report_id: string
          teacher_id?: string | null
          teacher_name?: string
          week_start: string
        }
        Update: {
          created_at?: string
          enrichment?: number
          exams?: number
          homework?: number
          id?: string
          note?: string
          other?: number
          prep?: number
          report_id?: string
          teacher_id?: string | null
          teacher_name?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "madrasati_report_rows_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "madrasati_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "madrasati_report_rows_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      madrasati_reports: {
        Row: {
          created_at: string
          file_name: string
          id: string
          summary: string
          uploaded_by: string | null
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name?: string
          id?: string
          summary?: string
          uploaded_by?: string | null
          week_start: string
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          summary?: string
          uploaded_by?: string | null
          week_start?: string
        }
        Relationships: []
      }
      mandatory_courses: {
        Row: {
          attendance: NonNullable<Json>
          circular_date: string | null
          created_at: string
          id: string
          name: string
          provider: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attendance?: NonNullable<Json>
          circular_date?: string | null
          created_at?: string
          id?: string
          name: string
          provider?: string
          updated_at?: string
        }
        Update: {
          attendance?: NonNullable<Json>
          circular_date?: string | null
          created_at?: string
          id?: string
          name?: string
          provider?: string
          updated_at?: string
        }
        Relationships: []
      }
      merged_class_rotations: {
        Row: {
          academic_year: string
          created_at: string
          entries: NonNullable<Json>
          grade: string
          id: string
          rotation_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          created_at?: string
          entries?: NonNullable<Json>
          grade?: string
          id?: string
          rotation_date: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          created_at?: string
          entries?: NonNullable<Json>
          grade?: string
          id?: string
          rotation_date?: string
          updated_at?: string
        }
        Relationships: []
      }
      morning_assembly: {
        Row: {
          absent: boolean
          assembly_date: string
          created_at: string
          id: string
          inactive: boolean
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          absent?: boolean
          assembly_date: string
          created_at?: string
          id?: string
          inactive?: boolean
          teacher_id: string
        }
        Update: {
          absent?: boolean
          assembly_date?: string
          created_at?: string
          id?: string
          inactive?: boolean
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "morning_assembly_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      omr_exams: {
        Row: {
          academic_year: string
          answer_key: NonNullable<Json>
          created_at: string
          created_by: string
          essay_page_map: NonNullable<Json>
          essay_questions: NonNullable<Json>
          grade: string
          id: string
          locked: boolean
          option_count: number
          parts: NonNullable<Json>
          question_count: number
          restart_numbering: boolean
          section: string
          subject: string
          teacher_id: string | null
          teacher_name: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          answer_key?: NonNullable<Json>
          created_at?: string
          created_by?: string
          essay_page_map?: NonNullable<Json>
          essay_questions?: NonNullable<Json>
          grade: string
          id?: string
          locked?: boolean
          option_count?: number
          parts?: NonNullable<Json>
          question_count: number
          restart_numbering?: boolean
          section?: string
          subject: string
          teacher_id?: string | null
          teacher_name?: string
          title: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          answer_key?: NonNullable<Json>
          created_at?: string
          created_by?: string
          essay_page_map?: NonNullable<Json>
          essay_questions?: NonNullable<Json>
          grade?: string
          id?: string
          locked?: boolean
          option_count?: number
          parts?: NonNullable<Json>
          question_count?: number
          restart_numbering?: boolean
          section?: string
          subject?: string
          teacher_id?: string | null
          teacher_name?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      omr_scans: {
        Row: {
          answers: NonNullable<Json>
          created_at: string
          created_by: string
          engine_version: string
          exam_id: string
          id: string
          image_path: string
          kind: string
          page_index: number
          reviewed_at: string | null
          reviewed_by: string | null
          scores: NonNullable<Json>
          status: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          answers: NonNullable<Json>
          created_at?: string
          created_by?: string
          engine_version?: string
          exam_id: string
          id?: string
          image_path: string
          kind?: string
          page_index: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          scores: NonNullable<Json>
          status: string
          student_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          created_at?: string
          created_by?: string
          engine_version?: string
          exam_id?: string
          id?: string
          image_path?: string
          kind?: string
          page_index?: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          scores?: NonNullable<Json>
          status?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "omr_scans_exam_id_fkey"
            columns: ["exam_id"]
            isOneToOne: false
            referencedRelation: "omr_exams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "omr_scans_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "communication_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      parent_card_approvals: {
        Row: {
          analysis_id: string
          approved_at: string
          id: string
          plan_id: string
          signature: string
          snapshot_key: string
          student_name: string
          teacher_name: string
          teacher_user_id: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          approved_at?: string
          id?: string
          plan_id: string
          signature: string
          snapshot_key: string
          student_name: string
          teacher_name: string
          teacher_user_id: string
        }
        Update: {
          analysis_id?: string
          approved_at?: string
          id?: string
          plan_id?: string
          signature?: string
          snapshot_key?: string
          student_name?: string
          teacher_name?: string
          teacher_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "parent_card_approvals_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "result_analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      parent_followup_links: {
        Row: {
          analysis_id: string
          approval_key: string
          created_at: string
          created_by: string
          expires_at: string
          id: string
          plan_id: string
          revoked_at: string | null
          snapshot: NonNullable<Json>
          student_name: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          approval_key: string
          created_at?: string
          created_by: string
          expires_at?: string
          id?: string
          plan_id: string
          revoked_at?: string | null
          snapshot: NonNullable<Json>
          student_name: string
          token_hash: string
        }
        Update: {
          analysis_id?: string
          approval_key?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          plan_id?: string
          revoked_at?: string | null
          snapshot?: NonNullable<Json>
          student_name?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "parent_followup_links_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "result_analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      parent_partnership_responses: {
        Row: {
          answers: NonNullable<Json>
          created_at: string
          id: string
          register_id: string
          submission_id: string
        }
        ComputedFields: never
        Insert: {
          answers: NonNullable<Json>
          created_at?: string
          id?: string
          register_id: string
          submission_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          created_at?: string
          id?: string
          register_id?: string
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "parent_partnership_responses_register_id_fkey"
            columns: ["register_id"]
            isOneToOne: false
            referencedRelation: "community_registers"
            referencedColumns: ["id"]
          },
        ]
      }
      pd_forms: {
        Row: {
          category: string
          created_at: string
          created_by: string
          file_name: string
          file_path: string
          file_size: number
          id: string
          mime_type: string
          notes: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          created_by?: string
          file_name: string
          file_path: string
          file_size?: number
          id?: string
          mime_type: string
          notes?: string
          title: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string
          file_name?: string
          file_path?: string
          file_size?: number
          id?: string
          mime_type?: string
          notes?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      pd_plan_items: {
        Row: {
          activity_type: string
          created_at: string
          exec_date: string
          id: string
          indicator: string
          method: string
          owner: string
          sort: number
          targets: string
          task: string
        }
        ComputedFields: never
        Insert: {
          activity_type?: string
          created_at?: string
          exec_date?: string
          id?: string
          indicator?: string
          method?: string
          owner?: string
          sort?: number
          targets?: string
          task?: string
        }
        Update: {
          activity_type?: string
          created_at?: string
          exec_date?: string
          id?: string
          indicator?: string
          method?: string
          owner?: string
          sort?: number
          targets?: string
          task?: string
        }
        Relationships: []
      }
      pd_program_analyses: {
        Row: {
          analysis: NonNullable<Json>
          teacher_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          analysis?: NonNullable<Json>
          teacher_id: string
          updated_at?: string
        }
        Update: {
          analysis?: NonNullable<Json>
          teacher_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      pd_programs: {
        Row: {
          created_at: string
          created_by: string | null
          date_from: string | null
          date_to: string | null
          duration: number
          duration_unit: string
          id: string
          mode: string
          name: string
          participation: string
          program_type: string
          provider: string
          teacher_id: string
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          date_from?: string | null
          date_to?: string | null
          duration?: number
          duration_unit?: string
          id?: string
          mode?: string
          name: string
          participation?: string
          program_type?: string
          provider?: string
          teacher_id: string
          updated_at?: string
          year?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          date_from?: string | null
          date_to?: string | null
          duration?: number
          duration_unit?: string
          id?: string
          mode?: string
          name?: string
          participation?: string
          program_type?: string
          provider?: string
          teacher_id?: string
          updated_at?: string
          year?: number
        }
        Relationships: []
      }
      pd_responses: {
        Row: {
          analysis: Json | null
          answers: NonNullable<Json>
          created_at: string
          id: string
          respondent_name: string
          respondent_role: string
          survey_id: string
        }
        ComputedFields: never
        Insert: {
          analysis?: Json | null
          answers?: NonNullable<Json>
          created_at?: string
          id?: string
          respondent_name?: string
          respondent_role?: string
          survey_id: string
        }
        Update: {
          analysis?: Json | null
          answers?: NonNullable<Json>
          created_at?: string
          id?: string
          respondent_name?: string
          respondent_role?: string
          survey_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pd_responses_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "pd_surveys"
            referencedColumns: ["id"]
          },
        ]
      }
      pd_surveys: {
        Row: {
          audience: string
          created_at: string
          id: string
          intro: string
          is_open: boolean
          overall_analysis: Json | null
          questions: NonNullable<Json>
          title: string
          token: string
        }
        ComputedFields: never
        Insert: {
          audience?: string
          created_at?: string
          id?: string
          intro?: string
          is_open?: boolean
          overall_analysis?: Json | null
          questions?: NonNullable<Json>
          title?: string
          token?: string
        }
        Update: {
          audience?: string
          created_at?: string
          id?: string
          intro?: string
          is_open?: boolean
          overall_analysis?: Json | null
          questions?: NonNullable<Json>
          title?: string
          token?: string
        }
        Relationships: []
      }
      pd_workshops: {
        Row: {
          attendees: NonNullable<Json>
          created_at: string
          created_by: string | null
          end_time: string
          exec_date: string
          id: string
          kind: string
          place: string
          presenter: string
          presenter_role: string
          start_time: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attendees?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          end_time?: string
          exec_date?: string
          id?: string
          kind?: string
          place?: string
          presenter?: string
          presenter_role?: string
          start_time?: string
          title: string
          updated_at?: string
        }
        Update: {
          attendees?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          end_time?: string
          exec_date?: string
          id?: string
          kind?: string
          place?: string
          presenter?: string
          presenter_role?: string
          start_time?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      perf_cv: {
        Row: {
          data: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          data?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      perf_evidence: {
        Row: {
          category: string
          created_at: string
          id: string
          item_no: string
          mime: string
          name: string
          path: string
          size: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          id?: string
          item_no: string
          mime?: string
          name?: string
          path: string
          size?: number
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          item_no?: string
          mime?: string
          name?: string
          path?: string
          size?: number
          user_id?: string
        }
        Relationships: []
      }
      perf_evidence_notices: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          id: string
          item_no: string
          kind: string
          mime: string | null
          name: string
          path: string | null
          seen: boolean
          to_item: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          created_by?: string | null
          id?: string
          item_no: string
          kind: string
          mime?: string | null
          name: string
          path?: string | null
          seen?: boolean
          to_item?: string | null
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          id?: string
          item_no?: string
          kind?: string
          mime?: string | null
          name?: string
          path?: string | null
          seen?: boolean
          to_item?: string | null
          user_id?: string
        }
        Relationships: []
      }
      perf_log: {
        Row: {
          action: string
          created_at: string
          detail: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          detail?: string
          id?: string
          user_id?: string
        }
        Update: {
          action?: string
          created_at?: string
          detail?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      perf_templates: {
        Row: {
          category: string
          file_name: string
          items: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          file_name?: string
          items?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          category?: string
          file_name?: string
          items?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      performance_report_files: {
        Row: {
          created_at: string
          id: string
          mime: string
          name: string
          path: string
          report_id: string
          section_id: string
          size: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mime: string
          name: string
          path: string
          report_id: string
          section_id: string
          size?: number
        }
        Update: {
          created_at?: string
          id?: string
          mime?: string
          name?: string
          path?: string
          report_id?: string
          section_id?: string
          size?: number
        }
        Relationships: [
          {
            foreignKeyName: "performance_report_files_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "performance_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      performance_reports: {
        Row: {
          academic_year: string
          cover: string
          created_at: string
          exec_date: string | null
          goals: string
          grade_class: string
          id: string
          outline: NonNullable<Json>
          revision: number
          school_name: string
          target_count: number | null
          teacher_name: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          cover?: string
          created_at?: string
          exec_date?: string | null
          goals?: string
          grade_class?: string
          id?: string
          outline?: NonNullable<Json>
          revision?: number
          school_name?: string
          target_count?: number | null
          teacher_name?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          academic_year?: string
          cover?: string
          created_at?: string
          exec_date?: string | null
          goals?: string
          grade_class?: string
          id?: string
          outline?: NonNullable<Json>
          revision?: number
          school_name?: string
          target_count?: number | null
          teacher_name?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      period_followups: {
        Row: {
          action: string
          action_note: string
          created_at: string
          created_by: string | null
          day_name: string
          followup_date: string
          grade: string
          id: string
          lesson_type: string
          minutes: number
          notes: string
          section: string
          signature: string
          teacher_id: string
          updated_at: string
          violation: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          action_note?: string
          created_at?: string
          created_by?: string | null
          day_name?: string
          followup_date: string
          grade?: string
          id?: string
          lesson_type?: string
          minutes?: number
          notes?: string
          section?: string
          signature?: string
          teacher_id: string
          updated_at?: string
          violation?: string
        }
        Update: {
          action?: string
          action_note?: string
          created_at?: string
          created_by?: string | null
          day_name?: string
          followup_date?: string
          grade?: string
          id?: string
          lesson_type?: string
          minutes?: number
          notes?: string
          section?: string
          signature?: string
          teacher_id?: string
          updated_at?: string
          violation?: string
        }
        Relationships: [
          {
            foreignKeyName: "period_followups_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      permission_compensations: {
        Row: {
          created_at: string
          id: string
          note: string
          period_index: number
          permission_id: string
          recorded_by: string | null
          repaid_date: string
          repaid_period: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note?: string
          period_index: number
          permission_id: string
          recorded_by?: string | null
          repaid_date: string
          repaid_period?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          note?: string
          period_index?: number
          permission_id?: string
          recorded_by?: string | null
          repaid_date?: string
          repaid_period?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "permission_compensations_permission_id_fkey"
            columns: ["permission_id"]
            isOneToOne: false
            referencedRelation: "permission_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      permission_requests: {
        Row: {
          admin_note: string
          created_at: string
          created_by: string
          end_time: string
          id: string
          is_staff: boolean
          permission_type: string
          person_id: string
          person_name: string
          reason: string
          request_date: string
          secured_periods: NonNullable<Json>
          start_time: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string
          created_at?: string
          created_by?: string
          end_time: string
          id?: string
          is_staff?: boolean
          permission_type: string
          person_id: string
          person_name: string
          reason?: string
          request_date?: string
          secured_periods?: NonNullable<Json>
          start_time: string
          status?: string
          updated_at?: string
        }
        Update: {
          admin_note?: string
          created_at?: string
          created_by?: string
          end_time?: string
          id?: string
          is_staff?: boolean
          permission_type?: string
          person_id?: string
          person_name?: string
          reason?: string
          request_date?: string
          secured_periods?: NonNullable<Json>
          start_time?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      platform_last_visits: {
        Row: {
          user_id: string
          visited_at: string
        }
        ComputedFields: never
        Insert: {
          user_id: string
          visited_at?: string
        }
        Update: {
          user_id?: string
          visited_at?: string
        }
        Relationships: []
      }
      plc_meetings: {
        Row: {
          academic_year: string
          completed_at: string | null
          created_at: string
          day_name: string
          id: string
          leader_id: string | null
          meeting_date: string | null
          member_ids: string[]
          notes: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          completed_at?: string | null
          created_at?: string
          day_name?: string
          id?: string
          leader_id?: string | null
          meeting_date?: string | null
          member_ids?: string[]
          notes?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          completed_at?: string | null
          created_at?: string
          day_name?: string
          id?: string
          leader_id?: string | null
          meeting_date?: string | null
          member_ids?: string[]
          notes?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      plc_session_reports: {
        Row: {
          academic_year: string
          attendee_names: string[]
          attendees_count: number | null
          created_at: string
          created_by: string | null
          day_name: string
          executor_categories: string[]
          executor_name: string
          id: string
          objectives: string[]
          pd_tool: string
          results: string[]
          session_date: string | null
          session_no: number | null
          specialization: string
          target_categories: string[]
          topic: string
          updated_at: string
          venue: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          attendee_names?: string[]
          attendees_count?: number | null
          created_at?: string
          created_by?: string | null
          day_name?: string
          executor_categories?: string[]
          executor_name?: string
          id?: string
          objectives?: string[]
          pd_tool?: string
          results?: string[]
          session_date?: string | null
          session_no?: number | null
          specialization?: string
          target_categories?: string[]
          topic?: string
          updated_at?: string
          venue?: string
        }
        Update: {
          academic_year?: string
          attendee_names?: string[]
          attendees_count?: number | null
          created_at?: string
          created_by?: string | null
          day_name?: string
          executor_categories?: string[]
          executor_name?: string
          id?: string
          objectives?: string[]
          pd_tool?: string
          results?: string[]
          session_date?: string | null
          session_no?: number | null
          specialization?: string
          target_categories?: string[]
          topic?: string
          updated_at?: string
          venue?: string
        }
        Relationships: []
      }
      principal_weekly_reports: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          id: string
          week_end: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: NonNullable<Json>
          id?: string
          week_end: string
          week_start: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          week_end?: string
          week_start?: string
        }
        Relationships: []
      }
      professional_licenses: {
        Row: {
          created_at: string
          id: string
          is_staff: boolean
          license_no: string
          notes: string
          person_id: string
          rank: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_staff?: boolean
          license_no?: string
          notes?: string
          person_id: string
          rank?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_staff?: boolean
          license_no?: string
          notes?: string
          person_id?: string
          rank?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string
          id: string
          job_title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name: string
          id?: string
          job_title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string
          id?: string
          job_title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      quality_responses: {
        Row: {
          analysis: Json | null
          answers: NonNullable<Json>
          created_at: string
          id: string
          respondent_name: string
          respondent_role: string
          survey_id: string
        }
        ComputedFields: never
        Insert: {
          analysis?: Json | null
          answers?: NonNullable<Json>
          created_at?: string
          id?: string
          respondent_name?: string
          respondent_role?: string
          survey_id: string
        }
        Update: {
          analysis?: Json | null
          answers?: NonNullable<Json>
          created_at?: string
          id?: string
          respondent_name?: string
          respondent_role?: string
          survey_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quality_responses_survey_id_fkey"
            columns: ["survey_id"]
            isOneToOne: false
            referencedRelation: "quality_surveys"
            referencedColumns: ["id"]
          },
        ]
      }
      quality_surveys: {
        Row: {
          audience: string
          created_at: string
          id: string
          idea: string
          intro: string
          is_open: boolean
          overall_analysis: Json | null
          questions: NonNullable<Json>
          template_key: string
          title: string
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience?: string
          created_at?: string
          id?: string
          idea?: string
          intro?: string
          is_open?: boolean
          overall_analysis?: Json | null
          questions?: NonNullable<Json>
          template_key?: string
          title: string
          token?: string
          updated_at?: string
        }
        Update: {
          audience?: string
          created_at?: string
          id?: string
          idea?: string
          intro?: string
          is_open?: boolean
          overall_analysis?: Json | null
          questions?: NonNullable<Json>
          template_key?: string
          title?: string
          token?: string
          updated_at?: string
        }
        Relationships: []
      }
      question_bank: {
        Row: {
          academic_year: number
          created_at: string
          current: boolean
          edited_by: string | null
          grade: number
          id: string
          list_id: string
          marks: number
          owner_id: string
          owner_name: string
          qtype: string
          root_id: string
          text: string
          version: number
        }
        ComputedFields: never
        Insert: {
          academic_year: number
          created_at?: string
          current?: boolean
          edited_by?: string | null
          grade: number
          id?: string
          list_id: string
          marks: number
          owner_id: string
          owner_name?: string
          qtype?: string
          root_id: string
          text: string
          version?: number
        }
        Update: {
          academic_year?: number
          created_at?: string
          current?: boolean
          edited_by?: string | null
          grade?: number
          id?: string
          list_id?: string
          marks?: number
          owner_id?: string
          owner_name?: string
          qtype?: string
          root_id?: string
          text?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "question_bank_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "learning_outcome_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      question_bank_lessons: {
        Row: {
          bank_id: string
          lesson_id: string
        }
        ComputedFields: never
        Insert: {
          bank_id: string
          lesson_id: string
        }
        Update: {
          bank_id?: string
          lesson_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_bank_lessons_bank_id_fkey"
            columns: ["bank_id"]
            isOneToOne: false
            referencedRelation: "question_bank"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_bank_lessons_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "textbook_lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      question_bank_outcomes: {
        Row: {
          bank_id: string
          outcome_id: string
          prior: boolean
        }
        ComputedFields: never
        Insert: {
          bank_id: string
          outcome_id: string
          prior?: boolean
        }
        Update: {
          bank_id?: string
          outcome_id?: string
          prior?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "question_bank_outcomes_bank_id_fkey"
            columns: ["bank_id"]
            isOneToOne: false
            referencedRelation: "question_bank"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_bank_outcomes_outcome_id_fkey"
            columns: ["outcome_id"]
            isOneToOne: false
            referencedRelation: "learning_outcomes"
            referencedColumns: ["id"]
          },
        ]
      }
      recess_supervision: {
        Row: {
          created_at: string
          day: number
          id: string
          is_staff: boolean
          location: string
          person_id: string
          person_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: number
          id?: string
          is_staff?: boolean
          location?: string
          person_id: string
          person_name: string
        }
        Update: {
          created_at?: string
          day?: number
          id?: string
          is_staff?: boolean
          location?: string
          person_id?: string
          person_name?: string
        }
        Relationships: []
      }
      recognition_alerts: {
        Row: {
          created_at: string
          id: string
          period_key: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          period_key: string
          teacher_id: string
        }
        Update: {
          created_at?: string
          id?: string
          period_key?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recognition_alerts_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      recognition_certificates: {
        Row: {
          body: string
          cert_date: string
          created_at: string
          created_by: string | null
          design: string
          id: string
          recipient_name: string
          serial: number
          signers: NonNullable<Json>
          teacher_id: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          cert_date?: string
          created_at?: string
          created_by?: string | null
          design?: string
          id?: string
          recipient_name: string
          serial?: never
          signers?: NonNullable<Json>
          teacher_id?: string | null
          title?: string
        }
        Update: {
          body?: string
          cert_date?: string
          created_at?: string
          created_by?: string | null
          design?: string
          id?: string
          recipient_name?: string
          serial?: never
          signers?: NonNullable<Json>
          teacher_id?: string | null
          title?: string
        }
        Relationships: []
      }
      recognition_settings: {
        Row: {
          cooldown_days: number
          disabled: NonNullable<Json>
          discipline: NonNullable<Json>
          id: number
          threshold: number
          updated_at: string
          weights: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cooldown_days?: number
          disabled?: NonNullable<Json>
          discipline?: NonNullable<Json>
          id?: number
          threshold?: number
          updated_at?: string
          weights?: NonNullable<Json>
        }
        Update: {
          cooldown_days?: number
          disabled?: NonNullable<Json>
          discipline?: NonNullable<Json>
          id?: number
          threshold?: number
          updated_at?: string
          weights?: NonNullable<Json>
        }
        Relationships: []
      }
      recognitions: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          indicators: NonNullable<Json>
          kind: string
          notes: string
          reason: string
          rec_date: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          indicators?: NonNullable<Json>
          kind?: string
          notes?: string
          reason?: string
          rec_date?: string
          teacher_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          indicators?: NonNullable<Json>
          kind?: string
          notes?: string
          reason?: string
          rec_date?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recognitions_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      remedial_options: {
        Row: {
          causes: NonNullable<Json>
          id: number
          updated_at: string
          weaknesses: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          causes?: NonNullable<Json>
          id?: number
          updated_at?: string
          weaknesses?: NonNullable<Json>
        }
        Update: {
          causes?: NonNullable<Json>
          id?: number
          updated_at?: string
          weaknesses?: NonNullable<Json>
        }
        Relationships: []
      }
      remedial_plan_approvals: {
        Row: {
          analysis_id: string
          approved_at: string
          plan_id: string
          signature: string | null
          snapshot: NonNullable<Json>
          teacher_name: string
          teacher_user_id: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          approved_at?: string
          plan_id: string
          signature?: string | null
          snapshot: NonNullable<Json>
          teacher_name: string
          teacher_user_id: string
        }
        Update: {
          analysis_id?: string
          approved_at?: string
          plan_id?: string
          signature?: string | null
          snapshot?: NonNullable<Json>
          teacher_name?: string
          teacher_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "remedial_plan_approvals_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "result_analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      remedial_plans: {
        Row: {
          created_at: string
          created_by: string
          data: NonNullable<Json>
          grade: string
          id: string
          plan_date: string
          student_name: string
          subject: string
          teacher_name: string
          term: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          data?: NonNullable<Json>
          grade?: string
          id?: string
          plan_date?: string
          student_name: string
          subject?: string
          teacher_name?: string
          term?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          data?: NonNullable<Json>
          grade?: string
          id?: string
          plan_date?: string
          student_name?: string
          subject?: string
          teacher_name?: string
          term?: string
          updated_at?: string
        }
        Relationships: []
      }
      result_analyses: {
        Row: {
          ai: Json | null
          baseline_id: string | null
          created_at: string
          created_by: string
          exam_date: string | null
          exam_type: string
          grade: string
          id: string
          max_score: number
          plan_title: string
          section: string
          students: NonNullable<Json>
          subject: string
          target_pct: number
          teacher_ids: string[]
          thresholds: NonNullable<Json>
          title: string
          updated_at: string
          wizard: Json | null
        }
        ComputedFields: never
        Insert: {
          ai?: Json | null
          baseline_id?: string | null
          created_at?: string
          created_by?: string
          exam_date?: string | null
          exam_type?: string
          grade?: string
          id?: string
          max_score?: number
          plan_title?: string
          section?: string
          students?: NonNullable<Json>
          subject?: string
          target_pct?: number
          teacher_ids?: string[]
          thresholds?: NonNullable<Json>
          title?: string
          updated_at?: string
          wizard?: Json | null
        }
        Update: {
          ai?: Json | null
          baseline_id?: string | null
          created_at?: string
          created_by?: string
          exam_date?: string | null
          exam_type?: string
          grade?: string
          id?: string
          max_score?: number
          plan_title?: string
          section?: string
          students?: NonNullable<Json>
          subject?: string
          target_pct?: number
          teacher_ids?: string[]
          thresholds?: NonNullable<Json>
          title?: string
          updated_at?: string
          wizard?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "result_analyses_baseline_id_fkey"
            columns: ["baseline_id"]
            isOneToOne: false
            referencedRelation: "result_analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      result_analysis_history: {
        Row: {
          analysis_id: string
          created_by: string
          id: string
          payload: NonNullable<Json>
          saved_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          created_by: string
          id?: string
          payload: NonNullable<Json>
          saved_at: string
          title: string
        }
        Update: {
          analysis_id?: string
          created_by?: string
          id?: string
          payload?: NonNullable<Json>
          saved_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "result_analysis_history_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "result_analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      result_distribution_backups: {
        Row: {
          created_at: string
          created_by: string
          id: string
          payload: NonNullable<Json>
          source_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          payload: NonNullable<Json>
          source_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          payload?: NonNullable<Json>
          source_id?: string | null
        }
        Relationships: []
      }
      result_distribution_links: {
        Row: {
          child_id: string
          class_key: string
          source_id: string
        }
        ComputedFields: never
        Insert: {
          child_id: string
          class_key: string
          source_id: string
        }
        Update: {
          child_id?: string
          class_key?: string
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "result_distribution_links_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "result_analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      result_distribution_overrides: {
        Row: {
          analysis_id: string
          source_name: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          source_name: string
          student_id: string
        }
        Update: {
          analysis_id?: string
          source_name?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "result_distribution_overrides_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "result_analyses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "result_distribution_overrides_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "communication_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      result_name_aliases: {
        Row: {
          created_at: string
          name_key: string
          source_name: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          name_key: string
          source_name: string
          student_id: string
        }
        Update: {
          created_at?: string
          name_key?: string
          source_name?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "result_name_aliases_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "communication_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      result_session_needs: {
        Row: {
          academic_year: string
          created_at: string
          created_by: string
          data: NonNullable<Json>
          id: string
          term: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          created_at?: string
          created_by?: string
          data?: NonNullable<Json>
          id?: string
          term?: string
          title: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          created_at?: string
          created_by?: string
          data?: NonNullable<Json>
          id?: string
          term?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      results_defaults: {
        Row: {
          id: number
          info: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          info?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          id?: number
          info?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      school_calendar: {
        Row: {
          academic_year: number
          first_week_start: string
          holidays: NonNullable<Json>
          id: number
          second_semester_start: string | null
          source_pdf_name: string | null
          source_pdf_url: string | null
          total_weeks: number
          updated_at: string
          week_overrides: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          academic_year?: number
          first_week_start?: string
          holidays?: NonNullable<Json>
          id?: number
          second_semester_start?: string | null
          source_pdf_name?: string | null
          source_pdf_url?: string | null
          total_weeks?: number
          updated_at?: string
          week_overrides?: NonNullable<Json>
        }
        Update: {
          academic_year?: number
          first_week_start?: string
          holidays?: NonNullable<Json>
          id?: number
          second_semester_start?: string | null
          source_pdf_name?: string | null
          source_pdf_url?: string | null
          total_weeks?: number
          updated_at?: string
          week_overrides?: NonNullable<Json>
        }
        Relationships: []
      }
      school_participation_boxes: {
        Row: {
          audience: string
          created_at: string
          custom_kind: string
          description: string
          ends_at: string
          id: string
          is_open: boolean
          kind: string
          name_mode: string
          owner_id: string
          school_logo: string
          school_name: string
          starts_at: string
          title: string
          token: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience?: string
          created_at?: string
          custom_kind?: string
          description?: string
          ends_at?: string
          id?: string
          is_open?: boolean
          kind?: string
          name_mode?: string
          owner_id?: string
          school_logo?: string
          school_name: string
          starts_at?: string
          title: string
          token?: string
          updated_at?: string
        }
        Update: {
          audience?: string
          created_at?: string
          custom_kind?: string
          description?: string
          ends_at?: string
          id?: string
          is_open?: boolean
          kind?: string
          name_mode?: string
          owner_id?: string
          school_logo?: string
          school_name?: string
          starts_at?: string
          title?: string
          token?: string
          updated_at?: string
        }
        Relationships: []
      }
      school_participations: {
        Row: {
          body: string
          box_id: string
          category: string
          client_hash: string
          created_at: string
          fingerprint: string
          id: string
          internal_note: string
          name: string
          status: string
          submission_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          box_id: string
          category?: string
          client_hash: string
          created_at?: string
          fingerprint: string
          id?: string
          internal_note?: string
          name?: string
          status?: string
          submission_id: string
          updated_at?: string
        }
        Update: {
          body?: string
          box_id?: string
          category?: string
          client_hash?: string
          created_at?: string
          fingerprint?: string
          id?: string
          internal_note?: string
          name?: string
          status?: string
          submission_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_participations_box_id_fkey"
            columns: ["box_id"]
            isOneToOne: false
            referencedRelation: "school_participation_boxes"
            referencedColumns: ["id"]
          },
        ]
      }
      school_periods: {
        Row: {
          created_at: string
          end_time: string
          id: string
          label: string
          period_no: number
          season: string
          start_time: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_time: string
          id?: string
          label?: string
          period_no: number
          season: string
          start_time: string
        }
        Update: {
          created_at?: string
          end_time?: string
          id?: string
          label?: string
          period_no?: number
          season?: string
          start_time?: string
        }
        Relationships: []
      }
      school_plans: {
        Row: {
          category: string
          created_at: string
          file_name: string
          file_path: string | null
          id: string
          items: NonNullable<Json>
          plan_kind: string
          result_data: Json | null
          title: string
          updated_at: string
          uploaded_plan: boolean
          weekly_data: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          file_name?: string
          file_path?: string | null
          id?: string
          items?: NonNullable<Json>
          plan_kind?: string
          result_data?: Json | null
          title?: string
          updated_at?: string
          uploaded_plan?: boolean
          weekly_data?: NonNullable<Json>
        }
        Update: {
          category?: string
          created_at?: string
          file_name?: string
          file_path?: string | null
          id?: string
          items?: NonNullable<Json>
          plan_kind?: string
          result_data?: Json | null
          title?: string
          updated_at?: string
          uploaded_plan?: boolean
          weekly_data?: NonNullable<Json>
        }
        Relationships: []
      }
      school_profile: {
        Row: {
          deputy_education_name: string | null
          deputy_school_name: string | null
          deputy_students_name: string | null
          edu_dept: string
          id: number
          principal_name: string
          print_dept: string
          print_school: string
          school_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          deputy_education_name?: string | null
          deputy_school_name?: string | null
          deputy_students_name?: string | null
          edu_dept?: string
          id?: number
          principal_name?: string
          print_dept?: string
          print_school?: string
          school_name?: string
          updated_at?: string
        }
        Update: {
          deputy_education_name?: string | null
          deputy_school_name?: string | null
          deputy_students_name?: string | null
          edu_dept?: string
          id?: number
          principal_name?: string
          print_dept?: string
          print_school?: string
          school_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      school_reports: {
        Row: {
          academic_year: string
          approved_at: string | null
          audience: string
          category: string
          conclusion: string
          created_at: string
          date_from: string | null
          date_to: string | null
          galleries: NonNullable<Json>
          id: string
          manual_rows: NonNullable<Json>
          owner_id: string
          purpose: string
          recommendations: string
          report_type: string
          responsible: string
          semester: string
          shared: boolean
          snapshot: Json | null
          sources: string[]
          status: string
          targets: NonNullable<Json>
          template: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          approved_at?: string | null
          audience?: string
          category?: string
          conclusion?: string
          created_at?: string
          date_from?: string | null
          date_to?: string | null
          galleries?: NonNullable<Json>
          id?: string
          manual_rows?: NonNullable<Json>
          owner_id?: string
          purpose?: string
          recommendations?: string
          report_type?: string
          responsible?: string
          semester?: string
          shared?: boolean
          snapshot?: Json | null
          sources?: string[]
          status?: string
          targets?: NonNullable<Json>
          template?: string
          title?: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          approved_at?: string | null
          audience?: string
          category?: string
          conclusion?: string
          created_at?: string
          date_from?: string | null
          date_to?: string | null
          galleries?: NonNullable<Json>
          id?: string
          manual_rows?: NonNullable<Json>
          owner_id?: string
          purpose?: string
          recommendations?: string
          report_type?: string
          responsible?: string
          semester?: string
          shared?: boolean
          snapshot?: Json | null
          sources?: string[]
          status?: string
          targets?: NonNullable<Json>
          template?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      school_role_performance_reviews: {
        Row: {
          academic_year: string
          approved_at: string | null
          approved_by: string | null
          created_at: string
          created_by: string
          elements: NonNullable<Json>
          feedback: string
          id: string
          improvements: string
          job_title: string
          model: string
          notes: NonNullable<Json>
          owner_user_id: string | null
          period: string
          person_key: string
          person_name: string
          scores: NonNullable<Json>
          source_page: number
          source_url: string
          status: string
          strengths: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by: string
          elements?: NonNullable<Json>
          feedback?: string
          id?: string
          improvements?: string
          job_title: string
          model: string
          notes?: NonNullable<Json>
          owner_user_id?: string | null
          period?: string
          person_key: string
          person_name: string
          scores?: NonNullable<Json>
          source_page: number
          source_url: string
          status?: string
          strengths?: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          created_by?: string
          elements?: NonNullable<Json>
          feedback?: string
          id?: string
          improvements?: string
          job_title?: string
          model?: string
          notes?: NonNullable<Json>
          owner_user_id?: string | null
          period?: string
          person_key?: string
          person_name?: string
          scores?: NonNullable<Json>
          source_page?: number
          source_url?: string
          status?: string
          strengths?: string
          updated_at?: string
        }
        Relationships: []
      }
      staff: {
        Row: {
          created_at: string
          email: string | null
          full_name: string
          id: string
          is_active: boolean
          national_id: string
          permissions: string[]
          phone: string
          position: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          is_active?: boolean
          national_id: string
          permissions?: string[]
          phone?: string
          position: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          national_id?: string
          permissions?: string[]
          phone?: string
          position?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      staff_absences: {
        Row: {
          absence_date: string
          accountability_done: boolean
          created_at: string
          excuse_note: string
          excused: boolean
          id: string
          leave_uploaded: boolean
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          absence_date: string
          accountability_done?: boolean
          created_at?: string
          excuse_note?: string
          excused?: boolean
          id?: string
          leave_uploaded?: boolean
          teacher_id: string
        }
        Update: {
          absence_date?: string
          accountability_done?: boolean
          created_at?: string
          excuse_note?: string
          excused?: boolean
          id?: string
          leave_uploaded?: boolean
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_absences_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_assembly: {
        Row: {
          absent: boolean
          assembly_date: string
          created_at: string
          id: string
          inactive: boolean
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          absent?: boolean
          assembly_date: string
          created_at?: string
          id?: string
          inactive?: boolean
          teacher_id: string
        }
        Update: {
          absent?: boolean
          assembly_date?: string
          created_at?: string
          id?: string
          inactive?: boolean
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_assembly_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_lateness: {
        Row: {
          created_at: string
          event_time: string | null
          excused: boolean
          followup_source: string | null
          id: string
          kind: string
          late_date: string
          minutes: number
          note: string
          period_no: number | null
          season: string | null
          shift_time: string | null
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_time?: string | null
          excused?: boolean
          followup_source?: string | null
          id?: string
          kind?: string
          late_date: string
          minutes?: number
          note?: string
          period_no?: number | null
          season?: string | null
          shift_time?: string | null
          teacher_id: string
        }
        Update: {
          created_at?: string
          event_time?: string | null
          excused?: boolean
          followup_source?: string | null
          id?: string
          kind?: string
          late_date?: string
          minutes?: number
          note?: string
          period_no?: number | null
          season?: string | null
          shift_time?: string | null
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_lateness_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_performance_reviews: {
        Row: {
          academic_year: string
          acknowledged_at: string | null
          approved_at: string | null
          approved_by: string | null
          competencies: NonNullable<Json>
          employee_comment: string
          feedback: string
          goals: NonNullable<Json>
          growth: NonNullable<Json>
          id: string
          improvements: string
          job_title: string
          objectives_share: number | null
          period: string
          staff_id: string
          status: string
          strengths: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          acknowledged_at?: string | null
          approved_at?: string | null
          approved_by?: string | null
          competencies?: NonNullable<Json>
          employee_comment?: string
          feedback?: string
          goals?: NonNullable<Json>
          growth?: NonNullable<Json>
          id?: string
          improvements?: string
          job_title?: string
          objectives_share?: number | null
          period?: string
          staff_id: string
          status?: string
          strengths?: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          acknowledged_at?: string | null
          approved_at?: string | null
          approved_by?: string | null
          competencies?: NonNullable<Json>
          employee_comment?: string
          feedback?: string
          goals?: NonNullable<Json>
          growth?: NonNullable<Json>
          id?: string
          improvements?: string
          job_title?: string
          objectives_share?: number | null
          period?: string
          staff_id?: string
          status?: string
          strengths?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_performance_reviews_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_volunteering: {
        Row: {
          academic_year: string
          activity_date: string | null
          activity_name: string
          created_at: string
          created_by: string
          end_date: string | null
          hours: number
          id: string
          notes: string
          organization: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          activity_date?: string | null
          activity_name?: string
          created_at?: string
          created_by?: string
          end_date?: string | null
          hours: number
          id?: string
          notes?: string
          organization?: string
          teacher_id: string
        }
        Update: {
          academic_year?: string
          activity_date?: string | null
          activity_name?: string
          created_at?: string
          created_by?: string
          end_date?: string | null
          hours?: number
          id?: string
          notes?: string
          organization?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_volunteering_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      student_level_access_logs: {
        Row: {
          created_at: string
          id: number
          ip_hash: string
          phone_hash: string
          result: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          ip_hash: string
          phone_hash: string
          result: string
        }
        Update: {
          created_at?: string
          id?: never
          ip_hash?: string
          phone_hash?: string
          result?: string
        }
        Relationships: []
      }
      student_level_sessions: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          last_seen_at: string
          phone: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          last_seen_at?: string
          phone: string
          token_hash: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          last_seen_at?: string
          phone?: string
          token_hash?: string
        }
        Relationships: []
      }
      student_registration_links: {
        Row: {
          academic_year: string
          active: boolean
          created_at: string
          created_by: string
          expires_at: string
          id: string
          max_uses: number
          token: string | null
          token_hash: string
          uses: number
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          active?: boolean
          created_at?: string
          created_by: string
          expires_at: string
          id?: string
          max_uses?: number
          token?: string | null
          token_hash: string
          uses?: number
        }
        Update: {
          academic_year?: string
          active?: boolean
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          max_uses?: number
          token?: string | null
          token_hash?: string
          uses?: number
        }
        Relationships: []
      }
      student_registration_managers: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      student_registrations: {
        Row: {
          academic_year: string
          admission_type: string
          attachments: NonNullable<Json>
          contact_id: string | null
          created_at: string
          created_by: string | null
          details: NonNullable<Json>
          due_date: string | null
          grade: string
          guardian_name: string
          id: string
          identity_number: string
          identity_type: string
          noor_reference: string
          phone: string
          registered_at: string | null
          status: string
          student_name: string
          submission_hash: string | null
          submission_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          admission_type: string
          attachments?: NonNullable<Json>
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          details?: NonNullable<Json>
          due_date?: string | null
          grade: string
          guardian_name: string
          id?: string
          identity_number: string
          identity_type: string
          noor_reference?: string
          phone: string
          registered_at?: string | null
          status?: string
          student_name: string
          submission_hash?: string | null
          submission_id?: string | null
          updated_at?: string
        }
        Update: {
          academic_year?: string
          admission_type?: string
          attachments?: NonNullable<Json>
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          details?: NonNullable<Json>
          due_date?: string | null
          grade?: string
          guardian_name?: string
          id?: string
          identity_number?: string
          identity_type?: string
          noor_reference?: string
          phone?: string
          registered_at?: string | null
          status?: string
          student_name?: string
          submission_hash?: string | null
          submission_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_registrations_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "communication_contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      substitution_exclusions: {
        Row: {
          absent_teacher_id: string
          created_at: string
          created_by: string | null
          exclusion_date: string
          id: string
          period: number
        }
        ComputedFields: never
        Insert: {
          absent_teacher_id: string
          created_at?: string
          created_by?: string | null
          exclusion_date: string
          id?: string
          period: number
        }
        Update: {
          absent_teacher_id?: string
          created_at?: string
          created_by?: string | null
          exclusion_date?: string
          id?: string
          period?: number
        }
        Relationships: [
          {
            foreignKeyName: "substitution_exclusions_absent_teacher_id_fkey"
            columns: ["absent_teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      substitutions: {
        Row: {
          absent_teacher_id: string
          created_at: string
          created_by: string | null
          created_by_email: string
          grade: string
          id: string
          method: string
          period: number
          section: string
          sub_date: string
          subject: string
          substitute_staff_id: string | null
          substitute_teacher_id: string | null
        }
        ComputedFields: never
        Insert: {
          absent_teacher_id: string
          created_at?: string
          created_by?: string | null
          created_by_email?: string
          grade?: string
          id?: string
          method?: string
          period: number
          section?: string
          sub_date: string
          subject?: string
          substitute_staff_id?: string | null
          substitute_teacher_id?: string | null
        }
        Update: {
          absent_teacher_id?: string
          created_at?: string
          created_by?: string | null
          created_by_email?: string
          grade?: string
          id?: string
          method?: string
          period?: number
          section?: string
          sub_date?: string
          subject?: string
          substitute_staff_id?: string | null
          substitute_teacher_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "substitutions_absent_teacher_id_fkey"
            columns: ["absent_teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "substitutions_substitute_staff_id_fkey"
            columns: ["substitute_staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "substitutions_substitute_teacher_id_fkey"
            columns: ["substitute_teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      supervision_settings: {
        Row: {
          day_counts: NonNullable<Json>
          excluded: NonNullable<Json>
          id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          day_counts?: NonNullable<Json>
          excluded?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Update: {
          day_counts?: NonNullable<Json>
          excluded?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      teacher_absences: {
        Row: {
          absence_date: string
          accountability_done: boolean
          created_at: string
          excuse_note: string
          excused: boolean
          id: string
          leave_uploaded: boolean
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          absence_date: string
          accountability_done?: boolean
          created_at?: string
          excuse_note?: string
          excused?: boolean
          id?: string
          leave_uploaded?: boolean
          teacher_id: string
        }
        Update: {
          absence_date?: string
          accountability_done?: boolean
          created_at?: string
          excuse_note?: string
          excused?: boolean
          id?: string
          leave_uploaded?: boolean
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_absences_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_assignments: {
        Row: {
          created_at: string
          grade: string
          id: string
          periods: number
          section: string
          subject: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          grade: string
          id?: string
          periods?: number
          section: string
          subject: string
          teacher_id: string
        }
        Update: {
          created_at?: string
          grade?: string
          id?: string
          periods?: number
          section?: string
          subject?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_assignments_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_lateness: {
        Row: {
          created_at: string
          event_time: string | null
          excused: boolean
          followup_source: string | null
          id: string
          kind: string
          late_date: string
          minutes: number
          note: string
          period_no: number | null
          season: string | null
          shift_time: string | null
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_time?: string | null
          excused?: boolean
          followup_source?: string | null
          id?: string
          kind: string
          late_date: string
          minutes: number
          note?: string
          period_no?: number | null
          season?: string | null
          shift_time?: string | null
          teacher_id: string
        }
        Update: {
          created_at?: string
          event_time?: string | null
          excused?: boolean
          followup_source?: string | null
          id?: string
          kind?: string
          late_date?: string
          minutes?: number
          note?: string
          period_no?: number | null
          season?: string | null
          shift_time?: string | null
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_lateness_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_lateness_actions: {
        Row: {
          academic_year: number
          completed_at: string
          completed_by: string
          id: string
          minutes_snapshot: number
          stage: number
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: number
          completed_at?: string
          completed_by: string
          id?: string
          minutes_snapshot: number
          stage: number
          teacher_id: string
        }
        Update: {
          academic_year?: number
          completed_at?: string
          completed_by?: string
          id?: string
          minutes_snapshot?: number
          stage?: number
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_lateness_actions_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_performance_notes: {
        Row: {
          academic_year: string
          created_at: string
          created_by: string | null
          details: string
          due_date: string | null
          element_id: string
          id: string
          kind: string
          note_date: string
          outcome: string
          polarity: string
          shared: boolean
          status: string
          teacher_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          created_at?: string
          created_by?: string | null
          details?: string
          due_date?: string | null
          element_id?: string
          id?: string
          kind: string
          note_date?: string
          outcome?: string
          polarity?: string
          shared?: boolean
          status?: string
          teacher_id: string
          title?: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          created_at?: string
          created_by?: string | null
          details?: string
          due_date?: string | null
          element_id?: string
          id?: string
          kind?: string
          note_date?: string
          outcome?: string
          polarity?: string
          shared?: boolean
          status?: string
          teacher_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_performance_notes_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_performance_reviews: {
        Row: {
          academic_year: string
          acknowledged_at: string | null
          approved_at: string | null
          created_at: string
          created_by: string | null
          element_notes: NonNullable<Json>
          feedback: string
          id: string
          improvements: string
          period: string
          scores: NonNullable<Json>
          status: string
          strengths: string
          teacher_comment: string
          teacher_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          acknowledged_at?: string | null
          approved_at?: string | null
          created_at?: string
          created_by?: string | null
          element_notes?: NonNullable<Json>
          feedback?: string
          id?: string
          improvements?: string
          period: string
          scores?: NonNullable<Json>
          status?: string
          strengths?: string
          teacher_comment?: string
          teacher_id: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          acknowledged_at?: string | null
          approved_at?: string | null
          created_at?: string
          created_by?: string | null
          element_notes?: NonNullable<Json>
          feedback?: string
          id?: string
          improvements?: string
          period?: string
          scores?: NonNullable<Json>
          status?: string
          strengths?: string
          teacher_comment?: string
          teacher_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_performance_reviews_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_result_link_reports: {
        Row: {
          academic_year: string
          approved_at: string | null
          created_at: string
          data: NonNullable<Json>
          feedback: string
          id: string
          status: string
          teacher_id: string
          term: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          approved_at?: string | null
          created_at?: string
          data?: NonNullable<Json>
          feedback?: string
          id?: string
          status?: string
          teacher_id: string
          term?: string
          title?: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          approved_at?: string | null
          created_at?: string
          data?: NonNullable<Json>
          feedback?: string
          id?: string
          status?: string
          teacher_id?: string
          term?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_result_link_reports_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_schedule: {
        Row: {
          created_at: string
          day: number
          grade: string
          id: string
          period: number
          section: string
          subject: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: number
          grade?: string
          id?: string
          period: number
          section?: string
          subject?: string
          teacher_id: string
        }
        Update: {
          created_at?: string
          day?: number
          grade?: string
          id?: string
          period?: number
          section?: string
          subject?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_schedule_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_volunteering: {
        Row: {
          academic_year: string
          activity_date: string | null
          activity_name: string
          created_at: string
          created_by: string
          end_date: string | null
          hours: number
          id: string
          notes: string
          organization: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          activity_date?: string | null
          activity_name?: string
          created_at?: string
          created_by?: string
          end_date?: string | null
          hours: number
          id?: string
          notes?: string
          organization?: string
          teacher_id: string
        }
        Update: {
          academic_year?: string
          activity_date?: string | null
          activity_name?: string
          created_at?: string
          created_by?: string
          end_date?: string | null
          hours?: number
          id?: string
          notes?: string
          organization?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_volunteering_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_work_records: {
        Row: {
          id: string
          item: string
          period_key: string
          teacher_id: string
          updated_at: string
          updated_by: string | null
          value: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          item: string
          period_key: string
          teacher_id: string
          updated_at?: string
          updated_by?: string | null
          value?: string
        }
        Update: {
          id?: string
          item?: string
          period_key?: string
          teacher_id?: string
          updated_at?: string
          updated_by?: string | null
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "teacher_work_records_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_work_settings: {
        Row: {
          disabled_items: NonNullable<Json>
          id: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          disabled_items?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Update: {
          disabled_items?: NonNullable<Json>
          id?: number
          updated_at?: string
        }
        Relationships: []
      }
      teachers: {
        Row: {
          created_at: string
          email: string | null
          full_name: string
          id: string
          national_id: string
          no_substitution: boolean
          phone: string
          specialization: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          national_id: string
          no_substitution?: boolean
          phone?: string
          specialization?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          national_id?: string
          no_substitution?: boolean
          phone?: string
          specialization?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      temporary_assignments: {
        Row: {
          body: string
          created_at: string
          created_by: string
          duration: string
          end_date: string
          id: string
          job_title: string
          national_id: string
          person_key: string
          person_name: string
          start_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          created_by?: string
          duration?: string
          end_date: string
          id?: string
          job_title?: string
          national_id?: string
          person_key: string
          person_name: string
          start_date: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string
          duration?: string
          end_date?: string
          id?: string
          job_title?: string
          national_id?: string
          person_key?: string
          person_name?: string
          start_date?: string
          updated_at?: string
        }
        Relationships: []
      }
      textbook_books: {
        Row: {
          created_at: string
          grade: number
          id: string
          list_id: string
          updated_at: string
          updated_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          grade: number
          id?: string
          list_id: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          created_at?: string
          grade?: number
          id?: string
          list_id?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "textbook_books_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "learning_outcome_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      textbook_lessons: {
        Row: {
          active: boolean
          book_id: string
          created_at: string
          id: string
          sort: number
          stopped_at: string | null
          title: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          book_id: string
          created_at?: string
          id?: string
          sort?: number
          stopped_at?: string | null
          title: string
          unit?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          book_id?: string
          created_at?: string
          id?: string
          sort?: number
          stopped_at?: string | null
          title?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "textbook_lessons_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "textbook_books"
            referencedColumns: ["id"]
          },
        ]
      }
      timetable_notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          is_read: boolean
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          id?: string
          is_read?: boolean
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          is_read?: boolean
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      tt_academic_years: {
        Row: {
          approved_at: string | null
          created_at: string
          created_by: string | null
          id: string
          logo_url: string
          max_class_daily: number
          name: string
          principal_name: string
          school_name: string
          school_type: string
          sem1_end: string | null
          sem1_start: string | null
          sem2_end: string | null
          sem2_start: string | null
          semester: string
          source_year_id: string | null
          stage_label: string
          tested_at: string | null
          week_days: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          logo_url?: string
          max_class_daily?: number
          name: string
          principal_name?: string
          school_name?: string
          school_type?: string
          sem1_end?: string | null
          sem1_start?: string | null
          sem2_end?: string | null
          sem2_start?: string | null
          semester?: string
          source_year_id?: string | null
          stage_label?: string
          tested_at?: string | null
          week_days?: number
        }
        Update: {
          approved_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          logo_url?: string
          max_class_daily?: number
          name?: string
          principal_name?: string
          school_name?: string
          school_type?: string
          sem1_end?: string | null
          sem1_start?: string | null
          sem2_end?: string | null
          sem2_start?: string | null
          semester?: string
          source_year_id?: string | null
          stage_label?: string
          tested_at?: string | null
          week_days?: number
        }
        Relationships: []
      }
      tt_card_relations: {
        Row: {
          capacity: number | null
          card_a: string
          card_b: string
          card_ids: string[]
          id: string
          kind: string
          min_gap: number | null
          name: string
          room_id: string | null
          strength: string
          weight: number
          year_id: string
        }
        ComputedFields: never
        Insert: {
          capacity?: number | null
          card_a: string
          card_b: string
          card_ids?: string[]
          id?: string
          kind?: string
          min_gap?: number | null
          name?: string
          room_id?: string | null
          strength?: string
          weight?: number
          year_id: string
        }
        Update: {
          capacity?: number | null
          card_a?: string
          card_b?: string
          card_ids?: string[]
          id?: string
          kind?: string
          min_gap?: number | null
          name?: string
          room_id?: string | null
          strength?: string
          weight?: number
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_card_relations_card_a_fkey"
            columns: ["card_a"]
            isOneToOne: false
            referencedRelation: "tt_lesson_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_card_relations_card_b_fkey"
            columns: ["card_b"]
            isOneToOne: false
            referencedRelation: "tt_lesson_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_card_relations_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "tt_rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_card_relations_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_class_groups: {
        Row: {
          created_at: string
          id: string
          name: string
          section_id: string
          year_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          section_id: string
          year_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          section_id?: string
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_class_groups_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "tt_sections"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_days: {
        Row: {
          active: boolean
          day_index: number
          id: string
          name: string
          year_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          day_index: number
          id?: string
          name: string
          year_id: string
        }
        Update: {
          active?: boolean
          day_index?: number
          id?: string
          name?: string
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_days_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_fairness_settings: {
        Row: {
          generation_weights: NonNullable<Json>
          id: string
          max_consecutive: number
          max_daily: number
          max_gaps: number | null
          max_late_consecutive: number | null
          max_late_weekly: number | null
          min_attendance_days: number | null
          spread_subjects: boolean
          year_id: string
        }
        ComputedFields: never
        Insert: {
          generation_weights?: NonNullable<Json>
          id?: string
          max_consecutive?: number
          max_daily?: number
          max_gaps?: number | null
          max_late_consecutive?: number | null
          max_late_weekly?: number | null
          min_attendance_days?: number | null
          spread_subjects?: boolean
          year_id: string
        }
        Update: {
          generation_weights?: NonNullable<Json>
          id?: string
          max_consecutive?: number
          max_daily?: number
          max_gaps?: number | null
          max_late_consecutive?: number | null
          max_late_weekly?: number | null
          min_attendance_days?: number | null
          spread_subjects?: boolean
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_fairness_settings_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: true
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_grades: {
        Row: {
          created_at: string
          id: string
          name: string
          sort: number
          stage_id: string | null
          year_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          sort?: number
          stage_id?: string | null
          year_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          sort?: number
          stage_id?: string | null
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_grades_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "tt_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_grades_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_holidays: {
        Row: {
          created_at: string
          end_date: string
          id: string
          kind: string
          name: string
          start_date: string
          year_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          kind?: string
          name: string
          start_date: string
          year_id: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          kind?: string
          name?: string
          start_date?: string
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_holidays_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_lesson_cards: {
        Row: {
          class_group_id: string | null
          consecutive: number
          created_at: string
          id: string
          room_id: string | null
          section_id: string
          subject_id: string
          tt_teacher_id: string | null
          weekly: number
          year_id: string
        }
        ComputedFields: never
        Insert: {
          class_group_id?: string | null
          consecutive?: number
          created_at?: string
          id?: string
          room_id?: string | null
          section_id: string
          subject_id: string
          tt_teacher_id?: string | null
          weekly?: number
          year_id: string
        }
        Update: {
          class_group_id?: string | null
          consecutive?: number
          created_at?: string
          id?: string
          room_id?: string | null
          section_id?: string
          subject_id?: string
          tt_teacher_id?: string | null
          weekly?: number
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_lesson_cards_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "tt_rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_lesson_cards_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "tt_sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_lesson_cards_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "tt_subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_lesson_cards_tt_teacher_id_fkey"
            columns: ["tt_teacher_id"]
            isOneToOne: false
            referencedRelation: "tt_teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_lesson_cards_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_periods: {
        Row: {
          end_time: string
          id: string
          kind: string
          name: string
          period_no: number
          sort: number
          stage_id: string | null
          start_time: string
          year_id: string
        }
        ComputedFields: never
        Insert: {
          end_time?: string
          id?: string
          kind?: string
          name?: string
          period_no: number
          sort?: number
          stage_id?: string | null
          start_time?: string
          year_id: string
        }
        Update: {
          end_time?: string
          id?: string
          kind?: string
          name?: string
          period_no?: number
          sort?: number
          stage_id?: string | null
          start_time?: string
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_periods_stage_id_fkey"
            columns: ["stage_id"]
            isOneToOne: false
            referencedRelation: "tt_stages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_periods_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_rooms: {
        Row: {
          capacity: number | null
          created_at: string
          id: string
          kind: string
          name: string
          year_id: string
        }
        ComputedFields: never
        Insert: {
          capacity?: number | null
          created_at?: string
          id?: string
          kind?: string
          name: string
          year_id: string
        }
        Update: {
          capacity?: number | null
          created_at?: string
          id?: string
          kind?: string
          name?: string
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_rooms_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_section_groups: {
        Row: {
          created_at: string
          id: string
          name: string
          section_ids: string[]
          year_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          section_ids?: string[]
          year_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          section_ids?: string[]
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_section_groups_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_sections: {
        Row: {
          created_at: string
          grade_id: string
          homeroom_teacher_id: string | null
          id: string
          name: string
          room_id: string | null
          students: number | null
          year_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          grade_id: string
          homeroom_teacher_id?: string | null
          id?: string
          name: string
          room_id?: string | null
          students?: number | null
          year_id: string
        }
        Update: {
          created_at?: string
          grade_id?: string
          homeroom_teacher_id?: string | null
          id?: string
          name?: string
          room_id?: string | null
          students?: number | null
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_sections_grade_id_fkey"
            columns: ["grade_id"]
            isOneToOne: false
            referencedRelation: "tt_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_sections_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_special_days: {
        Row: {
          created_at: string
          day_date: string
          id: string
          note: string
          periods: NonNullable<Json>
          year_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day_date: string
          id?: string
          note?: string
          periods?: NonNullable<Json>
          year_id: string
        }
        Update: {
          created_at?: string
          day_date?: string
          id?: string
          note?: string
          periods?: NonNullable<Json>
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_special_days_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_stages: {
        Row: {
          created_at: string
          id: string
          name: string
          sort: number
          year_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          sort?: number
          year_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          sort?: number
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_stages_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_subject_quotas: {
        Row: {
          grade_id: string
          id: string
          subject_id: string
          weekly: number
          year_id: string
        }
        ComputedFields: never
        Insert: {
          grade_id: string
          id?: string
          subject_id: string
          weekly?: number
          year_id: string
        }
        Update: {
          grade_id?: string
          id?: string
          subject_id?: string
          weekly?: number
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_subject_quotas_grade_id_fkey"
            columns: ["grade_id"]
            isOneToOne: false
            referencedRelation: "tt_grades"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_subject_quotas_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "tt_subjects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_subject_quotas_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_subjects: {
        Row: {
          allow_double: boolean
          avoid_after_break: boolean
          avoid_first: boolean
          color: string
          concurrent_capacity: number | null
          created_at: string
          heavy: boolean
          id: string
          kind: string
          max_daily: number
          name: string
          needs_room: boolean
          room_id: string | null
          shared_daily_limit: number | null
          shared_day_limits: NonNullable<Json>
          short_name: string
          sort: number
          year_id: string
        }
        ComputedFields: never
        Insert: {
          allow_double?: boolean
          avoid_after_break?: boolean
          avoid_first?: boolean
          color?: string
          concurrent_capacity?: number | null
          created_at?: string
          heavy?: boolean
          id?: string
          kind?: string
          max_daily?: number
          name: string
          needs_room?: boolean
          room_id?: string | null
          shared_daily_limit?: number | null
          shared_day_limits?: NonNullable<Json>
          short_name?: string
          sort?: number
          year_id: string
        }
        Update: {
          allow_double?: boolean
          avoid_after_break?: boolean
          avoid_first?: boolean
          color?: string
          concurrent_capacity?: number | null
          created_at?: string
          heavy?: boolean
          id?: string
          kind?: string
          max_daily?: number
          name?: string
          needs_room?: boolean
          room_id?: string | null
          shared_daily_limit?: number | null
          shared_day_limits?: NonNullable<Json>
          short_name?: string
          sort?: number
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_subjects_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "tt_rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_subjects_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_teacher_availability: {
        Row: {
          day: number
          id: string
          period: number
          status: string
          tt_teacher_id: string
          year_id: string
        }
        ComputedFields: never
        Insert: {
          day: number
          id?: string
          period: number
          status?: string
          tt_teacher_id: string
          year_id: string
        }
        Update: {
          day?: number
          id?: string
          period?: number
          status?: string
          tt_teacher_id?: string
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_teacher_availability_tt_teacher_id_fkey"
            columns: ["tt_teacher_id"]
            isOneToOne: false
            referencedRelation: "tt_teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_teacher_availability_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_teacher_roles: {
        Row: {
          id: string
          reduction: number
          role: string
          tt_teacher_id: string
          year_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          reduction?: number
          role: string
          tt_teacher_id: string
          year_id: string
        }
        Update: {
          id?: string
          reduction?: number
          role?: string
          tt_teacher_id?: string
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_teacher_roles_tt_teacher_id_fkey"
            columns: ["tt_teacher_id"]
            isOneToOne: false
            referencedRelation: "tt_teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_teacher_roles_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_teachers: {
        Row: {
          color: string
          created_at: string
          full_name: string
          id: string
          is_vacant: boolean
          max_consecutive: number | null
          max_daily: number | null
          max_gaps: number | null
          max_load: number
          phone: string
          rest_day: number | null
          short_name: string
          specialization: string
          stage_ids: string[]
          subject_ids: string[]
          teacher_id: string | null
          year_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          full_name: string
          id?: string
          is_vacant?: boolean
          max_consecutive?: number | null
          max_daily?: number | null
          max_gaps?: number | null
          max_load?: number
          phone?: string
          rest_day?: number | null
          short_name?: string
          specialization?: string
          stage_ids?: string[]
          subject_ids?: string[]
          teacher_id?: string | null
          year_id: string
        }
        Update: {
          color?: string
          created_at?: string
          full_name?: string
          id?: string
          is_vacant?: boolean
          max_consecutive?: number | null
          max_daily?: number | null
          max_gaps?: number | null
          max_load?: number
          phone?: string
          rest_day?: number | null
          short_name?: string
          specialization?: string
          stage_ids?: string[]
          subject_ids?: string[]
          teacher_id?: string | null
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_teachers_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_timetable_edit_logs: {
        Row: {
          action: string
          created_at: string
          details: NonNullable<Json>
          id: string
          user_id: string | null
          year_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          user_id?: string | null
          year_id: string
        }
        Update: {
          action?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          user_id?: string | null
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_timetable_edit_logs_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_timetable_slots: {
        Row: {
          card_id: string
          day: number
          id: string
          locked: boolean
          period: number
          room_id: string | null
          tt_teacher_id: string | null
          year_id: string
        }
        ComputedFields: never
        Insert: {
          card_id: string
          day: number
          id?: string
          locked?: boolean
          period: number
          room_id?: string | null
          tt_teacher_id?: string | null
          year_id: string
        }
        Update: {
          card_id?: string
          day?: number
          id?: string
          locked?: boolean
          period?: number
          room_id?: string | null
          tt_teacher_id?: string | null
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_timetable_slots_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "tt_lesson_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_timetable_slots_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "tt_rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_timetable_slots_tt_teacher_id_fkey"
            columns: ["tt_teacher_id"]
            isOneToOne: false
            referencedRelation: "tt_teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tt_timetable_slots_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      tt_versions: {
        Row: {
          approved: boolean
          assignments: NonNullable<Json>
          created_at: string
          generation_report: Json | null
          id: string
          name: string
          slots: NonNullable<Json>
          year_id: string
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          assignments?: NonNullable<Json>
          created_at?: string
          generation_report?: Json | null
          id?: string
          name: string
          slots?: NonNullable<Json>
          year_id: string
        }
        Update: {
          approved?: boolean
          assignments?: NonNullable<Json>
          created_at?: string
          generation_report?: Json | null
          id?: string
          name?: string
          slots?: NonNullable<Json>
          year_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tt_versions_year_id_fkey"
            columns: ["year_id"]
            isOneToOne: false
            referencedRelation: "tt_academic_years"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_signatures: {
        Row: {
          signature: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          signature: string
          updated_at?: string
          user_id: string
        }
        Update: {
          signature?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      visit_exchanges: {
        Row: {
          academic_year: string
          created_at: string
          created_by: string | null
          goal: string
          grade: string
          id: string
          items: NonNullable<Json>
          lesson_topic: string
          period: number | null
          positives: string
          recommendations: string
          section: string
          semester: number
          subject: string
          updated_at: string
          visit_date: string
          visited_teacher_id: string
          visitor_teacher_id: string
        }
        ComputedFields: never
        Insert: {
          academic_year?: string
          created_at?: string
          created_by?: string | null
          goal?: string
          grade?: string
          id?: string
          items?: NonNullable<Json>
          lesson_topic?: string
          period?: number | null
          positives?: string
          recommendations?: string
          section?: string
          semester?: number
          subject?: string
          updated_at?: string
          visit_date: string
          visited_teacher_id: string
          visitor_teacher_id: string
        }
        Update: {
          academic_year?: string
          created_at?: string
          created_by?: string | null
          goal?: string
          grade?: string
          id?: string
          items?: NonNullable<Json>
          lesson_topic?: string
          period?: number | null
          positives?: string
          recommendations?: string
          section?: string
          semester?: number
          subject?: string
          updated_at?: string
          visit_date?: string
          visited_teacher_id?: string
          visitor_teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "visit_exchanges_visited_teacher_id_fkey"
            columns: ["visited_teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visit_exchanges_visitor_teacher_id_fkey"
            columns: ["visitor_teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      visit_templates: {
        Row: {
          created_at: string
          file_name: string
          id: string
          info_fields: NonNullable<Json>
          is_active: boolean
          scale: NonNullable<Json>
          sections: NonNullable<Json>
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name?: string
          id?: string
          info_fields?: NonNullable<Json>
          is_active?: boolean
          scale?: NonNullable<Json>
          sections?: NonNullable<Json>
          title?: string
        }
        Update: {
          created_at?: string
          file_name?: string
          id?: string
          info_fields?: NonNullable<Json>
          is_active?: boolean
          scale?: NonNullable<Json>
          sections?: NonNullable<Json>
          title?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      acknowledge_assignment: { Args: { _id: string }; Returns: string }
      acknowledge_performance_review: {
        Args: { _comment: string; _id: string }
        Returns: string
      }
      acknowledge_staff_performance: {
        Args: { _comment?: string; _id: string }
        Returns: string
      }
      agenda_open_week: { Args: { _start: string }; Returns: undefined }
      approve_learning_outcomes: {
        Args: { _expected: number; _items: Json; _list: string }
        Returns: Json
      }
      asg_match: { Args: { _a: string; _b: string }; Returns: boolean }
      asg_norm: { Args: { _t: string }; Returns: string }
      attendance_person_excluded: {
        Args: { _date: string; _person: string; _staff: boolean }
        Returns: boolean
      }
      build_principal_weekly_report: {
        Args: { _start: string }
        Returns: string
      }
      can_access_plan_file: { Args: { _name: string }; Returns: boolean }
      can_manage_committee_cycle: { Args: { _cycle: string }; Returns: boolean }
      can_manage_community: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_manage_learning_outcomes: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_manage_participation: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_manage_registration: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_read_committee_cycle: { Args: { _cycle: string }; Returns: boolean }
      can_use_omr: { Args: Record<PropertyKey, never>; Returns: boolean }
      can_view_daily_followup: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      circ_norm: { Args: { _t: string }; Returns: string }
      circular_log: {
        Args: { _event: string; _id: string; _typed_name?: string }
        Returns: string
      }
      circular_mark_signed: {
        Args: { _id: string; _on?: boolean; _user: string }
        Returns: undefined
      }
      circular_sign: {
        Args: { _id: string; _save?: boolean; _signature: string }
        Returns: Json
      }
      committee_cycle_directory: {
        Args: { _cycle: string }
        Returns: {
          full_name: string
          job_title: string
          person_key: string
          user_id: string
        }[]
      }
      committee_file_access: {
        Args: { _name: string; _write: boolean }
        Returns: boolean
      }
      communication_create_batch: {
        Args: { _items: Json; _title: string }
        Returns: string
      }
      communication_directory: {
        Args: { _offset?: number }
        Returns: {
          category: string
          full_name: string
          grade: string
          person_key: string
          phone: string
          student_name: string
        }[]
      }
      community_survey_info: { Args: { _hash: string }; Returns: Json }
      community_survey_submit: {
        Args: {
          _answers: Json
          _hash: string
          _submission: string
          _type: string
        }
        Returns: string
      }
      complete_teacher_lateness_action: {
        Args: { _date: string; _stage: number; _teacher: string; _year: number }
        Returns: boolean
      }
      conduct_can_evaluate: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      conduct_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          job_title: string
          person_key: string
        }[]
      }
      conduct_my_person_keys: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      copy_diagnostic_test: {
        Args: { _id: string; _year: number }
        Returns: Json
      }
      correct_hadouri_departure: {
        Args: {
          _date: string
          _expected: Json
          _is_staff: boolean
          _mode: string
          _person_id: string
        }
        Returns: Json
      }
      correct_hadouri_record: {
        Args: {
          _arrival: string
          _date: string
          _excused: boolean
          _expected: Json
          _expected_note: string
          _is_staff: boolean
          _note: string
          _person_id: string
          _status: string
        }
        Returns: Json
      }
      create_lateness_deduction: {
        Args: { _data: Json }
        Returns: {
          academic_year: number
          closing_text: string
          created_at: string
          created_by: string
          decision_date: string
          deduction_days: number
          executed_at: string | null
          executed_by: string | null
          grade: string
          id: string
          is_staff: boolean
          job_number: string
          letter_text: string
          national_id: string
          period_from: string
          period_to: string
          person_id: string
          person_name: string
          previous_days: number
          principal_name: string
          rank: string
          school_name: string
          specialty: string
          total_minutes: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "lateness_deduction_decisions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_principal_weekly_report: {
        Args: { _start: string }
        Returns: string
      }
      create_remeasure_test: { Args: { _action: string }; Returns: Json }
      daily_followup_overview: { Args: { _date: string }; Returns: Json }
      delete_diagnostic_action: {
        Args: { _expected: number; _id: string }
        Returns: undefined
      }
      delete_diagnostic_attempt: {
        Args: { _expected: number; _student: string; _test: string }
        Returns: undefined
      }
      delete_diagnostic_test: { Args: { _id: string }; Returns: undefined }
      delete_own_performance_evidence: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      delete_school_participation_box: {
        Args: { _expected: string; _id: string }
        Returns: boolean
      }
      departure_followup: { Args: { _date: string }; Returns: Json }
      diag_bank_sync: { Args: { _test: string }; Returns: undefined }
      diag_can_apply: { Args: { _test: string }; Returns: boolean }
      diag_grade_no: { Args: { _t: string }; Returns: number }
      diag_manage_all: { Args: Record<PropertyKey, never>; Returns: boolean }
      diag_my_list_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      diag_my_scopes: {
        Args: Record<PropertyKey, never>
        Returns: {
          grade: number
          list_id: string
          section: string
        }[]
      }
      diag_my_test_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      diag_outcome_scores: {
        Args: { _year: number }
        Returns: {
          earned: number
          first_at: string
          outcome_id: string
          possible: number
          prior: boolean
          student_id: string
          test_id: string
        }[]
      }
      diag_score_answers: {
        Args: { _answers: Json; _questions: Json }
        Returns: Json
      }
      diag_section_access: {
        Args: { _grade: number; _list: string; _section: string }
        Returns: boolean
      }
      diag_section_key: { Args: { _t: string }; Returns: string }
      diag_student_access: {
        Args: { _student: string; _test: string }
        Returns: boolean
      }
      diag_student_class: {
        Args: { _label: string }
        Returns: {
          grade: number
          section: string
        }[]
      }
      diag_subject_key: { Args: { _t: string }; Returns: string }
      diag_subject_match: { Args: { _a: string; _b: string }; Returns: boolean }
      diagnostic_application_detail: { Args: { _test: string }; Returns: Json }
      diagnostic_file_data: { Args: { _year: number }; Returns: Json }
      diagnostic_followup: { Args: { _year: number }; Returns: Json }
      diagnostic_outcome_summary: {
        Args: { _year: number }
        Returns: {
          earned: number
          grade: number
          list_id: string
          number: string
          outcome_id: string
          outcome_text: string
          possible: number
          prior: boolean
          section: string
          students: number
          subject: string
          test_id: string
          title: string
        }[]
      }
      diagnostic_student_test: {
        Args: { _hash: string; _test: string }
        Returns: Json
      }
      diagnostic_test_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      diagnostic_test_detail: { Args: { _id: string }; Returns: Json }
      edit_bank_question: {
        Args: { _id: string; _marks: number; _qtype: string; _text: string }
        Returns: string
      }
      eval_action_heatmap: { Args: Record<PropertyKey, never>; Returns: Json }
      eval_assignment_role_match: {
        Args: { _role: string; _title: string }
        Returns: boolean
      }
      eval_can_approve: { Args: Record<PropertyKey, never>; Returns: boolean }
      eval_due_alerts: { Args: Record<PropertyKey, never>; Returns: undefined }
      eval_is_reviewer: { Args: Record<PropertyKey, never>; Returns: boolean }
      eval_log: {
        Args: { _action: string; _note: string; _req: string }
        Returns: undefined
      }
      eval_my_req_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      eval_reminder_day_off: { Args: { _d: string }; Returns: string }
      eval_review_many: {
        Args: { _ids: string[]; _note?: string; _status: string }
        Returns: number
      }
      eval_set_assignments: { Args: { _items: Json }; Returns: number }
      eval_set_due_dates: {
        Args: { _date: string; _ids: string[]; _manual_ids?: string[] }
        Returns: number
      }
      eval_set_status: {
        Args: { _id: string; _note?: string; _status: string }
        Returns: undefined
      }
      eval_team_overview: {
        Args: Record<PropertyKey, never>
        Returns: {
          approved: number
          assigned: number
          covered: number
          files: number
          job_title: string
          last_activity: string
          last_entry: string
          name: string
          overdue: number
          returned: number
          started: number
          submitted: number
          user_id: string
        }[]
      }
      eval_weekly_digest: { Args: { _today: string }; Returns: Json }
      eval_weekly_reminder: { Args: Record<PropertyKey, never>; Returns: Json }
      eval_weekly_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      generate_committee_reminders: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      grading_followup_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      hadouri_day_state: { Args: { _date: string }; Returns: Json }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_hadouri_day: {
        Args: {
          _date: string
          _expected: Json
          _rows: Json
          _source_hash: string
          _source_name: string
        }
        Returns: Json
      }
      is_platform_member: { Args: Record<PropertyKey, never>; Returns: boolean }
      lateness_followup_stage: { Args: { _minutes: number }; Returns: number }
      learning_outcome_in_use: { Args: { _id: string }; Returns: boolean }
      learning_outcome_key: { Args: { _n: string }; Returns: string }
      my_assignment_titles: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      my_committee_codes: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      my_curriculum_lesson_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      my_curriculum_plan_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      my_followup_codes: { Args: Record<PropertyKey, never>; Returns: string[] }
      my_growth_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      my_person_names: { Args: Record<PropertyKey, never>; Returns: string[] }
      my_plan_categories: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      my_plan_execution_tasks: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      my_staff_id: { Args: Record<PropertyKey, never>; Returns: string }
      my_teacher_id: { Args: Record<PropertyKey, never>; Returns: string }
      my_teacher_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      my_visit_plan_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      omr_build_essay_page_map: {
        Args: {
          _essays: Json
          _key: Json
          _parts: Json
          _restart: boolean
          _subject: string
        }
        Returns: Json
      }
      omr_delete_scan: { Args: { _scan: string }; Returns: string }
      omr_essay_page_scores: {
        Args: { _blocks: Json; _essays: Json; _marks: Json }
        Returns: Json
      }
      omr_essay_scores: { Args: { _essays: Json; _marks: Json }; Returns: Json }
      omr_review_essay_scan: {
        Args: { _expected: string; _marks: Json; _scan: string }
        Returns: string
      }
      omr_review_scan: {
        Args: { _answers: Json; _expected: string; _scan: string }
        Returns: string
      }
      omr_roster: {
        Args: { _exam: string }
        Returns: {
          grade: string
          id: string
          name: string
        }[]
      }
      omr_save_essay_scan: {
        Args: {
          _exam: string
          _marks: Json
          _page: number
          _path: string
          _student: string
        }
        Returns: string
      }
      omr_save_scan: {
        Args: {
          _answers: Json
          _exam: string
          _page: number
          _path: string
          _student: string
        }
        Returns: string
      }
      parent_partnership_info: { Args: { _hash: string }; Returns: Json }
      parent_partnership_submit: {
        Args: { _answers: Json; _hash: string; _submission: string }
        Returns: string
      }
      pd_survey_is_open: { Args: { _id: string }; Returns: boolean }
      permission_day_schedule: { Args: { _day: number }; Returns: Json }
      permission_directory: { Args: Record<PropertyKey, never>; Returns: Json }
      plan_execution_directory: {
        Args: { _category: string }
        Returns: {
          full_name: string
          job_title: string
          user_id: string
        }[]
      }
      plan_execution_file_access: {
        Args: { _name: string; _write?: boolean }
        Returns: boolean
      }
      platform_people_directory: {
        Args: { _category?: string }
        Returns: {
          full_name: string
          job_title: string
          person_key: string
          user_id: string
        }[]
      }
      prepare_diagnostic_application: {
        Args: { _config: Json; _methods: string[]; _test: string }
        Returns: string
      }
      question_bank_outcome_counts: {
        Args: { _grade: number; _list: string }
        Returns: {
          outcome_id: string
          questions: number
        }[]
      }
      question_bank_statistics: {
        Args: { _grade: number; _list: string }
        Returns: {
          answers: number
          correct: number
          rate: number
          root_id: string
          uses: number
        }[]
      }
      recognition_log: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          is_mine: boolean
          kind: string
          notes: string
          reason: string
          rec_date: string
          teacher_name: string
        }[]
      }
      record_missed_duty: {
        Args: {
          _date: string
          _minutes: number
          _note?: string
          _remove?: boolean
        }
        Returns: undefined
      }
      record_platform_visit: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      registration_mark_noor: {
        Args: {
          _class: string
          _expected: string
          _id: string
          _reference: string
        }
        Returns: string
      }
      registration_public_create: {
        Args: {
          _data: Json
          _hash: string
          _secret: string
          _submission: string
        }
        Returns: string
      }
      registration_required_files: {
        Args: {
          _details: Json
          _grade: string
          _identity: string
          _type: string
        }
        Returns: string[]
      }
      remedial_plan_snapshot: { Args: { p: Json }; Returns: Json }
      reopen_diagnostic_test: {
        Args: { _expected: number; _id: string }
        Returns: number
      }
      result_class_teacher_ids: {
        Args: { _class: string; _subject: string }
        Returns: string[]
      }
      result_distribute_one: {
        Args: { _expected?: string; _id: string }
        Returns: Json
      }
      result_distribution_apply: { Args: { _overrides?: Json }; Returns: Json }
      result_distribution_begin: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      result_distribution_finish: { Args: { _backup: string }; Returns: Json }
      result_distribution_matches: {
        Args: { _id: string }
        Returns: {
          candidates: Json
          class_key: string
          method: string
          source_name: string
          student_id: string
        }[]
      }
      result_distribution_page: {
        Args: { _limit?: number; _offset?: number }
        Returns: Json
      }
      result_distribution_preview: { Args: { _id?: string }; Returns: Json }
      result_distribution_step: {
        Args: { _backup: string; _id: string; _overrides?: Json }
        Returns: Json
      }
      result_name_key: { Args: { _name: string }; Returns: string }
      result_name_links: {
        Args: { _grade: string; _id: string; _students: Json; _wizard: Json }
        Returns: Json
      }
      result_name_overlap: { Args: { _a: string; _b: string }; Returns: number }
      result_name_parts: { Args: { _name: string }; Returns: string[] }
      result_relink_names: { Args: { _grade_no?: string }; Returns: number }
      result_subject_key: { Args: { _s: string }; Returns: string }
      save_attendance_daily_note: {
        Args: {
          _date: string
          _expected: string
          _is_staff: boolean
          _note: string
          _person_id: string
        }
        Returns: string
      }
      save_attendance_exclusion: {
        Args: {
          _excluded: boolean
          _expected: string
          _person: string
          _scope: string
          _staff: boolean
        }
        Returns: string
      }
      save_committee_closing_report: {
        Args: { _cycle: string; _title: string }
        Returns: string
      }
      save_conduct_month: {
        Args: {
          _expected: number
          _items: Json
          _month: string
          _person: string
          _recommendations: string
        }
        Returns: {
          alert: boolean
          completed: boolean
          created_at: string
          created_by: string | null
          evaluator_name: string
          id: string
          items: NonNullable<Json>
          month: string
          percentage: number | null
          person_key: string
          recommendations: string
          revision: number
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "conduct_monthly_evaluations"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_diagnostic_action: {
        Args: { _data: Json; _expected: number; _id: string }
        Returns: string
      }
      save_diagnostic_marks: {
        Args: {
          _expected: number
          _scores: Json
          _student: string
          _test: string
        }
        Returns: string
      }
      save_diagnostic_paper: {
        Args: { _answers: Json; _page: number; _student: string; _test: string }
        Returns: string
      }
      save_diagnostic_plan: {
        Args: {
          _action: string
          _expected: number
          _plan: Json
          _student: string
        }
        Returns: number
      }
      save_diagnostic_test: {
        Args: { _approve: boolean; _data: Json; _expected: number; _id: string }
        Returns: Json
      }
      save_distributed_result: {
        Args: { _expected: string; _id: string; _row: Json }
        Returns: Json
      }
      save_duty_semester: {
        Args: {
          _actor: string
          _days: Json
          _expected_rows: Json
          _expected_settings?: string
          _rows: Json
          _targets: Json
          _year: string
        }
        Returns: undefined
      }
      save_lateness_deduction: {
        Args: {
          _data: Json
          _execute?: boolean
          _expected: string
          _id: string
        }
        Returns: {
          academic_year: number
          closing_text: string
          created_at: string
          created_by: string
          decision_date: string
          deduction_days: number
          executed_at: string | null
          executed_by: string | null
          grade: string
          id: string
          is_staff: boolean
          job_number: string
          letter_text: string
          national_id: string
          period_from: string
          period_to: string
          person_id: string
          person_name: string
          previous_days: number
          principal_name: string
          rank: string
          school_name: string
          specialty: string
          total_minutes: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "lateness_deduction_decisions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_outcome_journey: {
        Args: {
          _expected: string
          _grades: Json
          _lessons: string[]
          _outcome: string
        }
        Returns: string
      }
      save_plan_execution: {
        Args: { _expected: Json; _item: string; _patch: Json; _plan: string }
        Returns: Json
      }
      save_remedial_steps:
        | {
            Args: {
              _analysis_id: string
              _approve?: boolean
              _official: Json
              _plan_id: string
            }
            Returns: Json
          }
        | {
            Args: {
              _analysis_id: string
              _approve: boolean
              _official: Json
              _plan_id: string
              _signature: string
            }
            Returns: Json
          }
        | {
            Args: {
              _analysis_id: string
              _approve: boolean
              _official: Json
              _period_followup: Json
              _plan_id: string
              _signature: string
            }
            Returns: Json
          }
      save_result_revision: {
        Args: {
          _choice?: string
          _expected: string
          _id: string
          _previous?: Json
          _row: Json
        }
        Returns: Json
      }
      save_school_plan_items: {
        Args: {
          _expected: string
          _file_name: string
          _file_path: string
          _items: Json
          _plan: string
          _title: string
          _uploaded: boolean
        }
        Returns: {
          category: string
          created_at: string
          file_name: string
          file_path: string | null
          id: string
          items: NonNullable<Json>
          plan_kind: string
          result_data: Json | null
          title: string
          updated_at: string
          uploaded_plan: boolean
          weekly_data: NonNullable<Json>
        }
        SetofOptions: {
          from: "*"
          to: "school_plans"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_school_role_performance: {
        Args: { _actor: string; _expected?: string; _row: Json }
        Returns: {
          academic_year: string
          approved_at: string | null
          approved_by: string | null
          created_at: string
          created_by: string
          elements: NonNullable<Json>
          feedback: string
          id: string
          improvements: string
          job_title: string
          model: string
          notes: NonNullable<Json>
          owner_user_id: string | null
          period: string
          person_key: string
          person_name: string
          scores: NonNullable<Json>
          source_page: number
          source_url: string
          status: string
          strengths: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "school_role_performance_reviews"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_school_schedule: {
        Args: { _delete_ids: string[]; _expected: Json; _rows: Json }
        Returns: undefined
      }
      save_school_schedule_override: {
        Args: {
          _confirmation: string
          _delete_ids: string[]
          _expected: Json
          _rows: Json
        }
        Returns: undefined
      }
      save_staff_performance: {
        Args: {
          _approve?: boolean
          _data: Json
          _expected: string
          _id: string
        }
        Returns: {
          academic_year: string
          acknowledged_at: string | null
          approved_at: string | null
          approved_by: string | null
          competencies: NonNullable<Json>
          employee_comment: string
          feedback: string
          goals: NonNullable<Json>
          growth: NonNullable<Json>
          id: string
          improvements: string
          job_title: string
          objectives_share: number | null
          period: string
          staff_id: string
          status: string
          strengths: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "staff_performance_reviews"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_student_directory: {
        Args: {
          _expected: string
          _grade: string
          _id: string
          _name: string
          _phone: string
        }
        Returns: Json
      }
      save_student_directory_with_transfer: {
        Args: {
          _expected: string
          _grade: string
          _id: string
          _name: string
          _phone: string
        }
        Returns: Json
      }
      save_textbook_lessons: {
        Args: { _expected: number; _grade: number; _items: Json; _list: string }
        Returns: Json
      }
      schedule_class_key: {
        Args: { _grade: string; _section: string }
        Returns: string
      }
      school_day_off_label: { Args: { _d: string }; Returns: string }
      school_participation_info: { Args: { _token: string }; Returns: Json }
      school_performance_people: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          is_teacher: boolean
          job_title: string
          person_key: string
          user_id: string
        }[]
      }
      set_diagnostic_student_token: {
        Args: { _hash: string; _student: string; _test: string }
        Returns: undefined
      }
      set_diagnostic_threshold: { Args: { _value: number }; Returns: number }
      staff_performance_eligible: { Args: { _staff: string }; Returns: boolean }
      staff_school_schedule: {
        Args: { _date: string; _day: number }
        Returns: Json
      }
      student_directory_class: { Args: { _label: string }; Returns: string }
      student_directory_norm: { Args: { _name: string }; Returns: string }
      student_directory_replace_names: {
        Args: { _key?: string; _new: string; _old: string; _value: Json }
        Returns: Json
      }
      student_level_access: {
        Args: {
          _ip_hash: string
          _phone: string
          _phone_hash: string
          _token_hash: string
        }
        Returns: Json
      }
      student_level_logout: {
        Args: { _token_hash: string }
        Returns: undefined
      }
      student_level_phone: { Args: { _raw: string }; Returns: string }
      student_level_session: { Args: { _token_hash: string }; Returns: string }
      submit_diagnostic_student: {
        Args: { _answers: Json; _hash: string; _test: string }
        Returns: Json
      }
      submit_school_participation: {
        Args: {
          _body: string
          _client_hash: string
          _name: string
          _submission: string
          _token: string
        }
        Returns: string
      }
      substitution_fairness: {
        Args: { _from: string; _to: string }
        Returns: {
          cnt: number
          name: string
        }[]
      }
      teacher_lateness_followup: {
        Args: { _date: string; _year: number }
        Returns: Json
      }
      textbook_lesson_in_use: { Args: { _id: string }; Returns: boolean }
      timetable_readonly_view: {
        Args: Record<PropertyKey, never>
        Returns: {
          day: number
          grade: string
          period: number
          section: string
          subject: string
          teacher_name: string
        }[]
      }
      tt_copy_year: { Args: { _name: string; _src: string }; Returns: string }
      tt_save_editor: {
        Args: { _expected: Json; _logs: Json; _slots: Json; _year: string }
        Returns: undefined
      }
      tt_save_editor_full: {
        Args: {
          _assignments: Json
          _expected: Json
          _expected_cards: Json
          _logs: Json
          _slots: Json
          _year: string
        }
        Returns: undefined
      }
      visit_exchange_directory: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "user" | "teacher" | "staff"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user", "teacher", "staff"],
    },
  },
} as const
