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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string
          admin_email: string | null
          admin_id: string | null
          after: Json | null
          before: Json | null
          created_at: string
          id: string
          ip: string | null
          metadata: Json | null
          target_id: string | null
          target_type: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_email?: string | null
          admin_id?: string | null
          after?: Json | null
          before?: Json | null
          created_at?: string
          id?: string
          ip?: string | null
          metadata?: Json | null
          target_id?: string | null
          target_type?: string | null
          user_agent?: string | null
        }
        Update: {
          action?: string
          admin_email?: string | null
          admin_id?: string | null
          after?: Json | null
          before?: Json | null
          created_at?: string
          id?: string
          ip?: string | null
          metadata?: Json | null
          target_id?: string | null
          target_type?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_audit_log_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "admin_users"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_sessions: {
        Row: {
          admin_id: string
          created_at: string
          expires_at: string
          id: string
          ip: string | null
          last_seen_at: string
          revoked_at: string | null
          token_hash: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          admin_id: string
          created_at?: string
          expires_at: string
          id?: string
          ip?: string | null
          last_seen_at?: string
          revoked_at?: string | null
          token_hash: string
          user_agent?: string | null
        }
        Update: {
          admin_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          ip?: string | null
          last_seen_at?: string
          revoked_at?: string | null
          token_hash?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_sessions_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "admin_users"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_settings: {
        Row: {
          allowed_file_types: NonNullable<Json>
          cleanup_schedule_minutes: number
          default_dashboard_duration_seconds: number
          id: number
          maintenance_mode: boolean
          max_dashboard_duration_seconds: number
          max_file_size_bytes: number
          platform_name: string
          security_config: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed_file_types?: NonNullable<Json>
          cleanup_schedule_minutes?: number
          default_dashboard_duration_seconds?: number
          id?: number
          maintenance_mode?: boolean
          max_dashboard_duration_seconds?: number
          max_file_size_bytes?: number
          platform_name?: string
          security_config?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          allowed_file_types?: NonNullable<Json>
          cleanup_schedule_minutes?: number
          default_dashboard_duration_seconds?: number
          id?: number
          maintenance_mode?: boolean
          max_dashboard_duration_seconds?: number
          max_file_size_bytes?: number
          platform_name?: string
          security_config?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      admin_users: {
        Row: {
          created_at: string
          email: string
          failed_attempts: number
          id: string
          last_login_at: string | null
          last_login_ip: string | null
          locked_until: string | null
          pin_algo: string
          pin_hash: string
          pin_salt: string
          role: Database["public"]["Enums"]["admin_role"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          failed_attempts?: number
          id?: string
          last_login_at?: string | null
          last_login_ip?: string | null
          locked_until?: string | null
          pin_algo?: string
          pin_hash: string
          pin_salt: string
          role?: Database["public"]["Enums"]["admin_role"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          failed_attempts?: number
          id?: string
          last_login_at?: string | null
          last_login_ip?: string | null
          locked_until?: string | null
          pin_algo?: string
          pin_hash?: string
          pin_salt?: string
          role?: Database["public"]["Enums"]["admin_role"]
          updated_at?: string
        }
        Relationships: []
      }
      cleanup_jobs: {
        Row: {
          attempts: number
          completed_at: string | null
          created_at: string
          id: string
          kind: string
          last_error: string | null
          scheduled_for: string
          started_at: string | null
          status: string
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          completed_at?: string | null
          created_at?: string
          id?: string
          kind: string
          last_error?: string | null
          scheduled_for?: string
          started_at?: string | null
          status?: string
          target_id: string
          target_type: string
        }
        Update: {
          attempts?: number
          completed_at?: string | null
          created_at?: string
          id?: string
          kind?: string
          last_error?: string | null
          scheduled_for?: string
          started_at?: string | null
          status?: string
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      conversations: {
        Row: {
          anon_number: number
          closed_at: string | null
          created_at: string
          dashboard_id: string
          id: string
          last_activity: string
          status: string
          unread_host: number
        }
        ComputedFields: never
        Insert: {
          anon_number: number
          closed_at?: string | null
          created_at?: string
          dashboard_id: string
          id?: string
          last_activity?: string
          status?: string
          unread_host?: number
        }
        Update: {
          anon_number?: number
          closed_at?: string | null
          created_at?: string
          dashboard_id?: string
          id?: string
          last_activity?: string
          status?: string
          unread_host?: number
        }
        Relationships: [
          {
            foreignKeyName: "conversations_dashboard_id_fkey"
            columns: ["dashboard_id"]
            isOneToOne: false
            referencedRelation: "dashboards"
            referencedColumns: ["dashboard_id"]
          },
        ]
      }
      dashboards: {
        Row: {
          chat_count: number
          company_name: string | null
          created_at: string
          dashboard_id: string
          duration_seconds: number
          expires_at: string
          failed_unlock_attempts: number
          last_activity: string
          pin_algo: string
          pin_hash: string
          pin_salt: string
          public_chat_code: string
          settings: NonNullable<Json>
          status: string
          unlock_locked_until: string | null
        }
        ComputedFields: never
        Insert: {
          chat_count?: number
          company_name?: string | null
          created_at?: string
          dashboard_id: string
          duration_seconds: number
          expires_at: string
          failed_unlock_attempts?: number
          last_activity?: string
          pin_algo?: string
          pin_hash: string
          pin_salt: string
          public_chat_code: string
          settings?: NonNullable<Json>
          status?: string
          unlock_locked_until?: string | null
        }
        Update: {
          chat_count?: number
          company_name?: string | null
          created_at?: string
          dashboard_id?: string
          duration_seconds?: number
          expires_at?: string
          failed_unlock_attempts?: number
          last_activity?: string
          pin_algo?: string
          pin_hash?: string
          pin_salt?: string
          public_chat_code?: string
          settings?: NonNullable<Json>
          status?: string
          unlock_locked_until?: string | null
        }
        Relationships: []
      }
      database_heartbeat: {
        Row: {
          id: number
          last_ping: string
          status: string
        }
        ComputedFields: never
        Insert: {
          id: number
          last_ping?: string
          status?: string
        }
        Update: {
          id?: number
          last_ping?: string
          status?: string
        }
        Relationships: []
      }
      ip_blocks: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          ip: string
          kind: string
          notes: string | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          ip: string
          kind: string
          notes?: string | null
          reason?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          ip?: string
          kind?: string
          notes?: string | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ip_blocks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "admin_users"
            referencedColumns: ["id"]
          },
        ]
      }
      ip_records: {
        Row: {
          chats_created: number
          country: string | null
          dashboards_created: number
          files_uploaded: number
          first_seen: string
          ip: string
          last_seen: string
          request_count: number
        }
        ComputedFields: never
        Insert: {
          chats_created?: number
          country?: string | null
          dashboards_created?: number
          files_uploaded?: number
          first_seen?: string
          ip: string
          last_seen?: string
          request_count?: number
        }
        Update: {
          chats_created?: number
          country?: string | null
          dashboards_created?: number
          files_uploaded?: number
          first_seen?: string
          ip?: string
          last_seen?: string
          request_count?: number
        }
        Relationships: []
      }
      messages: {
        Row: {
          attachment_name: string | null
          attachment_path: string | null
          attachment_size: number | null
          attachment_type: string | null
          body: string
          conversation_id: string
          created_at: string
          dashboard_id: string
          id: string
          sender: string
        }
        ComputedFields: never
        Insert: {
          attachment_name?: string | null
          attachment_path?: string | null
          attachment_size?: number | null
          attachment_type?: string | null
          body: string
          conversation_id: string
          created_at?: string
          dashboard_id: string
          id?: string
          sender: string
        }
        Update: {
          attachment_name?: string | null
          attachment_path?: string | null
          attachment_size?: number | null
          attachment_type?: string | null
          body?: string
          conversation_id?: string
          created_at?: string
          dashboard_id?: string
          id?: string
          sender?: string
        }
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "messages_dashboard_id_fkey"
            columns: ["dashboard_id"]
            isOneToOne: false
            referencedRelation: "dashboards"
            referencedColumns: ["dashboard_id"]
          },
        ]
      }
      platform_metrics_daily: {
        Row: {
          bandwidth_bytes: number
          chats_created: number
          cleanup_failed: number
          cleanup_success: number
          dashboards_created: number
          day: string
          files_uploaded: number
          messages_sent: number
          rate_limited_requests: number
          storage_bytes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bandwidth_bytes?: number
          chats_created?: number
          cleanup_failed?: number
          cleanup_success?: number
          dashboards_created?: number
          day: string
          files_uploaded?: number
          messages_sent?: number
          rate_limited_requests?: number
          storage_bytes?: number
          updated_at?: string
        }
        Update: {
          bandwidth_bytes?: number
          chats_created?: number
          cleanup_failed?: number
          cleanup_success?: number
          dashboards_created?: number
          day?: string
          files_uploaded?: number
          messages_sent?: number
          rate_limited_requests?: number
          storage_bytes?: number
          updated_at?: string
        }
        Relationships: []
      }
      rate_limit_config: {
        Row: {
          burst_limit: number
          cooldown_seconds: number
          id: number
          max_chats_per_ip_per_hour: number
          max_dashboards_per_ip: number
          max_messages_per_minute: number
          max_upload_size_bytes: number
          max_uploads_per_hour: number
          requests_per_hour: number
          requests_per_minute: number
          temp_ban_seconds: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          burst_limit?: number
          cooldown_seconds?: number
          id?: number
          max_chats_per_ip_per_hour?: number
          max_dashboards_per_ip?: number
          max_messages_per_minute?: number
          max_upload_size_bytes?: number
          max_uploads_per_hour?: number
          requests_per_hour?: number
          requests_per_minute?: number
          temp_ban_seconds?: number
          updated_at?: string
        }
        Update: {
          burst_limit?: number
          cooldown_seconds?: number
          id?: number
          max_chats_per_ip_per_hour?: number
          max_dashboards_per_ip?: number
          max_messages_per_minute?: number
          max_upload_size_bytes?: number
          max_uploads_per_hour?: number
          requests_per_hour?: number
          requests_per_minute?: number
          temp_ban_seconds?: number
          updated_at?: string
        }
        Relationships: []
      }
      security_events: {
        Row: {
          conversation_id: string | null
          created_at: string
          dashboard_id: string | null
          details: Json | null
          id: string
          ip: string | null
          kind: string
          message: string
          reviewed_at: string | null
          reviewed_by: string | null
          severity: string
          status: string
        }
        ComputedFields: never
        Insert: {
          conversation_id?: string | null
          created_at?: string
          dashboard_id?: string | null
          details?: Json | null
          id?: string
          ip?: string | null
          kind: string
          message: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          severity?: string
          status?: string
        }
        Update: {
          conversation_id?: string | null
          created_at?: string
          dashboard_id?: string | null
          details?: Json | null
          id?: string
          ip?: string | null
          kind?: string
          message?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          severity?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "security_events_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "admin_users"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_admin_role: {
        Args: {
          _admin_id: string
          _role: Database["public"]["Enums"]["admin_role"]
        }
        Returns: boolean
      }
      health_cron_last_run: { Args: { job_name: string }; Returns: string }
    }
    Enums: {
      admin_role: "super_admin" | "moderator" | "readonly" | "support"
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
      admin_role: ["super_admin", "moderator", "readonly", "support"],
    },
  },
} as const
