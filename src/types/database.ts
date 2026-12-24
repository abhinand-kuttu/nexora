export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type BusinessCategoryStatus = "active" | "coming_soon" | "archived";
export type BusinessStatus = "active" | "suspended" | "archived";
export type BusinessMemberRole = "owner" | "admin" | "staff";
export type BusinessMemberStatus = "active" | "invited" | "disabled";
export type WhatsAppIntegrationStatus =
  | "coming_soon"
  | "pending_verification"
  | "connected"
  | "disabled";

export type BookingStatus =
  | "pending"
  | "confirmed"
  | "in_progress"
  | "completed"
  | "cancelled";

export type PaymentMethod = "cash" | "upi" | "card" | "other";
export type PaymentStatus = "paid" | "partially_paid" | "unpaid";

export type WhatsAppDeliveryStatus = "never" | "pending" | "sent" | "failed";
export type WhatsAppReportLogStatus = "pending" | "sent" | "failed";
export type WhatsAppReportTriggerType = "scheduled" | "test" | "retry";
export type WhatsAppReportFrequency = "weekly" | "daily";
export type WhatsAppConnectionStatus =
  | "disconnected"
  | "pending_selection"
  | "connected"
  | "error";
export type WhatsAppConnectionMethod = "embedded_signup" | "oauth";

export type MarketingApprovalStatus = "draft" | "approved" | "paused";
export type MarketingTargetMode = "selected" | "all_opted_in";
export type MarketingDeliveryStatus =
  | "pending"
  | "sent"
  | "delivered"
  | "failed"
  | "skipped";

