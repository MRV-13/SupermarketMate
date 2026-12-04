// Erzeugt mit dem Supabase-Connector (generate_typescript_types) aus dem Schema in supabase/migrations.
// Nach Schemaänderungen neu erzeugen.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      categories: {
        Row: {
          default_rank: number
          id: string
          name: string
        }
        Insert: {
          default_rank: number
          id: string
          name: string
        }
        Update: {
          default_rank?: number
          id?: string
          name?: string
        }
        Relationships: []
      }
      category_positions: {
        Row: {
          category_id: string
          household_id: string
          position: number
          store_id: string
          updated_at: string
          weight: number
        }
        Insert: {
          category_id: string
          household_id: string
          position: number
          store_id: string
          updated_at?: string
          weight?: number
        }
        Update: {
          category_id?: string
          household_id?: string
          position?: number
          store_id?: string
          updated_at?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "category_positions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "category_positions_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "category_positions_store_id_household_id_fkey"
            columns: ["store_id", "household_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id", "household_id"]
          },
        ]
      }
      household_invites: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          expires_at: string
          household_id: string
        }
        Insert: {
          code?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          household_id: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string
          household_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_invites_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      household_members: {
        Row: {
          display_name: string | null
          household_id: string
          joined_at: string
          user_id: string
        }
        Insert: {
          display_name?: string | null
          household_id: string
          joined_at?: string
          user_id: string
        }
        Update: {
          display_name?: string | null
          household_id?: string
          joined_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "household_members_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      households: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      item_positions: {
        Row: {
          household_id: string
          item_id: string
          position: number
          store_id: string
          updated_at: string
          weight: number
        }
        Insert: {
          household_id: string
          item_id: string
          position: number
          store_id: string
          updated_at?: string
          weight?: number
        }
        Update: {
          household_id?: string
          item_id?: string
          position?: number
          store_id?: string
          updated_at?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "item_positions_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_positions_item_id_household_id_fkey"
            columns: ["item_id", "household_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id", "household_id"]
          },
          {
            foreignKeyName: "item_positions_store_id_household_id_fkey"
            columns: ["store_id", "household_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id", "household_id"]
          },
        ]
      }
      items: {
        Row: {
          category_id: string
          created_at: string
          household_id: string
          id: string
          name: string
          name_normalized: string | null
        }
        Insert: {
          category_id?: string
          created_at?: string
          household_id: string
          id?: string
          name: string
          name_normalized?: never
        }
        Update: {
          category_id?: string
          created_at?: string
          household_id?: string
          id?: string
          name?: string
          name_normalized?: never
        }
        Relationships: [
          {
            foreignKeyName: "items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "items_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      list_entries: {
        Row: {
          added_by: string | null
          checked_at: string | null
          checked_by: string | null
          created_at: string
          household_id: string
          id: string
          item_id: string
          note: string | null
          quantity: string | null
          status: Database["public"]["Enums"]["entry_status"]
        }
        Insert: {
          added_by?: string | null
          checked_at?: string | null
          checked_by?: string | null
          created_at?: string
          household_id: string
          id?: string
          item_id: string
          note?: string | null
          quantity?: string | null
          status?: Database["public"]["Enums"]["entry_status"]
        }
        Update: {
          added_by?: string | null
          checked_at?: string | null
          checked_by?: string | null
          created_at?: string
          household_id?: string
          id?: string
          item_id?: string
          note?: string | null
          quantity?: string | null
          status?: Database["public"]["Enums"]["entry_status"]
        }
        Relationships: [
          {
            foreignKeyName: "list_entries_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "list_entries_item_id_household_id_fkey"
            columns: ["item_id", "household_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id", "household_id"]
          },
        ]
      }
      stores: {
        Row: {
          chain: string | null
          created_at: string
          household_id: string
          id: string
          lat: number | null
          lon: number | null
          name: string
          osm_id: string | null
        }
        Insert: {
          chain?: string | null
          created_at?: string
          household_id: string
          id?: string
          lat?: number | null
          lon?: number | null
          name: string
          osm_id?: string | null
        }
        Update: {
          chain?: string | null
          created_at?: string
          household_id?: string
          id?: string
          lat?: number | null
          lon?: number | null
          name?: string
          osm_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stores_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      trip_events: {
        Row: {
          at: string
          household_id: string
          id: number
          item_id: string
          kind: Database["public"]["Enums"]["trip_event_kind"]
          trip_id: string
        }
        Insert: {
          at?: string
          household_id: string
          id?: never
          item_id: string
          kind: Database["public"]["Enums"]["trip_event_kind"]
          trip_id: string
        }
        Update: {
          at?: string
          household_id?: string
          id?: never
          item_id?: string
          kind?: Database["public"]["Enums"]["trip_event_kind"]
          trip_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trip_events_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trip_events_item_id_household_id_fkey"
            columns: ["item_id", "household_id"]
            isOneToOne: false
            referencedRelation: "items"
            referencedColumns: ["id", "household_id"]
          },
          {
            foreignKeyName: "trip_events_trip_id_household_id_fkey"
            columns: ["trip_id", "household_id"]
            isOneToOne: false
            referencedRelation: "trips"
            referencedColumns: ["id", "household_id"]
          },
        ]
      }
      trips: {
        Row: {
          ended_at: string | null
          household_id: string
          id: string
          started_at: string
          store_id: string | null
          user_id: string | null
        }
        Insert: {
          ended_at?: string | null
          household_id: string
          id?: string
          started_at?: string
          store_id?: string | null
          user_id?: string | null
        }
        Update: {
          ended_at?: string | null
          household_id?: string
          id?: string
          started_at?: string
          store_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trips_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trips_store_id_household_id_fkey"
            columns: ["store_id", "household_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id", "household_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      create_household: {
        Args: { household_name: string; member_name?: string }
        Returns: string
      }
      join_household: {
        Args: { invite_code: string; member_name?: string }
        Returns: string
      }
    }
    Enums: {
      entry_status: "open" | "in_cart" | "not_found"
      trip_event_kind: "checked" | "unchecked" | "not_found"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database["public"]

export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T]
