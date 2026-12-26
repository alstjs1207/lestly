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
    PostgrestVersion: "14.1"
  }
  pgmq_public: {
    Tables: { [_ in never]: never }
    Views: { [_ in never]: never }
    Functions: { pop: { Args: { queue_name: string }; Returns: { message: Json } | null } }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
  public: {
    Tables: {
      session_actions: {
        Row: { organization_id: string; actor_id: string; request_id: string; program_id: number; starts_at: string; ends_at: string; destination: string | null; action: string; request: Json; result: Json; created_at: string; closed: boolean; reopened_at: string | null }
        Insert: { organization_id: string; actor_id: string; request_id: string; program_id: number; starts_at: string; ends_at: string; destination?: string | null; action: string; request: Json; result: Json; created_at?: string; closed: boolean; reopened_at?: string | null }
        Update: Partial<Database["public"]["Tables"]["session_actions"]["Insert"]>
        Relationships: [
          { foreignKeyName: "session_actions_organization_id_fkey"; columns: ["organization_id"]; isOneToOne: false; referencedRelation: "organizations"; referencedColumns: ["organization_id"] }
        ]
      }
      booking_blocks: {
        Row: { block_id: string; organization_id: string; blocked_date: string; program_id: number | null; start_time: string | null; internal_note: string; created_at: string; created_by: string | null; released_at: string | null; released_by: string | null }
        Insert: { block_id?: string; organization_id: string; blocked_date: string; program_id?: number | null; start_time?: string | null; internal_note?: string; created_at?: string; created_by?: string | null; released_at?: string | null; released_by?: string | null }
        Update: { block_id?: string; organization_id?: string; blocked_date?: string; program_id?: number | null; start_time?: string | null; internal_note?: string; created_at?: string; created_by?: string | null; released_at?: string | null; released_by?: string | null }
        Relationships: [
          { foreignKeyName: "booking_blocks_organization_id_fkey"; columns: ["organization_id"]; isOneToOne: false; referencedRelation: "organizations"; referencedColumns: ["organization_id"] },
          { foreignKeyName: "booking_blocks_program_tenant_fk"; columns: ["program_id", "organization_id"]; isOneToOne: false; referencedRelation: "programs"; referencedColumns: ["program_id", "organization_id"] },
          { foreignKeyName: "booking_blocks_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["profile_id"] },
          { foreignKeyName: "booking_blocks_released_by_fkey"; columns: ["released_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["profile_id"] }
        ]
      }
      attendance_events: {
        Row: { event_id: number; organization_id: string; schedule_id: number; version: number; previous_status: string; status: string; actor_profile_id: string; actor_name: string; recorded_at: string; snapshot: Json }
        Insert: { event_id?: never; organization_id: string; schedule_id: number; version: number; previous_status: string; status: string; actor_profile_id: string; actor_name: string; recorded_at?: string; snapshot: Json }
        Update: { event_id?: never; organization_id?: string; schedule_id?: number; version?: number; previous_status?: string; status?: string; actor_profile_id?: string; actor_name?: string; recorded_at?: string; snapshot?: Json }
        Relationships: []
      }
      student_account_access: {
        Row: { profile_id: string; blocked: boolean; valid_after: number }
        Insert: { profile_id: string; blocked?: boolean; valid_after?: number }
        Update: { profile_id?: string; blocked?: boolean; valid_after?: number }
        Relationships: [{ foreignKeyName: "student_account_access_profile_id_fkey"; columns: ["profile_id"]; isOneToOne: true; referencedRelation: "profiles"; referencedColumns: ["profile_id"] }]
      }

      in_app_notifications: {
        Row: {
          created_at: string
          in_app_notification_id: number
          is_read: boolean
          message: string
          notification_id: number | null
          organization_id: string
          read_at: string | null
          read_by: string | null
          template_type: string
        }
        Insert: {
          created_at?: string
          in_app_notification_id?: number
          is_read?: boolean
          message: string
          notification_id?: number | null
          organization_id: string
          read_at?: string | null
          read_by?: string | null
          template_type: string
        }
        Update: {
          created_at?: string
          in_app_notification_id?: number
          is_read?: boolean
          message?: string
          notification_id?: number | null
          organization_id?: string
          read_at?: string | null
          read_by?: string | null
          template_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "in_app_notifications_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["notification_id"]
          },
          {
            foreignKeyName: "in_app_notifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["organization_id"]
          },
          {
            foreignKeyName: "in_app_notifications_read_by_fkey"
            columns: ["read_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      instructors: {
        Row: {
          career: Json | null
          created_at: string
          info: string | null
          instructor_id: number
          name: string
          organization_id: string
          push_profile_id: string | null
          photo_url: string | null
          sns: Json | null
          updated_at: string
        }
        Insert: {
          career?: Json | null
          created_at?: string
          info?: string | null
          instructor_id?: never
          name: string
          organization_id: string
          push_profile_id?: string | null
          photo_url?: string | null
          sns?: Json | null
          updated_at?: string
        }
        Update: {
          career?: Json | null
          created_at?: string
          info?: string | null
          instructor_id?: never
          name?: string
          organization_id?: string
          push_profile_id?: string | null
          photo_url?: string | null
          sns?: Json | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "instructors_push_profile_id_fkey"
            columns: ["push_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "instructors_organization_id_organizations_organization_id_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["organization_id"]
          },
        ]
      }
      notifications: {
        Row: {
          delivery_cancelled_at: string | null
          alimtalk_error_code: string | null
          alimtalk_error_message: string | null
          alimtalk_message_id: string | null
          alimtalk_sent_at: string | null
          alimtalk_status: Database["public"]["Enums"]["alimtalk_status"] | null
          alimtalk_template_code: string | null
          alimtalk_variables: Json | null
          consult_completed_at: string | null
          consult_completed_by: string | null
          consult_message: string | null
          consult_notes: string | null
          consult_result: Database["public"]["Enums"]["consult_result"] | null
          consult_status: Database["public"]["Enums"]["consult_status"] | null
          created_at: string
          email_error_message: string | null
          email_sent_at: string | null
          email_status: Database["public"]["Enums"]["email_status"] | null
          notification_id: number
          organization_id: string
          parent_notification_id: number | null
          program_id: number | null
          recipient_email: string | null
          recipient_name: string | null
          recipient_phone: string
          recipient_profile_id: string | null
          reminder_generated: boolean | null
          retry_count: number | null
          schedule_id: number | null
          scheduled_send_at: string | null
          send_mode: Database["public"]["Enums"]["send_mode"] | null
          sender_profile_id: string | null
          type: Database["public"]["Enums"]["notification_type"]
          updated_at: string
        }
        Insert: {
          delivery_cancelled_at?: string | null
          alimtalk_error_code?: string | null
          alimtalk_error_message?: string | null
          alimtalk_message_id?: string | null
          alimtalk_sent_at?: string | null
          alimtalk_status?:
            | Database["public"]["Enums"]["alimtalk_status"]
            | null
          alimtalk_template_code?: string | null
          alimtalk_variables?: Json | null
          consult_completed_at?: string | null
          consult_completed_by?: string | null
          consult_message?: string | null
          consult_notes?: string | null
          consult_result?: Database["public"]["Enums"]["consult_result"] | null
          consult_status?: Database["public"]["Enums"]["consult_status"] | null
          created_at?: string
          email_error_message?: string | null
          email_sent_at?: string | null
          email_status?: Database["public"]["Enums"]["email_status"] | null
          notification_id?: number
          organization_id: string
          parent_notification_id?: number | null
          program_id?: number | null
          recipient_email?: string | null
          recipient_name?: string | null
          recipient_phone: string
          recipient_profile_id?: string | null
          reminder_generated?: boolean | null
          retry_count?: number | null
          schedule_id?: number | null
          scheduled_send_at?: string | null
          send_mode?: Database["public"]["Enums"]["send_mode"] | null
          sender_profile_id?: string | null
          type: Database["public"]["Enums"]["notification_type"]
          updated_at?: string
        }
        Update: {
          delivery_cancelled_at?: string | null
          alimtalk_error_code?: string | null
          alimtalk_error_message?: string | null
          alimtalk_message_id?: string | null
          alimtalk_sent_at?: string | null
          alimtalk_status?:
            | Database["public"]["Enums"]["alimtalk_status"]
            | null
          alimtalk_template_code?: string | null
          alimtalk_variables?: Json | null
          consult_completed_at?: string | null
          consult_completed_by?: string | null
          consult_message?: string | null
          consult_notes?: string | null
          consult_result?: Database["public"]["Enums"]["consult_result"] | null
          consult_status?: Database["public"]["Enums"]["consult_status"] | null
          created_at?: string
          email_error_message?: string | null
          email_sent_at?: string | null
          email_status?: Database["public"]["Enums"]["email_status"] | null
          notification_id?: number
          organization_id?: string
          parent_notification_id?: number | null
          program_id?: number | null
          recipient_email?: string | null
          recipient_name?: string | null
          recipient_phone?: string
          recipient_profile_id?: string | null
          reminder_generated?: boolean | null
          retry_count?: number | null
          schedule_id?: number | null
          scheduled_send_at?: string | null
          send_mode?: Database["public"]["Enums"]["send_mode"] | null
          sender_profile_id?: string | null
          type?: Database["public"]["Enums"]["notification_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_consult_completed_by_fkey"
            columns: ["consult_completed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "notifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["organization_id"]
          },
          {
            foreignKeyName: "notifications_parent_notification_id_fkey"
            columns: ["parent_notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["notification_id"]
          },
          {
            foreignKeyName: "notifications_program_id_fkey"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["program_id"]
          },
          {
            foreignKeyName: "notifications_recipient_profile_id_fkey"
            columns: ["recipient_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "notifications_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "schedules"
            referencedColumns: ["schedule_id"]
          },
          {
            foreignKeyName: "notifications_sender_profile_id_fkey"
            columns: ["sender_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          organization_id: string
          profile_id: string
          role: Database["public"]["Enums"]["user_role"]
          student_phone: string | null
          state: Database["public"]["Enums"]["user_state"]
          type: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          organization_id: string
          profile_id: string
          role?: Database["public"]["Enums"]["user_role"]
          student_phone?: string | null
          state?: Database["public"]["Enums"]["user_state"]
          type?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          profile_id?: string
          role?: Database["public"]["Enums"]["user_role"]
          student_phone?: string | null
          state?: Database["public"]["Enums"]["user_state"]
          type?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_student_type_fk"
            columns: ["organization_id", "type"]
            isOneToOne: false
            referencedRelation: "organization_student_types"
            referencedColumns: ["organization_id", "code"]
          },
          {
            foreignKeyName: "organization_members_organization_id_organizations_organization"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["organization_id"]
          },
          {
            foreignKeyName: "organization_members_profile_id_profiles_fk"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      organization_templates: {
        Row: {
          alimtalk_enabled: boolean
          batch_start_hour: number | null
          channel: Database["public"]["Enums"]["template_channel"]
          created_at: string
          email_enabled: boolean
          hours_before: number | null
          org_template_id: number
          organization_id: string
          scheduled_send_time: string | null
          send_timing: Database["public"]["Enums"]["send_timing"]
          status: Database["public"]["Enums"]["template_status"]
          super_template_id: number
          updated_at: string
        }
        Insert: {
          alimtalk_enabled?: boolean
          batch_start_hour?: number | null
          channel?: Database["public"]["Enums"]["template_channel"]
          created_at?: string
          email_enabled?: boolean
          hours_before?: number | null
          org_template_id?: number
          organization_id: string
          scheduled_send_time?: string | null
          send_timing: Database["public"]["Enums"]["send_timing"]
          status?: Database["public"]["Enums"]["template_status"]
          super_template_id: number
          updated_at?: string
        }
        Update: {
          alimtalk_enabled?: boolean
          batch_start_hour?: number | null
          channel?: Database["public"]["Enums"]["template_channel"]
          created_at?: string
          email_enabled?: boolean
          hours_before?: number | null
          org_template_id?: number
          organization_id?: string
          scheduled_send_time?: string | null
          send_timing?: Database["public"]["Enums"]["send_timing"]
          status?: Database["public"]["Enums"]["template_status"]
          super_template_id?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["organization_id"]
          },
          {
            foreignKeyName: "organization_templates_super_template_id_fkey"
            columns: ["super_template_id"]
            isOneToOne: false
            referencedRelation: "super_templates"
            referencedColumns: ["super_template_id"]
          },
        ]
      }
      organization_student_types: {
        Row: { organization_id: string; code: string; label: string; sort_order: number; is_active: boolean; is_default: boolean }
        Insert: { organization_id: string; code: string; label: string; sort_order?: number; is_active?: boolean; is_default?: boolean }
        Update: { organization_id?: string; code?: string; label?: string; sort_order?: number; is_active?: boolean; is_default?: boolean }
        Relationships: [{
          foreignKeyName: "organization_student_types_organization_id_fkey"
          columns: ["organization_id"]
          isOneToOne: false
          referencedRelation: "organizations"
          referencedColumns: ["organization_id"]
        }]
      }
      organizations: {
        Row: {
          created_at: string
          description: string | null
          name: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          name: string
          organization_id?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          approved_at: string
          created_at: string
          metadata: Json
          order_id: string
          order_name: string
          payment_id: number
          payment_key: string
          raw_data: Json
          receipt_url: string
          requested_at: string
          status: string
          total_amount: number
          updated_at: string
          user_id: string | null
        }
        Insert: {
          approved_at: string
          created_at?: string
          metadata: Json
          order_id: string
          order_name: string
          payment_id?: never
          payment_key: string
          raw_data: Json
          receipt_url: string
          requested_at: string
          status: string
          total_amount: number
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          approved_at?: string
          created_at?: string
          metadata?: Json
          order_id?: string
          order_name?: string
          payment_id?: never
          payment_key?: string
          raw_data?: Json
          receipt_url?: string
          requested_at?: string
          status?: string
          total_amount?: number
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          auth_user_id: string | null
          avatar_url: string | null
          birth_date: string | null
          class_end_date: string | null
          class_start_date: string | null
          color: string | null
          contact_email: string | null
          created_at: string
          description: string | null
          is_signup_complete: boolean
          marketing_consent: boolean
          name: string
          parent_name: string | null
          parent_phone: string | null
          phone_normalized: string | null
          phone: string | null
          profile_id: string
          region: string | null
          updated_at: string
        }
        Insert: {
          auth_user_id?: string | null
          avatar_url?: string | null
          birth_date?: string | null
          class_end_date?: string | null
          class_start_date?: string | null
          color?: string | null
          contact_email?: string | null
          created_at?: string
          description?: string | null
          is_signup_complete?: boolean
          marketing_consent?: boolean
          name: string
          parent_name?: string | null
          parent_phone?: string | null
          phone_normalized?: never
          phone?: string | null
          profile_id?: string
          region?: string | null
          updated_at?: string
        }
        Update: {
          auth_user_id?: string | null
          avatar_url?: string | null
          birth_date?: string | null
          class_end_date?: string | null
          class_start_date?: string | null
          color?: string | null
          contact_email?: string | null
          created_at?: string
          description?: string | null
          is_signup_complete?: boolean
          marketing_consent?: boolean
          name?: string
          parent_name?: string | null
          parent_phone?: string | null
          phone_normalized?: never
          phone?: string | null
          profile_id?: string
          region?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      student_invites: {
        Row: {
          created_at: string
          created_by_profile_id: string
          expires_at: string
          invite_id: string
          organization_id: string
          profile_id: string
          revoked_at: string | null
          token_hash: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          created_by_profile_id: string
          expires_at: string
          invite_id?: string
          organization_id: string
          profile_id: string
          revoked_at?: string | null
          token_hash: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          created_by_profile_id?: string
          expires_at?: string
          invite_id?: string
          organization_id?: string
          profile_id?: string
          revoked_at?: string | null
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_invites_created_by_profile_id_fkey"
            columns: ["created_by_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "student_invites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["organization_id"]
          },
          {
            foreignKeyName: "student_invites_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      programs: {
        Row: {
          booking_entitlement_mode: string
          weekly_starts: string[] | null
          booking_duration_minutes: number[]
          cover_image_url: string | null
          created_at: string
          curriculum: Json | null
          description: string | null
          duration_minutes: number
          instructor_id: number | null
          is_public: boolean | null
          level: Database["public"]["Enums"]["program_level"] | null
          location_address: string | null
          location_type: string | null
          max_capacity: number
          organization_id: string
          price: number | null
          program_id: number
          slug: string | null
          status: Database["public"]["Enums"]["program_status"]
          subtitle: string | null
          thumbnail_url: string | null
          title: string
          total_sessions: number | null
          updated_at: string
        }
        Insert: {
          booking_entitlement_mode?: string
          weekly_starts?: string[] | null
          booking_duration_minutes?: number[]
          cover_image_url?: string | null
          created_at?: string
          curriculum?: Json | null
          description?: string | null
          duration_minutes?: number
          instructor_id?: number | null
          is_public?: boolean | null
          level?: Database["public"]["Enums"]["program_level"] | null
          location_address?: string | null
          location_type?: string | null
          max_capacity?: number
          organization_id: string
          price?: number | null
          program_id?: never
          slug?: string | null
          status?: Database["public"]["Enums"]["program_status"]
          subtitle?: string | null
          thumbnail_url?: string | null
          title: string
          total_sessions?: number | null
          updated_at?: string
        }
        Update: {
          booking_entitlement_mode?: string
          weekly_starts?: string[] | null
          booking_duration_minutes?: number[]
          cover_image_url?: string | null
          created_at?: string
          curriculum?: Json | null
          description?: string | null
          duration_minutes?: number
          instructor_id?: number | null
          is_public?: boolean | null
          level?: Database["public"]["Enums"]["program_level"] | null
          location_address?: string | null
          location_type?: string | null
          max_capacity?: number
          organization_id?: string
          price?: number | null
          program_id?: never
          slug?: string | null
          status?: Database["public"]["Enums"]["program_status"]
          subtitle?: string | null
          thumbnail_url?: string | null
          title?: string
          total_sessions?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "programs_instructor_id_instructors_instructor_id_fk"
            columns: ["instructor_id"]
            isOneToOne: false
            referencedRelation: "instructors"
            referencedColumns: ["instructor_id"]
          },
          {
            foreignKeyName: "programs_organization_id_organizations_organization_id_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["organization_id"]
          },
        ]
      }
      push_deliveries: {
        Row: {
          attempts: number
          claim_token: string | null
          delivery_id: string
          event_id: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          sent_at: string | null
          status: string
          subscription_id: string
        }
        Insert: {
          attempts?: number
          claim_token?: string | null
          delivery_id?: string
          event_id: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          sent_at?: string | null
          status?: string
          subscription_id: string
        }
        Update: {
          attempts?: number
          claim_token?: string | null
          delivery_id?: string
          event_id?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          sent_at?: string | null
          status?: string
          subscription_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_deliveries_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "push_events"
            referencedColumns: ["event_id"]
          },
          {
            foreignKeyName: "push_deliveries_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "push_subscriptions"
            referencedColumns: ["subscription_id"]
          },
        ]
      }
      push_events: {
        Row: {
          actor_profile_id: string
          body: string
          created_at: string
          event_id: string
          event_type: string
          instructor_id: number
          organization_id: string
          recipient_profile_id: string
          schedule_id: number
          title: string
        }
        Insert: {
          actor_profile_id: string
          body: string
          created_at?: string
          event_id?: string
          event_type: string
          instructor_id: number
          organization_id: string
          recipient_profile_id: string
          schedule_id: number
          title: string
        }
        Update: {
          actor_profile_id?: string
          body?: string
          created_at?: string
          event_id?: string
          event_type?: string
          instructor_id?: number
          organization_id?: string
          recipient_profile_id?: string
          schedule_id?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_events_actor_profile_id_fkey"
            columns: ["actor_profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "push_events_instructor_id_organization_id_fkey"
            columns: ["instructor_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "instructors"
            referencedColumns: ["instructor_id", "organization_id"]
          },
          {
            foreignKeyName: "push_events_organization_id_recipient_profile_id_fkey"
            columns: ["organization_id", "recipient_profile_id"]
            isOneToOne: false
            referencedRelation: "organization_members"
            referencedColumns: ["organization_id", "profile_id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          device_id: string
          endpoint: string
          expires_at: string | null
          organization_id: string
          p256dh: string
          profile_id: string
          subscription_id: string
          updated_at: string
        }
        Insert: {
          auth: string
          created_at?: string
          device_id: string
          endpoint: string
          expires_at?: string | null
          organization_id: string
          p256dh: string
          profile_id: string
          subscription_id?: string
          updated_at?: string
        }
        Update: {
          auth?: string
          created_at?: string
          device_id?: string
          endpoint?: string
          expires_at?: string | null
          organization_id?: string
          p256dh?: string
          profile_id?: string
          subscription_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_organization_id_profile_id_fkey"
            columns: ["organization_id", "profile_id"]
            isOneToOne: false
            referencedRelation: "organization_members"
            referencedColumns: ["organization_id", "profile_id"]
          },
        ]
      }
      schedules: {
        Row: {
          booking_entitlement_mode: string
          lesson_pass_id: string | null
          attendance_status: string
          attendance_version: number
          attendance_updated_at: string | null
          attendance_updated_by: string | null
          cancellation_policy: Json
          cancelled_at: string | null
          created_at: string
          end_time: string
          is_exception: boolean
          organization_id: string
          parent_schedule_id: number | null
          program_id: number
          rrule: string | null
          schedule_id: number
          start_time: string
          student_id: string
          updated_at: string
        }
        Insert: {
          booking_entitlement_mode?: string
          lesson_pass_id?: string | null
          attendance_status?: string
          attendance_version?: number
          attendance_updated_at?: string | null
          attendance_updated_by?: string | null
          cancellation_policy?: Json
          cancelled_at?: string | null
          created_at?: string
          end_time: string
          is_exception?: boolean
          organization_id: string
          parent_schedule_id?: number | null
          program_id: number
          rrule?: string | null
          schedule_id?: never
          start_time: string
          student_id: string
          updated_at?: string
        }
        Update: {
          booking_entitlement_mode?: string
          lesson_pass_id?: string | null
          attendance_status?: string
          attendance_version?: number
          attendance_updated_at?: string | null
          attendance_updated_by?: string | null
          cancellation_policy?: Json
          cancelled_at?: string | null
          created_at?: string
          end_time?: string
          is_exception?: boolean
          organization_id?: string
          parent_schedule_id?: number | null
          program_id?: number
          rrule?: string | null
          schedule_id?: never
          start_time?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedules_organization_id_organizations_organization_id_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["organization_id"]
          },
          {
            foreignKeyName: "schedules_program_id_programs_program_id_fk"
            columns: ["program_id"]
            isOneToOne: false
            referencedRelation: "programs"
            referencedColumns: ["program_id"]
          },
          {
            foreignKeyName: "schedules_student_id_profiles_profile_id_fk"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_id"]
          },
        ]
      }
      settings: {
        Row: {
          created_at: string
          organization_id: string
          setting_key: string
          setting_value: Json
          updated_at: string
        }
        Insert: {
          created_at?: string
          organization_id: string
          setting_key: string
          setting_value: Json
          updated_at?: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          setting_key?: string
          setting_value?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "settings_organization_id_organizations_organization_id_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["organization_id"]
          },
        ]
      }
      super_templates: {
        Row: {
          channel: Database["public"]["Enums"]["template_channel"]
          content: string
          created_at: string
          default_hours_before: number | null
          default_timing: Database["public"]["Enums"]["send_timing"]
          kakao_template_code: string
          name: string
          status: Database["public"]["Enums"]["template_status"]
          super_template_id: number
          type: string
          updated_at: string
          variables: Json
        }
        Insert: {
          channel?: Database["public"]["Enums"]["template_channel"]
          content: string
          created_at?: string
          default_hours_before?: number | null
          default_timing: Database["public"]["Enums"]["send_timing"]
          kakao_template_code: string
          name: string
          status?: Database["public"]["Enums"]["template_status"]
          super_template_id?: number
          type: string
          updated_at?: string
          variables?: Json
        }
        Update: {
          channel?: Database["public"]["Enums"]["template_channel"]
          content?: string
          created_at?: string
          default_hours_before?: number | null
          default_timing?: Database["public"]["Enums"]["send_timing"]
          kakao_template_code?: string
          name?: string
          status?: Database["public"]["Enums"]["template_status"]
          super_template_id?: number
          type?: string
          updated_at?: string
          variables?: Json
        }
        Relationships: []
      }
      test_send_logs: {
        Row: {
          log_id: number
          org_template_id: number | null
          organization_id: string | null
          profile_id: string
          recipient_phone: string
          sent_at: string
          super_template_id: number
        }
        Insert: {
          log_id?: number
          org_template_id?: number | null
          organization_id?: string | null
          profile_id: string
          recipient_phone: string
          sent_at?: string
          super_template_id: number
        }
        Update: {
          log_id?: number
          org_template_id?: number | null
          organization_id?: string | null
          profile_id?: string
          recipient_phone?: string
          sent_at?: string
          super_template_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "test_send_logs_org_template_id_fkey"
            columns: ["org_template_id"]
            isOneToOne: false
            referencedRelation: "organization_templates"
            referencedColumns: ["org_template_id"]
          },
          {
            foreignKeyName: "test_send_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["organization_id"]
          },
          {
            foreignKeyName: "test_send_logs_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["profile_id"]
          },
          {
            foreignKeyName: "test_send_logs_super_template_id_fkey"
            columns: ["super_template_id"]
            isOneToOne: false
            referencedRelation: "super_templates"
            referencedColumns: ["super_template_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_session_closures: { Args: { p_org: string; p_from: string; p_to: string }; Returns: Json }
      session_move_options: { Args: { p_org: string; p_input: Json; p_day: string }; Returns: Json }
      manage_session: { Args: { p_org: string; p_input: Json; p_confirm?: string; p_request?: string }; Returns: Json }
      get_admin_booking_blocks: { Args: { p_org: string; p_from: string; p_to: string }; Returns: Json }
      preview_booking_block: { Args: { p_org: string; p_date: string; p_program?: number; p_time?: string }; Returns: Json }
      create_booking_block: { Args: { p_org: string; p_date: string; p_program?: number; p_time?: string; p_note?: string }; Returns: Json }
      release_booking_block: { Args: { p_org: string; p_block: string }; Returns: Json }
      get_lesson_passes: { Args: { p_org: string; p_student?: string; p_program?: number; p_date?: string }; Returns: Json }
      get_lesson_pass_history: { Args: { p_org: string; p_id: string }; Returns: Json }
      get_lesson_pass_templates: { Args: { p_org: string }; Returns: Json }
      save_lesson_pass_template: { Args: { p_org: string; p_values: Json; p_id?: string; p_version?: number }; Returns: string }
      issue_lesson_passes: { Args: { p_org: string; p_request_key: string; p_values: Json }; Returns: Json }
      set_program_entitlement_mode: { Args: { p_org: string; p_program: number; p_mode: string }; Returns: undefined }
      lesson_pass_impact: { Args: { p_org: string; p_id: string; p_end?: string }; Returns: Json }
      manage_lesson_pass: { Args: { p_org: string; p_id: string; p_version: number; p_request_key: string; p_values: Json }; Returns: Json }
      refund_lesson_attendance: { Args: { p_org: string; p_schedule: number; p_reason: string; p_version: number }; Returns: undefined }
      save_attendance_with_passes: { Args: { p_org: string; p_changes: Json; p_confirm_recharge?: boolean }; Returns: number }
      cancel_lesson_schedule: { Args: { p_org: string; p_schedule: number; p_scope?: string; p_reason?: string; p_restore?: boolean; p_note?: string }; Returns: Json }
      book_student_lesson_schedule: { Args: { p_org: string; p_program: number; p_start: string; p_end: string; p_expected_policy: Json; p_accept_no_cancellation: boolean; p_pass?: string; p_request_key?: string }; Returns: number }
      create_admin_pass_booking_batch: { Args: { p_org: string; p_program: number; p_students: string[]; p_date: string; p_times: string[]; p_minutes: number; p_weekly: boolean; p_regular: boolean; p_end_date?: string; p_count?: number; p_request_key?: string; p_pass?: string }; Returns: undefined }
      update_admin_lesson_schedule_batch: { Args: { p_org: string; p_student: string; p_program: number; p_rows: Json; p_pass?: string }; Returns: undefined }
      get_public_program_by_slug: { Args: { p_slug: string }; Returns: Json }
      save_booking_settings_section: {
        Args: { p_org: string; p_section: string; p_values: Json }
        Returns: undefined
      }
      get_student_program_booking_availability: {
        Args: { p_organization_id: string; p_program_id: number; p_date: string; p_minutes: number }
        Returns: { start_time: string; available: boolean; reason: string }[]
      }
      read_program_booking_policy: {
        Args: { p_org: string; p_program: number }
        Returns: Json
      }
      program_peak_occupancy: {
        Args: { p_org: string; p_program: number; p_start: string; p_end: string; p_exclude?: number[] }
        Returns: number
      }
      save_student_types: {
        Args: { p_org: string; p_types: Json; p_expected_types: Json }
        Returns: undefined
      }

      save_attendance: { Args: { p_organization_id: string; p_changes: Json }; Returns: number }
      admin_class_sessions: {
        Args: {
          p_org: string
          p_date: string
          p_program?: number
          p_start?: string
          p_end?: string
        }
        Returns: {
          program_id: number
          title: string
          start_time: string
          end_time: string
          regular: boolean
          capacity: number
          booked: number
          remaining: number
          roster: Json
          candidates: Json
        }[]
      }
      create_admin_booking_batch: {
        Args: {
          p_org: string
          p_program: number
          p_students: string[]
          p_date: string
          p_times: string[]
          p_minutes: number
          p_weekly: boolean
          p_regular: boolean
        }
        Returns: undefined
      }
      create_admin_schedule_series: { Args: { p_org: string; p_student: string; p_program: number | null; p_rows: Json; p_rrule?: string | null }; Returns: undefined }
      update_admin_schedule_batch: { Args: { p_org: string; p_student: string; p_program: number | null; p_rows: Json }; Returns: undefined }
      get_account_auth_context: { Args: Record<string, never>; Returns: Json }
      is_account_access_allowed: { Args: Record<string, never>; Returns: boolean }
      can_deliver_student_notification: { Args: { p_notification_id: number }; Returns: boolean }
      get_student_change_impact: { Args: { p_organization_id: string; p_student_id: string; p_state: "NORMAL" | "GRADUATE" | "DELETED"; p_end: string | null }; Returns: Json }
      set_student_state: { Args: { p_organization_id: string; p_student_id: string; p_state: "NORMAL" | "GRADUATE" | "DELETED"; p_confirmation?: string | null }; Returns: undefined }
      book_student_schedule_with_policy: {
        Args: { p_organization_id: string; p_program_id: number | null; p_start_time: string; p_end_time: string; p_expected_cancellation_policy: Json; p_accept_no_cancellation: boolean }
        Returns: number
      }
      cancellation_allowed: { Args: { p_start: string; p_policy: Json; p_now: string }; Returns: boolean }
      book_student_schedule: {
        Args: { p_organization_id: string; p_program_id: number | null; p_start_time: string; p_end_time: string }
        Returns: number
      }
      save_managed_student: {
        Args: { p_organization_id: string; p_values: Json; p_student_id?: string }
        Returns: string
      }
      claim_student_invite: {
        Args: { p_token_hash: string }
        Returns: string
      }
      claim_student_invite_with_contact_email: {
        Args: { p_token_hash: string }
        Returns: string
      }
      get_current_profile_id: { Args: never; Returns: string }
      get_student_booking_availability_minutes: {
        Args: { p_organization_id: string; p_date: string; p_minutes: number }
        Returns: { start_time: string; available: boolean; reason: string | null }[]
      }
      get_student_booking_availability: {
        Args: { p_organization_id: string; p_date: string; p_hours: number }
        Returns: { start_time: string; available: boolean; reason: string | null }[]
      }
      get_student_completed_hours: {
        Args: { p_student_ids: string[]; p_organization_id?: string | null }
        Returns: { student_id: string; total_hours: number }[]
      }
      get_student_attended_hours: {
        Args: { p_student_ids: string[]; p_organization_id?: string | null }
        Returns: { student_id: string; total_hours: number }[]
      }
      get_student_total_hours: {
        Args: { p_student_ids: string[]; p_organization_id?: string | null }
        Returns: { student_id: string; total_hours: number }[]
      }
      get_user_organization_id: { Args: never; Returns: string }
      is_org_admin: { Args: { org_id: string }; Returns: boolean }
      is_org_member: { Args: { org_id: string }; Returns: boolean }
      is_super_admin: { Args: never; Returns: boolean }
    }
    Enums: {
      alimtalk_status: "PENDING" | "SENDING" | "SENT" | "FAILED"
      consult_result: "SUCCESS" | "FAILED"
      consult_status: "WAITING" | "COMPLETED"
      email_status: "PENDING" | "SENT" | "FAILED" | "SKIPPED"
      notification_type: "ALIMTALK" | "CONSULT_REQUEST"
      program_level: "BEGINNER" | "INTERMEDIATE" | "ADVANCED"
      program_status: "DRAFT" | "ACTIVE" | "ARCHIVED"
      send_mode: "TEST" | "LIVE"
      send_timing: "IMMEDIATE" | "SCHEDULED"
      template_channel: "ALIMTALK"
      template_status: "ACTIVE" | "INACTIVE"
      user_role: "STUDENT" | "ADMIN"
      user_state: "NORMAL" | "GRADUATE" | "DELETED"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      alimtalk_status: ["PENDING", "SENDING", "SENT", "FAILED"],
      consult_result: ["SUCCESS", "FAILED"],
      consult_status: ["WAITING", "COMPLETED"],
      email_status: ["PENDING", "SENT", "FAILED", "SKIPPED"],
      notification_type: ["ALIMTALK", "CONSULT_REQUEST"],
      program_level: ["BEGINNER", "INTERMEDIATE", "ADVANCED"],
      program_status: ["DRAFT", "ACTIVE", "ARCHIVED"],
      send_mode: ["TEST", "LIVE"],
      send_timing: ["IMMEDIATE", "SCHEDULED"],
      template_channel: ["ALIMTALK"],
      template_status: ["ACTIVE", "INACTIVE"],
      user_role: ["STUDENT", "ADMIN"],
      user_state: ["NORMAL", "GRADUATE", "DELETED"],
    },
  },
} as const
