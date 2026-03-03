export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type PrayerType = "fardhu" | "tarawih" | "sunat" | "tahajjud" | "other";

export interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          display_name: string;
          avatar_url: string | null;
          theme: string | null;
          locale: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          display_name: string;
          avatar_url?: string | null;
          theme?: string | null;
          locale?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          display_name?: string;
          avatar_url?: string | null;
          theme?: string | null;
          locale?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      mosques: {
        Row: {
          id: string;
          name: string;
          lat: number;
          lng: number;
          osm_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          lat: number;
          lng: number;
          osm_id?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          lat?: number;
          lng?: number;
          osm_id?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      mosque_requests: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          lat: number;
          lng: number;
          address: string | null;
          state: string | null;
          status: "pending" | "approved" | "rejected";
          admin_notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          lat: number;
          lng: number;
          address?: string | null;
          state?: string | null;
          status?: "pending" | "approved" | "rejected";
          admin_notes?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          lat?: number;
          lng?: number;
          address?: string | null;
          state?: string | null;
          status?: "pending" | "approved" | "rejected";
          admin_notes?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mosque_requests_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      prayer_logs: {
        Row: {
          id: string;
          user_id: string;
          mosque_id: string | null;
          prayer_type: PrayerType;
          custom_prayer_type: string | null;
          custom_mosque_name: string | null;
          rakaat: number;
          duration_mins: number | null;
          logged_at: string;
          created_at: string;
          photo_url: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          mosque_id?: string | null;
          prayer_type: PrayerType;
          custom_prayer_type?: string | null;
          custom_mosque_name?: string | null;
          rakaat: number;
          duration_mins?: number | null;
          logged_at: string;
          created_at?: string;
          photo_url?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          mosque_id?: string | null;
          prayer_type?: PrayerType;
          custom_prayer_type?: string | null;
          custom_mosque_name?: string | null;
          rakaat?: number;
          duration_mins?: number | null;
          logged_at?: string;
          created_at?: string;
          photo_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "prayer_logs_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "prayer_logs_mosque_id_fkey";
            columns: ["mosque_id"];
            isOneToOne: false;
            referencedRelation: "mosques";
            referencedColumns: ["id"];
          },
        ];
      };
      mosque_streaks: {
        Row: {
          id: string;
          user_id: string;
          mosque_id: string;
          current_streak: number;
          longest_streak: number;
          last_visit: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          mosque_id: string;
          current_streak?: number;
          longest_streak?: number;
          last_visit: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          mosque_id?: string;
          current_streak?: number;
          longest_streak?: number;
          last_visit?: string;
        };
        Relationships: [
          {
            foreignKeyName: "mosque_streaks_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mosque_streaks_mosque_id_fkey";
            columns: ["mosque_id"];
            isOneToOne: false;
            referencedRelation: "mosques";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      mosque_leaderboard: {
        Row: {
          mosque_id: string;
          user_id: string;
          display_name: string;
          avatar_url: string | null;
          total_rakaat: number;
          rank: number;
        };
        Relationships: [];
      };
    };
    Functions: Record<string, never>;
    Enums: {
      prayer_type: PrayerType;
    };
  };
}
