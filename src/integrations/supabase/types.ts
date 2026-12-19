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
  public: {
    Tables: {
      buyer_selection_drafts: {
        Row: {
          created_at: string | null
          current_step: number | null
          highest_step_reached: number | null
          id: string
          selections: NonNullable<Json>
          unit_number: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          current_step?: number | null
          highest_step_reached?: number | null
          id?: string
          selections?: NonNullable<Json>
          unit_number: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          current_step?: number | null
          highest_step_reached?: number | null
          id?: string
          selections?: NonNullable<Json>
          unit_number?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      buyer_selections: {
        Row: {
          additional_windows_qty: number | null
          admin_notes: string | null
          area_upgrades: Json | null
          automated_windows_qty: number
          backsplash_grout_color: string | null
          backsplash_grout_comments: string | null
          backsplash_grout_enabled: boolean | null
          backsplash_orientation: string | null
          bathroom_tile_ensuite_selected: boolean | null
          bathroom_tile_guest_selected: boolean | null
          bathroom_tile_selected: boolean | null
          bedroom_carpet_colour: string | null
          bedroom_flooring_choice: string | null
          bedroom_lvp_colour: string | null
          bedroom_lvp_same_as_main: boolean | null
          completed_at: string | null
          created_at: string
          custom_pricing: NonNullable<Json>
          custom_tiled_shower: boolean | null
          document_uploads: Json | null
          email: string
          estimated_possession_date: string | null
          first_name: string
          floor_plan_annotations: Json | null
          hardwood_upgrade_selected: boolean | null
          has_stairs: boolean | null
          heated_floor_bathrooms: number | null
          id: string
          last_name: string
          lvp_colour: string | null
          lvp_comments: string | null
          patio_doors_qty: number | null
          phone_number: string | null
          premium_carpet_bedroom: boolean | null
          premium_carpet_bedroom_colour: string | null
          premium_carpet_bedroom_style: string | null
          premium_underpad_bedroom: boolean | null
          premium_underpad_stairs: boolean | null
          quoted_at: string | null
          reviewed_at: string | null
          sales_comments: string | null
          spc_tile_colour: string | null
          spc_tile_comments: string | null
          stair_carpet_colour: string | null
          stair_lvp_upgrade_selected: boolean | null
          stair_premium_carpet_colour: string | null
          stair_premium_carpet_selected: boolean
          stair_premium_carpet_style: string | null
          stair_upgrade_type: string | null
          status: string | null
          unit_number: string
          unit_type: string | null
          updated_at: string
          upgrade_comments: string | null
          upgrade_floor_selection: string | null
          upgrade_interests: Json | null
          upgrade_interests_notes: string | null
          window_comments: string | null
          window_total: number | null
        }
        ComputedFields: never
        Insert: {
          additional_windows_qty?: number | null
          admin_notes?: string | null
          area_upgrades?: Json | null
          automated_windows_qty?: number
          backsplash_grout_color?: string | null
          backsplash_grout_comments?: string | null
          backsplash_grout_enabled?: boolean | null
          backsplash_orientation?: string | null
          bathroom_tile_ensuite_selected?: boolean | null
          bathroom_tile_guest_selected?: boolean | null
          bathroom_tile_selected?: boolean | null
          bedroom_carpet_colour?: string | null
          bedroom_flooring_choice?: string | null
          bedroom_lvp_colour?: string | null
          bedroom_lvp_same_as_main?: boolean | null
          completed_at?: string | null
          created_at?: string
          custom_pricing?: NonNullable<Json>
          custom_tiled_shower?: boolean | null
          document_uploads?: Json | null
          email: string
          estimated_possession_date?: string | null
          first_name: string
          floor_plan_annotations?: Json | null
          hardwood_upgrade_selected?: boolean | null
          has_stairs?: boolean | null
          heated_floor_bathrooms?: number | null
          id?: string
          last_name: string
          lvp_colour?: string | null
          lvp_comments?: string | null
          patio_doors_qty?: number | null
          phone_number?: string | null
          premium_carpet_bedroom?: boolean | null
          premium_carpet_bedroom_colour?: string | null
          premium_carpet_bedroom_style?: string | null
          premium_underpad_bedroom?: boolean | null
          premium_underpad_stairs?: boolean | null
          quoted_at?: string | null
          reviewed_at?: string | null
          sales_comments?: string | null
          spc_tile_colour?: string | null
          spc_tile_comments?: string | null
          stair_carpet_colour?: string | null
          stair_lvp_upgrade_selected?: boolean | null
          stair_premium_carpet_colour?: string | null
          stair_premium_carpet_selected?: boolean
          stair_premium_carpet_style?: string | null
          stair_upgrade_type?: string | null
          status?: string | null
          unit_number: string
          unit_type?: string | null
          updated_at?: string
          upgrade_comments?: string | null
          upgrade_floor_selection?: string | null
          upgrade_interests?: Json | null
          upgrade_interests_notes?: string | null
          window_comments?: string | null
          window_total?: number | null
        }
        Update: {
          additional_windows_qty?: number | null
          admin_notes?: string | null
          area_upgrades?: Json | null
          automated_windows_qty?: number
          backsplash_grout_color?: string | null
          backsplash_grout_comments?: string | null
          backsplash_grout_enabled?: boolean | null
          backsplash_orientation?: string | null
          bathroom_tile_ensuite_selected?: boolean | null
          bathroom_tile_guest_selected?: boolean | null
          bathroom_tile_selected?: boolean | null
          bedroom_carpet_colour?: string | null
          bedroom_flooring_choice?: string | null
          bedroom_lvp_colour?: string | null
          bedroom_lvp_same_as_main?: boolean | null
          completed_at?: string | null
          created_at?: string
          custom_pricing?: NonNullable<Json>
          custom_tiled_shower?: boolean | null
          document_uploads?: Json | null
          email?: string
          estimated_possession_date?: string | null
          first_name?: string
          floor_plan_annotations?: Json | null
          hardwood_upgrade_selected?: boolean | null
          has_stairs?: boolean | null
          heated_floor_bathrooms?: number | null
          id?: string
          last_name?: string
          lvp_colour?: string | null
          lvp_comments?: string | null
          patio_doors_qty?: number | null
          phone_number?: string | null
          premium_carpet_bedroom?: boolean | null
          premium_carpet_bedroom_colour?: string | null
          premium_carpet_bedroom_style?: string | null
          premium_underpad_bedroom?: boolean | null
          premium_underpad_stairs?: boolean | null
          quoted_at?: string | null
          reviewed_at?: string | null
          sales_comments?: string | null
          spc_tile_colour?: string | null
          spc_tile_comments?: string | null
          stair_carpet_colour?: string | null
          stair_lvp_upgrade_selected?: boolean | null
          stair_premium_carpet_colour?: string | null
          stair_premium_carpet_selected?: boolean
          stair_premium_carpet_style?: string | null
          stair_upgrade_type?: string | null
          status?: string | null
          unit_number?: string
          unit_type?: string | null
          updated_at?: string
          upgrade_comments?: string | null
          upgrade_floor_selection?: string | null
          upgrade_interests?: Json | null
          upgrade_interests_notes?: string | null
          window_comments?: string | null
          window_total?: number | null
        }
        Relationships: []
      }
      documents: {
        Row: {
          created_at: string
          id: string
          kind: string
          provider: string | null
          provider_envelope_id: string | null
          signed_at: string | null
          signer_email: string | null
          snapshot_id: string | null
          status: string
          storage_path: string | null
          submission_id: string
          updated_at: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          provider?: string | null
          provider_envelope_id?: string | null
          signed_at?: string | null
          signer_email?: string | null
          snapshot_id?: string | null
          status?: string
          storage_path?: string | null
          submission_id: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          provider?: string | null
          provider_envelope_id?: string | null
          signed_at?: string | null
          signer_email?: string | null
          snapshot_id?: string | null
          status?: string
          storage_path?: string | null
          submission_id?: string
          updated_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "quote_snapshots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "buyer_selections"
            referencedColumns: ["id"]
          },
        ]
      }
      follow_up_tasks: {
        Row: {
          assignee_user_id: string | null
          client_visible: boolean
          completed_at: string | null
          created_at: string
          created_by: string | null
          details: string | null
          due_date: string | null
          id: string
          legacy_id: string | null
          priority: string
          quote_line_id: string | null
          status: string
          submission_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assignee_user_id?: string | null
          client_visible?: boolean
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          details?: string | null
          due_date?: string | null
          id?: string
          legacy_id?: string | null
          priority?: string
          quote_line_id?: string | null
          status?: string
          submission_id: string
          title: string
          updated_at?: string
        }
        Update: {
          assignee_user_id?: string | null
          client_visible?: boolean
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          details?: string | null
          due_date?: string | null
          id?: string
          legacy_id?: string | null
          priority?: string
          quote_line_id?: string | null
          status?: string
          submission_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "follow_up_tasks_assignee_user_id_fkey"
            columns: ["assignee_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "follow_up_tasks_quote_line_id_fkey"
            columns: ["quote_line_id"]
            isOneToOne: false
            referencedRelation: "pricing_queue"
            referencedColumns: ["line_id"]
          },
          {
            foreignKeyName: "follow_up_tasks_quote_line_id_fkey"
            columns: ["quote_line_id"]
            isOneToOne: false
            referencedRelation: "quote_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follow_up_tasks_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "buyer_selections"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_settings: {
        Row: {
          key: string
          updated_at: string | null
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string | null
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string | null
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      pricing_config: {
        Row: {
          config_key: string
          config_value: number
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          is_percentage: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          config_key: string
          config_value: number
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_percentage?: boolean
          updated_at?: string
        }
        Update: {
          config_key?: string
          config_value?: number
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          is_percentage?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          first_name: string | null
          id: string
          last_name: string | null
          phone_number: string | null
          unit_number: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          phone_number?: string | null
          unit_number?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          first_name?: string | null
          id?: string
          last_name?: string | null
          phone_number?: string | null
          unit_number?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      qbo_connections: {
        Row: {
          access_token: string
          access_token_expires_at: string
          connected_by_email: string | null
          connected_by_user_id: string | null
          created_at: string
          environment: string
          id: string
          is_active: boolean
          realm_id: string
          refresh_token: string
          refresh_token_expires_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          access_token_expires_at: string
          connected_by_email?: string | null
          connected_by_user_id?: string | null
          created_at?: string
          environment?: string
          id?: string
          is_active?: boolean
          realm_id: string
          refresh_token: string
          refresh_token_expires_at?: string | null
          updated_at?: string
        }
        Update: {
          access_token?: string
          access_token_expires_at?: string
          connected_by_email?: string | null
          connected_by_user_id?: string | null
          created_at?: string
          environment?: string
          id?: string
          is_active?: boolean
          realm_id?: string
          refresh_token?: string
          refresh_token_expires_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      qbo_entity_map: {
        Row: {
          created_at: string
          entity_type: string
          id: string
          last_synced_at: string
          metadata: NonNullable<Json>
          portal_ref_id: string
          portal_ref_type: string
          qbo_id: string
          qbo_sync_token: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_type: string
          id?: string
          last_synced_at?: string
          metadata?: NonNullable<Json>
          portal_ref_id: string
          portal_ref_type: string
          qbo_id: string
          qbo_sync_token?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          entity_type?: string
          id?: string
          last_synced_at?: string
          metadata?: NonNullable<Json>
          portal_ref_id?: string
          portal_ref_type?: string
          qbo_id?: string
          qbo_sync_token?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      qbo_settings: {
        Row: {
          auto_create_items: boolean
          created_at: string
          customer_name_template: string
          default_ar_account_name: string | null
          default_ar_account_ref: string | null
          default_deposit_account_name: string | null
          default_deposit_account_ref: string | null
          default_income_account_name: string | null
          default_income_account_ref: string | null
          default_tax_code_name: string | null
          default_tax_code_ref: string | null
          id: string
          item_sku_prefix: string
          project_name_template: string
          updated_at: string
          webhook_verifier_token: string | null
        }
        ComputedFields: never
        Insert: {
          auto_create_items?: boolean
          created_at?: string
          customer_name_template?: string
          default_ar_account_name?: string | null
          default_ar_account_ref?: string | null
          default_deposit_account_name?: string | null
          default_deposit_account_ref?: string | null
          default_income_account_name?: string | null
          default_income_account_ref?: string | null
          default_tax_code_name?: string | null
          default_tax_code_ref?: string | null
          id?: string
          item_sku_prefix?: string
          project_name_template?: string
          updated_at?: string
          webhook_verifier_token?: string | null
        }
        Update: {
          auto_create_items?: boolean
          created_at?: string
          customer_name_template?: string
          default_ar_account_name?: string | null
          default_ar_account_ref?: string | null
          default_deposit_account_name?: string | null
          default_deposit_account_ref?: string | null
          default_income_account_name?: string | null
          default_income_account_ref?: string | null
          default_tax_code_name?: string | null
          default_tax_code_ref?: string | null
          id?: string
          item_sku_prefix?: string
          project_name_template?: string
          updated_at?: string
          webhook_verifier_token?: string | null
        }
        Relationships: []
      }
      qbo_sync_log: {
        Row: {
          created_at: string
          direction: string
          entity_type: string | null
          error_message: string | null
          id: string
          operation: string
          portal_ref_id: string | null
          portal_ref_type: string | null
          qbo_id: string | null
          request_payload: Json | null
          response_payload: Json | null
          status: string
          triggered_by_email: string | null
          triggered_by_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          direction: string
          entity_type?: string | null
          error_message?: string | null
          id?: string
          operation: string
          portal_ref_id?: string | null
          portal_ref_type?: string | null
          qbo_id?: string | null
          request_payload?: Json | null
          response_payload?: Json | null
          status: string
          triggered_by_email?: string | null
          triggered_by_user_id?: string | null
        }
        Update: {
          created_at?: string
          direction?: string
          entity_type?: string | null
          error_message?: string | null
          id?: string
          operation?: string
          portal_ref_id?: string | null
          portal_ref_type?: string | null
          qbo_id?: string | null
          request_payload?: Json | null
          response_payload?: Json | null
          status?: string
          triggered_by_email?: string | null
          triggered_by_user_id?: string | null
        }
        Relationships: []
      }
      quote_line_reviews: {
        Row: {
          buyer_user_id: string
          comment: string | null
          created_at: string
          id: string
          line_id: string
          response: string
        }
        ComputedFields: never
        Insert: {
          buyer_user_id: string
          comment?: string | null
          created_at?: string
          id?: string
          line_id: string
          response: string
        }
        Update: {
          buyer_user_id?: string
          comment?: string | null
          created_at?: string
          id?: string
          line_id?: string
          response?: string
        }
        Relationships: [
          {
            foreignKeyName: "quote_line_reviews_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "pricing_queue"
            referencedColumns: ["line_id"]
          },
          {
            foreignKeyName: "quote_line_reviews_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "quote_lines"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_lines: {
        Row: {
          amount: number | null
          answered_at: string | null
          answered_by: string | null
          client_note: string | null
          client_visible: boolean
          counts_in_total: boolean | null
          created_at: string
          created_by: string | null
          flagged_at: string | null
          flagged_to: string | null
          id: string
          internal_note: string | null
          label: string
          location: string | null
          material_key: string | null
          original_amount: number | null
          original_unit_price: number | null
          price_override_reason: string | null
          price_source_ref: string | null
          pricing_mode: string
          product_colour: string | null
          product_name: string | null
          provisional: boolean
          quantity: number | null
          section: string
          sort_order: number
          source: string
          status: string
          submission_id: string
          unit: string | null
          unit_price: number | null
          updated_at: string
          updated_by: string | null
          wizard_field: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          answered_at?: string | null
          answered_by?: string | null
          client_note?: string | null
          client_visible?: boolean
          counts_in_total?: never
          created_at?: string
          created_by?: string | null
          flagged_at?: string | null
          flagged_to?: string | null
          id?: string
          internal_note?: string | null
          label: string
          location?: string | null
          material_key?: string | null
          original_amount?: number | null
          original_unit_price?: number | null
          price_override_reason?: string | null
          price_source_ref?: string | null
          pricing_mode?: string
          product_colour?: string | null
          product_name?: string | null
          provisional?: boolean
          quantity?: number | null
          section: string
          sort_order?: number
          source?: string
          status?: string
          submission_id: string
          unit?: string | null
          unit_price?: number | null
          updated_at?: string
          updated_by?: string | null
          wizard_field?: string | null
        }
        Update: {
          amount?: number | null
          answered_at?: string | null
          answered_by?: string | null
          client_note?: string | null
          client_visible?: boolean
          counts_in_total?: never
          created_at?: string
          created_by?: string | null
          flagged_at?: string | null
          flagged_to?: string | null
          id?: string
          internal_note?: string | null
          label?: string
          location?: string | null
          material_key?: string | null
          original_amount?: number | null
          original_unit_price?: number | null
          price_override_reason?: string | null
          price_source_ref?: string | null
          pricing_mode?: string
          product_colour?: string | null
          product_name?: string | null
          provisional?: boolean
          quantity?: number | null
          section?: string
          sort_order?: number
          source?: string
          status?: string
          submission_id?: string
          unit?: string | null
          unit_price?: number | null
          updated_at?: string
          updated_by?: string | null
          wizard_field?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quote_lines_flagged_to_fkey"
            columns: ["flagged_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "quote_lines_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "buyer_selections"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_notes: {
        Row: {
          author_name: string | null
          author_user_id: string | null
          body: string
          created_at: string
          deleted_at: string | null
          id: string
          pinned: boolean
          submission_id: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          author_name?: string | null
          author_user_id?: string | null
          body: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          pinned?: boolean
          submission_id: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          author_name?: string | null
          author_user_id?: string | null
          body?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          pinned?: boolean
          submission_id?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "quote_notes_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "buyer_selections"
            referencedColumns: ["id"]
          },
        ]
      }
      quote_snapshots: {
        Row: {
          created_at: string
          created_by: string | null
          gst: number
          id: string
          lines: NonNullable<Json>
          purpose: string
          submission_id: string
          subtotal: number
          total: number
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          gst: number
          id?: string
          lines: NonNullable<Json>
          purpose?: string
          submission_id: string
          subtotal: number
          total: number
          version: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          gst?: number
          id?: string
          lines?: NonNullable<Json>
          purpose?: string
          submission_id?: string
          subtotal?: number
          total?: number
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "quote_snapshots_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "buyer_selections"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_pipeline: {
        Row: {
          buyer_email: string | null
          buyer_first_name: string | null
          buyer_last_name: string | null
          buyer_phone: string | null
          buyer_selection_id: string | null
          contract_amount: number | null
          contract_signed: boolean | null
          created_at: string
          deposit_amount: number | null
          deposit_date: string | null
          deposit_received: boolean | null
          documents_sent: boolean | null
          documents_signed: boolean | null
          hubspot_contact_id: string | null
          hubspot_deal_id: string | null
          id: string
          lead_date: string | null
          meeting_date: string | null
          notes: string | null
          pipeline_stage: string
          quoted_date: string | null
          signed_date: string | null
          tax_amount: number | null
          total_amount: number | null
          unit_number: string
          unit_type: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buyer_email?: string | null
          buyer_first_name?: string | null
          buyer_last_name?: string | null
          buyer_phone?: string | null
          buyer_selection_id?: string | null
          contract_amount?: number | null
          contract_signed?: boolean | null
          created_at?: string
          deposit_amount?: number | null
          deposit_date?: string | null
          deposit_received?: boolean | null
          documents_sent?: boolean | null
          documents_signed?: boolean | null
          hubspot_contact_id?: string | null
          hubspot_deal_id?: string | null
          id?: string
          lead_date?: string | null
          meeting_date?: string | null
          notes?: string | null
          pipeline_stage?: string
          quoted_date?: string | null
          signed_date?: string | null
          tax_amount?: number | null
          total_amount?: number | null
          unit_number: string
          unit_type?: string | null
          updated_at?: string
        }
        Update: {
          buyer_email?: string | null
          buyer_first_name?: string | null
          buyer_last_name?: string | null
          buyer_phone?: string | null
          buyer_selection_id?: string | null
          contract_amount?: number | null
          contract_signed?: boolean | null
          created_at?: string
          deposit_amount?: number | null
          deposit_date?: string | null
          deposit_received?: boolean | null
          documents_sent?: boolean | null
          documents_signed?: boolean | null
          hubspot_contact_id?: string | null
          hubspot_deal_id?: string | null
          id?: string
          lead_date?: string | null
          meeting_date?: string | null
          notes?: string | null
          pipeline_stage?: string
          quoted_date?: string | null
          signed_date?: string | null
          tax_amount?: number | null
          total_amount?: number | null
          unit_number?: string
          unit_type?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_pipeline_buyer_selection_id_fkey"
            columns: ["buyer_selection_id"]
            isOneToOne: false
            referencedRelation: "buyer_selections"
            referencedColumns: ["id"]
          },
        ]
      }
      submission_audit_logs: {
        Row: {
          action_type: string
          change_summary: string | null
          changed_by_email: string | null
          changed_by_user_id: string | null
          changes: NonNullable<Json>
          created_at: string
          id: string
          new_values: Json | null
          previous_values: Json | null
          submission_id: string
        }
        ComputedFields: never
        Insert: {
          action_type?: string
          change_summary?: string | null
          changed_by_email?: string | null
          changed_by_user_id?: string | null
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          new_values?: Json | null
          previous_values?: Json | null
          submission_id: string
        }
        Update: {
          action_type?: string
          change_summary?: string | null
          changed_by_email?: string | null
          changed_by_user_id?: string | null
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          new_values?: Json | null
          previous_values?: Json | null
          submission_id?: string
        }
        Relationships: []
      }
      submission_line_items: {
        Row: {
          approval_status: string
          area_type: string | null
          color_name: string | null
          created_at: string
          expected_delivery: string | null
          id: string
          installation_status: string
          line_key: string
          line_label: string | null
          material_key: string | null
          notes: string | null
          order_date: string | null
          po_number: string | null
          quantity_ordered: number | null
          quantity_required: number | null
          received_date: string | null
          risk_level: string
          sku: string | null
          storage_location: string | null
          submission_id: string
          supplier: string | null
          unit_of_measure: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approval_status?: string
          area_type?: string | null
          color_name?: string | null
          created_at?: string
          expected_delivery?: string | null
          id?: string
          installation_status?: string
          line_key: string
          line_label?: string | null
          material_key?: string | null
          notes?: string | null
          order_date?: string | null
          po_number?: string | null
          quantity_ordered?: number | null
          quantity_required?: number | null
          received_date?: string | null
          risk_level?: string
          sku?: string | null
          storage_location?: string | null
          submission_id: string
          supplier?: string | null
          unit_of_measure?: string | null
          updated_at?: string
        }
        Update: {
          approval_status?: string
          area_type?: string | null
          color_name?: string | null
          created_at?: string
          expected_delivery?: string | null
          id?: string
          installation_status?: string
          line_key?: string
          line_label?: string | null
          material_key?: string | null
          notes?: string | null
          order_date?: string | null
          po_number?: string | null
          quantity_ordered?: number | null
          quantity_required?: number | null
          received_date?: string | null
          risk_level?: string
          sku?: string | null
          storage_location?: string | null
          submission_id?: string
          supplier?: string | null
          unit_of_measure?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      submission_ownership: {
        Row: {
          created_at: string
          designer_assigned: string | null
          due_date: string | null
          id: string
          next_action: string | null
          next_action_owner: string | null
          notes: string | null
          risk_level: string
          sales_rep: string | null
          submission_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          designer_assigned?: string | null
          due_date?: string | null
          id?: string
          next_action?: string | null
          next_action_owner?: string | null
          notes?: string | null
          risk_level?: string
          sales_rep?: string | null
          submission_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          designer_assigned?: string | null
          due_date?: string | null
          id?: string
          next_action?: string | null
          next_action_owner?: string | null
          notes?: string | null
          risk_level?: string
          sales_rep?: string | null
          submission_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      submission_payments: {
        Row: {
          balance_owing: number
          balance_paid: number
          balance_paid_date: string | null
          created_at: string
          deposit_amount: number
          deposit_paid: boolean
          deposit_paid_date: string | null
          deposit_required: boolean
          id: string
          invoice_number: string | null
          notes: string | null
          payment_status: string
          submission_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          balance_owing?: number
          balance_paid?: number
          balance_paid_date?: string | null
          created_at?: string
          deposit_amount?: number
          deposit_paid?: boolean
          deposit_paid_date?: string | null
          deposit_required?: boolean
          id?: string
          invoice_number?: string | null
          notes?: string | null
          payment_status?: string
          submission_id: string
          updated_at?: string
        }
        Update: {
          balance_owing?: number
          balance_paid?: number
          balance_paid_date?: string | null
          created_at?: string
          deposit_amount?: number
          deposit_paid?: boolean
          deposit_paid_date?: string | null
          deposit_required?: boolean
          id?: string
          invoice_number?: string | null
          notes?: string | null
          payment_status?: string
          submission_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          updated_at?: string
        }
        Update: {
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      unit_area_data: {
        Row: {
          all_lvp: number
          backsplash: number
          created_at: string
          display_order: number
          guest_bathroom: number
          id: string
          laundry: number
          main_living: number
          master_bedroom: number
          master_bedroom_lvp: number
          master_ensuite: number
          second_bedroom: number
          second_bedroom_carpet: number
          unit_type_code: string
          unit_type_label: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          all_lvp?: number
          backsplash?: number
          created_at?: string
          display_order?: number
          guest_bathroom?: number
          id?: string
          laundry?: number
          main_living?: number
          master_bedroom?: number
          master_bedroom_lvp?: number
          master_ensuite?: number
          second_bedroom?: number
          second_bedroom_carpet?: number
          unit_type_code: string
          unit_type_label: string
          updated_at?: string
        }
        Update: {
          all_lvp?: number
          backsplash?: number
          created_at?: string
          display_order?: number
          guest_bathroom?: number
          id?: string
          laundry?: number
          main_living?: number
          master_bedroom?: number
          master_bedroom_lvp?: number
          master_ensuite?: number
          second_bedroom?: number
          second_bedroom_carpet?: number
          unit_type_code?: string
          unit_type_label?: string
          updated_at?: string
        }
        Relationships: []
      }
      unit_base_spec: {
        Row: {
          created_at: string
          default_colour_options: NonNullable<Json>
          default_product: string | null
          id: string
          is_included: boolean
          label: string
          location: string | null
          section: string
          unit_type_code: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_colour_options?: NonNullable<Json>
          default_product?: string | null
          id?: string
          is_included?: boolean
          label: string
          location?: string | null
          section: string
          unit_type_code: string
        }
        Update: {
          created_at?: string
          default_colour_options?: NonNullable<Json>
          default_product?: string | null
          id?: string
          is_included?: boolean
          label?: string
          location?: string | null
          section?: string
          unit_type_code?: string
        }
        Relationships: []
      }
      upgrade_line_items: {
        Row: {
          apply_to_material_key: string | null
          blend_into_material: boolean
          cost: number
          cost_type: string
          created_at: string
          description: string | null
          display_order: number
          id: string
          is_active: boolean
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          apply_to_material_key?: string | null
          blend_into_material?: boolean
          cost?: number
          cost_type?: string
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          apply_to_material_key?: string | null
          blend_into_material?: boolean
          cost?: number
          cost_type?: string
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      upgrade_materials: {
        Row: {
          cost_per_unit: number
          created_at: string
          description: string | null
          display_order: number
          id: string
          is_active: boolean
          material_key: string
          name: string
          parent_material_key: string | null
          unit_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cost_per_unit?: number
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          material_key: string
          name: string
          parent_material_key?: string | null
          unit_type?: string
          updated_at?: string
        }
        Update: {
          cost_per_unit?: number
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_active?: boolean
          material_key?: string
          name?: string
          parent_material_key?: string | null
          unit_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_activity_logs: {
        Row: {
          action_type: string
          created_at: string
          details: Json | null
          id: string
          ip_address: string | null
          performed_by_email: string | null
          performed_by_user_id: string | null
          target_user_email: string | null
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_type: string
          created_at?: string
          details?: Json | null
          id?: string
          ip_address?: string | null
          performed_by_email?: string | null
          performed_by_user_id?: string | null
          target_user_email?: string | null
          target_user_id?: string | null
        }
        Update: {
          action_type?: string
          created_at?: string
          details?: Json | null
          id?: string
          ip_address?: string | null
          performed_by_email?: string | null
          performed_by_user_id?: string | null
          target_user_email?: string | null
          target_user_id?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      pricing_queue: {
        Row: {
          age_hours: number | null
          assignee_email: string | null
          assignee_first_name: string | null
          assignee_last_name: string | null
          email: string | null
          first_name: string | null
          flagged_at: string | null
          flagged_to: string | null
          internal_note: string | null
          label: string | null
          last_name: string | null
          line_id: string | null
          location: string | null
          section: string | null
          submission_id: string | null
          unit_number: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "quote_lines_flagged_to_fkey"
            columns: ["flagged_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "quote_lines_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "buyer_selections"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      buyer_add_stair_addon: {
        Args: { _premium_carpet: boolean; _premium_underpad: boolean }
        Returns: undefined
      }
      buyer_can_see_line: { Args: { _line_id: string }; Returns: boolean }
      buyer_get_stair_addon: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          premium_underpad_stairs: boolean
          stair_lvp_upgrade_selected: boolean
          stair_premium_carpet_selected: boolean
          stair_upgrade_type: string
          unit_number: string
        }[]
      }
      get_my_quote_header: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          estimated_possession_date: string
          first_name: string
          last_name: string
          phone_number: string
          status: string
          submission_id: string
          unit_number: string
          unit_type: string
        }[]
      }
      get_my_quote_lines: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount: number
          client_note: string
          id: string
          label: string
          location: string
          product_colour: string
          product_name: string
          provisional: boolean
          quantity: number
          section: string
          sort_order: number
          status: string
          submission_id: string
          unit: string
          unit_price: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_staff: { Args: { _user_id: string }; Returns: boolean }
      request_quote_change: {
        Args: { _submission_id?: string; _text: string }
        Returns: string
      }
      staff_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          first_name: string
          last_name: string
          role: string
          user_id: string
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "user" | "staff"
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
      app_role: ["admin", "user", "staff"],
    },
  },
} as const