export interface Database {
  public: {
    Tables: {
      business_categories: {
        Row: {
          id: string;
          slug: string;
          name: string;
          description: string;
          icon_key: string;
          status: BusinessCategoryStatus;
          sort_order: number;
          metadata: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          description?: string;
          icon_key?: string;
          status?: BusinessCategoryStatus;
          sort_order?: number;
          metadata?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          name?: string;
          description?: string;
          icon_key?: string;
          status?: BusinessCategoryStatus;
          sort_order?: number;
          metadata?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string;
          email: string;
          phone: string;
          avatar_url: string | null;
          default_business_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string;
          email: string;
          phone?: string;
          avatar_url?: string | null;
          default_business_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          email?: string;
          phone?: string;
          avatar_url?: string | null;
          default_business_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fk_profiles_default_business";
            columns: ["default_business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      businesses: {
        Row: {
          id: string;
          slug: string;
          name: string;
          owner_id: string;
          owner_name: string;
          email: string;
          phone: string;
          category_id: string;
          address: string;
          timezone: string;
          currency: string;
          status: BusinessStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          owner_id: string;
          owner_name: string;
          email: string;
          phone: string;
          category_id: string;
          address: string;
          timezone?: string;
          currency?: string;
          status?: BusinessStatus;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          slug?: string;
          name?: string;
          owner_id?: string;
          owner_name?: string;
          email?: string;
          phone?: string;
          category_id?: string;
          address?: string;
          timezone?: string;
          currency?: string;
          status?: BusinessStatus;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "businesses_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "business_categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "businesses_owner_id_fkey";
            columns: ["owner_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      business_members: {
        Row: {
          id: string;
          business_id: string;
          user_id: string;
          role: BusinessMemberRole;
          status: BusinessMemberStatus;
          invited_by: string | null;
          joined_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          user_id: string;
          role?: BusinessMemberRole;
          status?: BusinessMemberStatus;
          invited_by?: string | null;
          joined_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          user_id?: string;
          role?: BusinessMemberRole;
          status?: BusinessMemberStatus;
          invited_by?: string | null;
          joined_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "business_members_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "business_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_preferences: {
        Row: {
          id: string;
          business_id: string;
          email_booking_alerts: boolean;
          email_payment_alerts: boolean;
          email_daily_summary: boolean;
          whatsapp_daily_report_enabled: boolean;
          whatsapp_recipient_number: string;
          whatsapp_report_time: string;
          whatsapp_report_timezone: string;
          whatsapp_include_revenue: boolean;
          whatsapp_include_bookings: boolean;
          whatsapp_include_pending_payments: boolean;
          whatsapp_integration_status: WhatsAppIntegrationStatus;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          email_booking_alerts?: boolean;
          email_payment_alerts?: boolean;
          email_daily_summary?: boolean;
          whatsapp_daily_report_enabled?: boolean;
          whatsapp_recipient_number?: string;
          whatsapp_report_time?: string;
          whatsapp_report_timezone?: string;
          whatsapp_include_revenue?: boolean;
          whatsapp_include_bookings?: boolean;
          whatsapp_include_pending_payments?: boolean;
          whatsapp_integration_status?: WhatsAppIntegrationStatus;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          email_booking_alerts?: boolean;
          email_payment_alerts?: boolean;
          email_daily_summary?: boolean;
          whatsapp_daily_report_enabled?: boolean;
          whatsapp_recipient_number?: string;
          whatsapp_report_time?: string;
          whatsapp_report_timezone?: string;
          whatsapp_include_revenue?: boolean;
          whatsapp_include_bookings?: boolean;
          whatsapp_include_pending_payments?: boolean;
          whatsapp_integration_status?: WhatsAppIntegrationStatus;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notification_preferences_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: true;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      customers: {
        Row: {
          id: string;
          business_id: string;
          full_name: string;
          phone: string;
          email: string | null;
          vehicle_number: string;
          vehicle_model: string;
          notes: string;
          category_fields: Json;
          is_active: boolean;
          marketing_opt_in?: boolean;
          marketing_opt_in_at?: string | null;
          marketing_unsubscribed_at?: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          full_name: string;
          phone: string;
          email?: string | null;
          vehicle_number?: string;
          vehicle_model?: string;
          notes?: string;
          category_fields?: Json;
          is_active?: boolean;
          marketing_opt_in?: boolean;
          marketing_opt_in_at?: string | null;
          marketing_unsubscribed_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          full_name?: string;
          phone?: string;
          email?: string | null;
          vehicle_number?: string;
          vehicle_model?: string;
          notes?: string;
          category_fields?: Json;
          is_active?: boolean;
          marketing_opt_in?: boolean;
          marketing_opt_in_at?: string | null;
          marketing_unsubscribed_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customers_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      services: {
        Row: {
          id: string;
          business_id: string;
          name: string;
          description: string;
          price: number;
          duration_minutes: number;
          is_active: boolean;
          category_fields: Json;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          name: string;
          description?: string;
          price: number;
          duration_minutes?: number;
          is_active?: boolean;
          category_fields?: Json;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          name?: string;
          description?: string;
          price?: number;
          duration_minutes?: number;
          is_active?: boolean;
          category_fields?: Json;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "services_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      bookings: {
        Row: {
          id: string;
          business_id: string;
          customer_id: string;
          service_id: string;
          service_name: string;
          service_price: number;
          price_adjustment: number;
          adjustment_reason: string;
          total_amount: number;
          amount_paid: number;
          payment_status: PaymentStatus;
          booking_date: string;
          booking_time: string;
          status: BookingStatus;
          notes: string;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          customer_id: string;
          service_id: string;
          service_name: string;
          service_price: number;
          price_adjustment?: number;
          adjustment_reason?: string;
          total_amount?: number;
          amount_paid?: number;
          payment_status?: PaymentStatus;
          booking_date: string;
          booking_time: string;
          status?: BookingStatus;
          notes?: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          customer_id?: string;
          service_id?: string;
          service_name?: string;
          service_price?: number;
          price_adjustment?: number;
          adjustment_reason?: string;
          total_amount?: number;
          amount_paid?: number;
          payment_status?: PaymentStatus;
          booking_date?: string;
          booking_time?: string;
          status?: BookingStatus;
          notes?: string;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bookings_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fk_bookings_customer_tenant";
            columns: ["business_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "fk_bookings_service_tenant";
            columns: ["business_id", "service_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      payments: {
        Row: {
          id: string;
          business_id: string;
          booking_id: string;
          customer_id: string | null;
          amount: number;
          payment_method: PaymentMethod;
          payment_date: string;
          reference_number: string;
          notes: string;
          idempotency_key: string | null;
          recorded_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          booking_id: string;
          customer_id?: string | null;
          amount: number;
          payment_method: PaymentMethod;
          payment_date?: string;
          reference_number?: string;
          notes?: string;
          idempotency_key?: string | null;
          recorded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          booking_id?: string;
          customer_id?: string | null;
          amount?: number;
          payment_method?: PaymentMethod;
          payment_date?: string;
          reference_number?: string;
          notes?: string;
          idempotency_key?: string | null;
          recorded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fk_payments_booking_tenant";
            columns: ["business_id", "booking_id"];
            isOneToOne: false;
            referencedRelation: "bookings";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "fk_payments_customer_tenant";
            columns: ["business_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
      whatsapp_report_settings: {
        Row: {
          id: string;
          business_id: string;
          enabled: boolean;
          recipient_number: string;
          report_frequency?: WhatsAppReportFrequency;
          delivery_day_of_week?: number;
          delivery_time: string;
          timezone: string;
          consent_granted: boolean;
          consent_granted_at: string | null;
          consent_granted_by: string | null;
          last_delivery_status: WhatsAppDeliveryStatus;
          last_delivery_at: string | null;
          last_error: string | null;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          enabled?: boolean;
          recipient_number?: string;
          report_frequency?: WhatsAppReportFrequency;
          delivery_day_of_week?: number;
          delivery_time?: string;
          timezone?: string;
          consent_granted?: boolean;
          consent_granted_at?: string | null;
          consent_granted_by?: string | null;
          last_delivery_status?: WhatsAppDeliveryStatus;
          last_delivery_at?: string | null;
          last_error?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          enabled?: boolean;
          recipient_number?: string;
          report_frequency?: WhatsAppReportFrequency;
          delivery_day_of_week?: number;
          delivery_time?: string;
          timezone?: string;
          consent_granted?: boolean;
          consent_granted_at?: string | null;
          consent_granted_by?: string | null;
          last_delivery_status?: WhatsAppDeliveryStatus;
          last_delivery_at?: string | null;
          last_error?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "whatsapp_report_settings_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: true;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      whatsapp_connections: {
        Row: {
          id: string;
          business_id: string;
          status: WhatsAppConnectionStatus;
          connection_method: WhatsAppConnectionMethod | null;
          meta_user_id: string | null;
          meta_business_id?: string | null;
          meta_business_name?: string | null;
          waba_id: string | null;
          waba_name: string | null;
          phone_number_id: string | null;
          display_phone_number: string | null;
          verified_name: string | null;
          quality_rating: string | null;
          template_name: string;
          template_language: string;
          available_accounts: Json;
          encrypted_access_token: string | null;
          token_iv: string | null;
          token_auth_tag: string | null;
          token_expires_at: string | null;
          connected_by: string | null;
          connected_at: string | null;
          disconnected_at: string | null;
          last_error: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          status?: WhatsAppConnectionStatus;
          connection_method?: WhatsAppConnectionMethod | null;
          meta_user_id?: string | null;
          meta_business_id?: string | null;
          meta_business_name?: string | null;
          waba_id?: string | null;
          waba_name?: string | null;
          phone_number_id?: string | null;
          display_phone_number?: string | null;
          verified_name?: string | null;
          quality_rating?: string | null;
          template_name?: string;
          template_language?: string;
          available_accounts?: Json;
          encrypted_access_token?: string | null;
          token_iv?: string | null;
          token_auth_tag?: string | null;
          token_expires_at?: string | null;
          connected_by?: string | null;
          connected_at?: string | null;
          disconnected_at?: string | null;
          last_error?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          status?: WhatsAppConnectionStatus;
          connection_method?: WhatsAppConnectionMethod | null;
          meta_user_id?: string | null;
          meta_business_id?: string | null;
          meta_business_name?: string | null;
          waba_id?: string | null;
          waba_name?: string | null;
          phone_number_id?: string | null;
          display_phone_number?: string | null;
          verified_name?: string | null;
          quality_rating?: string | null;
          template_name?: string;
          template_language?: string;
          available_accounts?: Json;
          encrypted_access_token?: string | null;
          token_iv?: string | null;
          token_auth_tag?: string | null;
          token_expires_at?: string | null;
          connected_by?: string | null;
          connected_at?: string | null;
          disconnected_at?: string | null;
          last_error?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "whatsapp_connections_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: true;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "whatsapp_connections_connected_by_fkey";
            columns: ["connected_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      whatsapp_report_logs: {
        Row: {
          id: string;
          business_id: string;
          report_period_start?: string | null;
          report_date: string;
          scheduled_for: string | null;
          recipient_number: string;
          timezone: string;
          delivery_time: string;
          trigger_type: WhatsAppReportTriggerType;
          status: WhatsAppReportLogStatus;
          idempotency_key: string;
          attempt_count: number;
          max_attempts: number;
          next_retry_at: string | null;
          provider_message_id: string | null;
          waba_id?: string | null;
          phone_number_id?: string | null;
          error_code: string | null;
          error_message: string | null;
          report_payload: Json;
          sent_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          report_period_start?: string | null;
          report_date: string;
          scheduled_for?: string | null;
          recipient_number: string;
          timezone: string;
          delivery_time: string;
          trigger_type: WhatsAppReportTriggerType;
          status: WhatsAppReportLogStatus;
          idempotency_key: string;
          attempt_count?: number;
          max_attempts?: number;
          next_retry_at?: string | null;
          provider_message_id?: string | null;
          waba_id?: string | null;
          phone_number_id?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          report_payload?: Json;
          sent_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          report_period_start?: string | null;
          report_date?: string;
          scheduled_for?: string | null;
          recipient_number?: string;
          timezone?: string;
          delivery_time?: string;
          trigger_type?: WhatsAppReportTriggerType;
          status?: WhatsAppReportLogStatus;
          idempotency_key?: string;
          attempt_count?: number;
          max_attempts?: number;
          next_retry_at?: string | null;
          provider_message_id?: string | null;
          waba_id?: string | null;
          phone_number_id?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          report_payload?: Json;
          sent_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "whatsapp_report_logs_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      marketing_campaigns: {
        Row: {
          id: string;
          business_id: string;
          title: string;
          template_name: string;
          template_language: string;
          promo_message: string;
          offer_label: string;
          promo_code: string;
          frequency_days: number;
          target_mode: MarketingTargetMode;
          selected_customer_ids: string[];
          approval_status: MarketingApprovalStatus;
          approved_by: string | null;
          approved_at: string | null;
          automation_enabled: boolean;
          scheduled_for: string | null;
          next_run_at: string | null;
          last_run_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          title: string;
          template_name?: string;
          template_language?: string;
          promo_message: string;
          offer_label?: string;
          promo_code?: string;
          frequency_days?: number;
          target_mode?: MarketingTargetMode;
          selected_customer_ids?: string[];
          approval_status?: MarketingApprovalStatus;
          approved_by?: string | null;
          approved_at?: string | null;
          automation_enabled?: boolean;
          scheduled_for?: string | null;
          next_run_at?: string | null;
          last_run_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          title?: string;
          template_name?: string;
          template_language?: string;
          promo_message?: string;
          offer_label?: string;
          promo_code?: string;
          frequency_days?: number;
          target_mode?: MarketingTargetMode;
          selected_customer_ids?: string[];
          approval_status?: MarketingApprovalStatus;
          approved_by?: string | null;
          approved_at?: string | null;
          automation_enabled?: boolean;
          scheduled_for?: string | null;
          next_run_at?: string | null;
          last_run_at?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "marketing_campaigns_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "marketing_campaigns_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "marketing_campaigns_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      marketing_message_logs: {
        Row: {
          id: string;
          business_id: string;
          campaign_id: string;
          customer_id: string;
          recipient_phone: string;
          cycle_key: string;
          idempotency_key: string;
          waba_id: string | null;
          phone_number_id: string | null;
          status: MarketingDeliveryStatus;
          provider_message_id: string | null;
          error_code: string | null;
          error_message: string | null;
          rendered_preview: string;
          sent_at: string | null;
          delivered_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          business_id: string;
          campaign_id: string;
          customer_id: string;
          recipient_phone: string;
          cycle_key: string;
          idempotency_key: string;
          waba_id?: string | null;
          phone_number_id?: string | null;
          status?: MarketingDeliveryStatus;
          provider_message_id?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          rendered_preview?: string;
          sent_at?: string | null;
          delivered_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          campaign_id?: string;
          customer_id?: string;
          recipient_phone?: string;
          cycle_key?: string;
          idempotency_key?: string;
          waba_id?: string | null;
          phone_number_id?: string | null;
          status?: MarketingDeliveryStatus;
          provider_message_id?: string | null;
          error_code?: string | null;
          error_message?: string | null;
          rendered_preview?: string;
          sent_at?: string | null;
          delivered_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "marketing_message_logs_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fk_marketing_logs_campaign_tenant";
            columns: ["business_id", "campaign_id"];
            isOneToOne: false;
            referencedRelation: "marketing_campaigns";
            referencedColumns: ["business_id", "id"];
          },
          {
            foreignKeyName: "fk_marketing_logs_customer_tenant";
            columns: ["business_id", "customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["business_id", "id"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_business_with_owner: {
        Args: {
          p_name: string;
          p_owner_name: string;
          p_email: string;
          p_phone: string;
          p_category_id: string;
          p_address: string;
          p_timezone?: string;
          p_currency?: string;
        };
        Returns: Database["public"]["Tables"]["businesses"]["Row"];
      };
      is_business_member: {
        Args: {
          target_business_id: string;
        };
        Returns: boolean;
      };
      has_business_role: {
        Args: {
          target_business_id: string;
          allowed_roles: string[];
        };
        Returns: boolean;
      };
    };
  };
}

export type BusinessCategoryRow = Database["public"]["Tables"]["business_categories"]["Row"];
export type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
export type BusinessRow = Database["public"]["Tables"]["businesses"]["Row"];
export type BusinessMemberRow = Database["public"]["Tables"]["business_members"]["Row"];
export type NotificationPreferencesRow =
  Database["public"]["Tables"]["notification_preferences"]["Row"];
export type CustomerRow = Database["public"]["Tables"]["customers"]["Row"];
export type ServiceRow = Database["public"]["Tables"]["services"]["Row"];
export type BookingRow = Database["public"]["Tables"]["bookings"]["Row"];
export type PaymentRow = Database["public"]["Tables"]["payments"]["Row"];
export type WhatsAppReportSettingsRow =
  Database["public"]["Tables"]["whatsapp_report_settings"]["Row"];
export type WhatsAppReportLogRow =
  Database["public"]["Tables"]["whatsapp_report_logs"]["Row"];
export type WhatsAppConnectionRow =
  Database["public"]["Tables"]["whatsapp_connections"]["Row"];
export type MarketingCampaignRow =
  Database["public"]["Tables"]["marketing_campaigns"]["Row"];
export type MarketingMessageLogRow =
  Database["public"]["Tables"]["marketing_message_logs"]["Row"];
