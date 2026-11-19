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
      bolt_action_logs: {
        Row: {
          action_id: string
          chunk: string
          created_at: string
          id: string
          seq: number
          stream: string
        }
        Insert: {
          action_id: string
          chunk: string
          created_at?: string
          id?: string
          seq?: number
          stream?: string
        }
        Update: {
          action_id?: string
          chunk?: string
          created_at?: string
          id?: string
          seq?: number
          stream?: string
        }
        Relationships: [
          {
            foreignKeyName: "bolt_action_logs_action_id_fkey"
            columns: ["action_id"]
            isOneToOne: false
            referencedRelation: "bolt_actions"
            referencedColumns: ["id"]
          },
        ]
      }
      bolt_actions: {
        Row: {
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          kind: Database["public"]["Enums"]["bolt_action_kind"]
          payload: Json
          project_id: string
          requested_by: string | null
          result: Json | null
          runner_id: string | null
          source: string
          started_at: string | null
          status: Database["public"]["Enums"]["bolt_action_status"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          kind: Database["public"]["Enums"]["bolt_action_kind"]
          payload?: Json
          project_id: string
          requested_by?: string | null
          result?: Json | null
          runner_id?: string | null
          source?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["bolt_action_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["bolt_action_kind"]
          payload?: Json
          project_id?: string
          requested_by?: string | null
          result?: Json | null
          runner_id?: string | null
          source?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["bolt_action_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bolt_actions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "bolt_projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bolt_actions_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "bolt_runners"
            referencedColumns: ["id"]
          },
        ]
      }
      bolt_files: {
        Row: {
          content: string
          created_at: string
          hash: string | null
          id: string
          is_binary: boolean
          path: string
          project_id: string
          size_bytes: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          content?: string
          created_at?: string
          hash?: string | null
          id?: string
          is_binary?: boolean
          path: string
          project_id: string
          size_bytes?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          content?: string
          created_at?: string
          hash?: string | null
          id?: string
          is_binary?: boolean
          path?: string
          project_id?: string
          size_bytes?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bolt_files_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "bolt_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      bolt_memory: {
        Row: {
          created_at: string
          id: string
          key: string
          kind: string
          project_id: string
          updated_at: string
          value: Json
        }
        Insert: {
          created_at?: string
          id?: string
          key: string
          kind?: string
          project_id: string
          updated_at?: string
          value?: Json
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          kind?: string
          project_id?: string
          updated_at?: string
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "bolt_memory_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "bolt_projects"
            referencedColumns: ["id"]
          },
        ]
      }
      bolt_projects: {
        Row: {
          created_at: string
          dependencies: Json
          description: string | null
          environment: Json
          framework: string | null
          git_branch: string | null
          git_url: string | null
          id: string
          language: string | null
          last_build_at: string | null
          last_deploy_at: string | null
          name: string
          owner_id: string
          runner_id: string | null
          slug: string
          status: Database["public"]["Enums"]["bolt_project_status"]
          updated_at: string
          workspace_path: string | null
        }
        Insert: {
          created_at?: string
          dependencies?: Json
          description?: string | null
          environment?: Json
          framework?: string | null
          git_branch?: string | null
          git_url?: string | null
          id?: string
          language?: string | null
          last_build_at?: string | null
          last_deploy_at?: string | null
          name: string
          owner_id: string
          runner_id?: string | null
          slug: string
          status?: Database["public"]["Enums"]["bolt_project_status"]
          updated_at?: string
          workspace_path?: string | null
        }
        Update: {
          created_at?: string
          dependencies?: Json
          description?: string | null
          environment?: Json
          framework?: string | null
          git_branch?: string | null
          git_url?: string | null
          id?: string
          language?: string | null
          last_build_at?: string | null
          last_deploy_at?: string | null
          name?: string
          owner_id?: string
          runner_id?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["bolt_project_status"]
          updated_at?: string
          workspace_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bolt_projects_runner_id_fkey"
            columns: ["runner_id"]
            isOneToOne: false
            referencedRelation: "bolt_runners"
            referencedColumns: ["id"]
          },
        ]
      }
      bolt_runners: {
        Row: {
          auth_secret_name: string
          base_url: string
          capabilities: Json
          created_at: string
          enabled: boolean
          id: string
          last_error: string | null
          last_ping_at: string | null
          name: string
          status: Database["public"]["Enums"]["bolt_runner_status"]
          updated_at: string
          version: string | null
        }
        Insert: {
          auth_secret_name?: string
          base_url: string
          capabilities?: Json
          created_at?: string
          enabled?: boolean
          id?: string
          last_error?: string | null
          last_ping_at?: string | null
          name: string
          status?: Database["public"]["Enums"]["bolt_runner_status"]
          updated_at?: string
          version?: string | null
        }
        Update: {
          auth_secret_name?: string
          base_url?: string
          capabilities?: Json
          created_at?: string
          enabled?: boolean
          id?: string
          last_error?: string | null
          last_ping_at?: string | null
          name?: string
          status?: Database["public"]["Enums"]["bolt_runner_status"]
          updated_at?: string
          version?: string | null
        }
        Relationships: []
      }
      design_assets: {
        Row: {
          created_at: string
          id: string
          job_id: string
          kind: string
          label: string | null
          mime: string | null
          model: string | null
          notes: string | null
          page: number
          prompt: string | null
          provider_slug: string | null
          url: string | null
          version: number
        }
        Insert: {
          created_at?: string
          id?: string
          job_id: string
          kind?: string
          label?: string | null
          mime?: string | null
          model?: string | null
          notes?: string | null
          page?: number
          prompt?: string | null
          provider_slug?: string | null
          url?: string | null
          version?: number
        }
        Update: {
          created_at?: string
          id?: string
          job_id?: string
          kind?: string
          label?: string | null
          mime?: string | null
          model?: string | null
          notes?: string | null
          page?: number
          prompt?: string | null
          provider_slug?: string | null
          url?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "design_assets_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "design_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      design_jobs: {
        Row: {
          art_direction: Json | null
          attempts: number
          brief: string
          callback_url: string | null
          client_ref: string | null
          company_id: string | null
          conversation_id: string | null
          created_at: string
          created_by: string | null
          error: string | null
          finished_at: string | null
          id: string
          intercept: boolean
          kind: string
          niche: string | null
          priority: number
          progress: Json
          refs: Json
          review_notes: string | null
          source: string
          spec: Json
          stage: string
          started_at: string | null
          status: string
          template_id: string | null
        }
        Insert: {
          art_direction?: Json | null
          attempts?: number
          brief: string
          callback_url?: string | null
          client_ref?: string | null
          company_id?: string | null
          conversation_id?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          intercept?: boolean
          kind?: string
          niche?: string | null
          priority?: number
          progress?: Json
          refs?: Json
          review_notes?: string | null
          source?: string
          spec?: Json
          stage?: string
          started_at?: string | null
          status?: string
          template_id?: string | null
        }
        Update: {
          art_direction?: Json | null
          attempts?: number
          brief?: string
          callback_url?: string | null
          client_ref?: string | null
          company_id?: string | null
          conversation_id?: string | null
          created_at?: string
          created_by?: string | null
          error?: string | null
          finished_at?: string | null
          id?: string
          intercept?: boolean
          kind?: string
          niche?: string | null
          priority?: number
          progress?: Json
          refs?: Json
          review_notes?: string | null
          source?: string
          spec?: Json
          stage?: string
          started_at?: string | null
          status?: string
          template_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "design_jobs_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "executor_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      design_templates: {
        Row: {
          created_at: string
          created_by: string | null
          description: string
          id: string
          is_active: boolean
          kind: string
          layout: string
          name: string
          niche: string
          palette: string[]
          recipe: string
          source: string
          source_url: string | null
          style: string
          tags: string[]
          thumbnail_url: string | null
          typography: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          is_active?: boolean
          kind: string
          layout?: string
          name: string
          niche?: string
          palette?: string[]
          recipe: string
          source?: string
          source_url?: string | null
          style?: string
          tags?: string[]
          thumbnail_url?: string | null
          typography?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          is_active?: boolean
          kind?: string
          layout?: string
          name?: string
          niche?: string
          palette?: string[]
          recipe?: string
          source?: string
          source_url?: string | null
          style?: string
          tags?: string[]
          thumbnail_url?: string | null
          typography?: string
          updated_at?: string
        }
        Relationships: []
      }
      executor_companies: {
        Row: {
          callback_secret_name: string | null
          callback_url: string | null
          created_at: string
          enabled: boolean
          id: string
          max_concurrent_browsers: number
          name: string
          slug: string | null
          updated_at: string
        }
        Insert: {
          callback_secret_name?: string | null
          callback_url?: string | null
          created_at?: string
          enabled?: boolean
          id?: string
          max_concurrent_browsers?: number
          name: string
          slug?: string | null
          updated_at?: string
        }
        Update: {
          callback_secret_name?: string | null
          callback_url?: string | null
          created_at?: string
          enabled?: boolean
          id?: string
          max_concurrent_browsers?: number
          name?: string
          slug?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      executor_company_users: {
        Row: {
          company_id: string
          created_at: string
          id: string
          user_id: string
        }
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "executor_company_users_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "executor_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      executor_logs: {
        Row: {
          action: string | null
          created_at: string
          id: string
          level: string
          message: string
          metadata: Json | null
          task_id: string
        }
        Insert: {
          action?: string | null
          created_at?: string
          id?: string
          level?: string
          message: string
          metadata?: Json | null
          task_id: string
        }
        Update: {
          action?: string | null
          created_at?: string
          id?: string
          level?: string
          message?: string
          metadata?: Json | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "executor_logs_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "executor_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      executor_screenshots: {
        Row: {
          created_at: string
          id: string
          label: string | null
          storage_path: string
          task_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          label?: string | null
          storage_path: string
          task_id: string
        }
        Update: {
          created_at?: string
          id?: string
          label?: string | null
          storage_path?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "executor_screenshots_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "executor_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      executor_tasks: {
        Row: {
          action: string
          attempts: number
          browser_session_id: string | null
          callback_url: string | null
          company_id: string
          completed_at: string | null
          conversation_id: string | null
          created_at: string
          current_action: string | null
          current_url: string | null
          customer_data: Json
          error: string | null
          evidence: Json | null
          id: string
          instructions: string | null
          live_url: string | null
          plan: Json
          requested_date: string | null
          requested_time: string | null
          result: Json | null
          service: string | null
          started_at: string | null
          status: string
          updated_at: string
          url: string
          website_id: string
        }
        Insert: {
          action?: string
          attempts?: number
          browser_session_id?: string | null
          callback_url?: string | null
          company_id: string
          completed_at?: string | null
          conversation_id?: string | null
          created_at?: string
          current_action?: string | null
          current_url?: string | null
          customer_data?: Json
          error?: string | null
          evidence?: Json | null
          id?: string
          instructions?: string | null
          live_url?: string | null
          plan?: Json
          requested_date?: string | null
          requested_time?: string | null
          result?: Json | null
          service?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string
          url: string
          website_id: string
        }
        Update: {
          action?: string
          attempts?: number
          browser_session_id?: string | null
          callback_url?: string | null
          company_id?: string
          completed_at?: string | null
          conversation_id?: string | null
          created_at?: string
          current_action?: string | null
          current_url?: string | null
          customer_data?: Json
          error?: string | null
          evidence?: Json | null
          id?: string
          instructions?: string | null
          live_url?: string | null
          plan?: Json
          requested_date?: string | null
          requested_time?: string | null
          result?: Json | null
          service?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string
          url?: string
          website_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "executor_tasks_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "executor_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "executor_tasks_website_id_fkey"
            columns: ["website_id"]
            isOneToOne: false
            referencedRelation: "executor_websites"
            referencedColumns: ["id"]
          },
        ]
      }
      executor_websites: {
        Row: {
          company_id: string
          created_at: string
          enabled: boolean
          hints: Json
          id: string
          label: string
          platform: string | null
          updated_at: string
          url: string
        }
        Insert: {
          company_id: string
          created_at?: string
          enabled?: boolean
          hints?: Json
          id?: string
          label: string
          platform?: string | null
          updated_at?: string
          url: string
        }
        Update: {
          company_id?: string
          created_at?: string
          enabled?: boolean
          hints?: Json
          id?: string
          label?: string
          platform?: string | null
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "executor_websites_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "executor_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      mesh3d_models: {
        Row: {
          created_at: string
          engine: string | null
          faces: number | null
          file_name: string
          id: string
          image_path: string | null
          model_path: string
          name: string
          parent_id: string | null
          settings: Json
          textured: boolean
          user_id: string
        }
        Insert: {
          created_at?: string
          engine?: string | null
          faces?: number | null
          file_name: string
          id?: string
          image_path?: string | null
          model_path: string
          name: string
          parent_id?: string | null
          settings?: Json
          textured?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          engine?: string | null
          faces?: number | null
          file_name?: string
          id?: string
          image_path?: string | null
          model_path?: string
          name?: string
          parent_id?: string | null
          settings?: Json
          textured?: boolean
          user_id?: string
        }
        Relationships: []
      }
      mq_jobs: {
        Row: {
          attempts: number
          created_at: string
          created_by: string | null
          error: string | null
          fallbacks: number
          finished_at: string | null
          id: string
          kind: string
          latency_ms: number | null
          meta: Json
          model: string | null
          output_mime: string | null
          output_url: string | null
          prompt: string | null
          provider_slug: string | null
          source: string | null
          started_at: string | null
          status: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          created_by?: string | null
          error?: string | null
          fallbacks?: number
          finished_at?: string | null
          id?: string
          kind: string
          latency_ms?: number | null
          meta?: Json
          model?: string | null
          output_mime?: string | null
          output_url?: string | null
          prompt?: string | null
          provider_slug?: string | null
          source?: string | null
          started_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          created_by?: string | null
          error?: string | null
          fallbacks?: number
          finished_at?: string | null
          id?: string
          kind?: string
          latency_ms?: number | null
          meta?: Json
          model?: string | null
          output_mime?: string | null
          output_url?: string | null
          prompt?: string | null
          provider_slug?: string | null
          source?: string | null
          started_at?: string | null
          status?: string
        }
        Relationships: []
      }
      mq_model_stats: {
        Row: {
          failures: number
          id: string
          kind: string
          model: string
          provider_slug: string
          runs: number
          successes: number
          total_latency_ms: number
          updated_at: string
        }
        Insert: {
          failures?: number
          id?: string
          kind: string
          model: string
          provider_slug: string
          runs?: number
          successes?: number
          total_latency_ms?: number
          updated_at?: string
        }
        Update: {
          failures?: number
          id?: string
          kind?: string
          model?: string
          provider_slug?: string
          runs?: number
          successes?: number
          total_latency_ms?: number
          updated_at?: string
        }
        Relationships: []
      }
      mq_settings: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value?: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      mq_voices: {
        Row: {
          api_token: string | null
          created_at: string
          created_by: string | null
          description: string | null
          engine: string
          external_voice_id: string | null
          id: string
          language: string
          name: string
          provider: string
          sample_seconds: number | null
          sample_url: string
          status: string
        }
        Insert: {
          api_token?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          engine?: string
          external_voice_id?: string | null
          id?: string
          language?: string
          name: string
          provider?: string
          sample_seconds?: number | null
          sample_url?: string
          status?: string
        }
        Update: {
          api_token?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          engine?: string
          external_voice_id?: string | null
          id?: string
          language?: string
          name?: string
          provider?: string
          sample_seconds?: number | null
          sample_url?: string
          status?: string
        }
        Relationships: []
      }
      nexus_browsers: {
        Row: {
          created_at: string
          enabled: boolean
          engine: string
          id: string
          name: string
          slug: string
          updated_at: string
          user_agent: string | null
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          engine: string
          id?: string
          name: string
          slug: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          enabled?: boolean
          engine?: string
          id?: string
          name?: string
          slug?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      nexus_cache: {
        Row: {
          created_at: string
          expires_at: string | null
          key: string
          value: Json
        }
        Insert: {
          created_at?: string
          expires_at?: string | null
          key: string
          value: Json
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          key?: string
          value?: Json
        }
        Relationships: []
      }
      nexus_downloads: {
        Row: {
          bytes: number | null
          created_at: string
          filename: string | null
          id: string
          metadata: Json
          mission_id: string | null
          status: string
          updated_at: string
          url: string
        }
        Insert: {
          bytes?: number | null
          created_at?: string
          filename?: string | null
          id?: string
          metadata?: Json
          mission_id?: string | null
          status?: string
          updated_at?: string
          url: string
        }
        Update: {
          bytes?: number | null
          created_at?: string
          filename?: string | null
          id?: string
          metadata?: Json
          mission_id?: string | null
          status?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "nexus_downloads_mission_id_fkey"
            columns: ["mission_id"]
            isOneToOne: false
            referencedRelation: "nexus_missions"
            referencedColumns: ["id"]
          },
        ]
      }
      nexus_learning: {
        Row: {
          created_at: string
          duration_ms: number | null
          id: string
          mission_type: string | null
          notes: string | null
          quality: number | null
          success: boolean
          tool: string
        }
        Insert: {
          created_at?: string
          duration_ms?: number | null
          id?: string
          mission_type?: string | null
          notes?: string | null
          quality?: number | null
          success?: boolean
          tool: string
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          id?: string
          mission_type?: string | null
          notes?: string | null
          quality?: number | null
          success?: boolean
          tool?: string
        }
        Relationships: []
      }
      nexus_mission_steps: {
        Row: {
          created_at: string
          error: string | null
          finished_at: string | null
          id: string
          input: Json | null
          mission_id: string
          output: Json | null
          started_at: string | null
          status: string
          step_order: number
          tool: string | null
          type: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          input?: Json | null
          mission_id: string
          output?: Json | null
          started_at?: string | null
          status?: string
          step_order?: number
          tool?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          error?: string | null
          finished_at?: string | null
          id?: string
          input?: Json | null
          mission_id?: string
          output?: Json | null
          started_at?: string | null
          status?: string
          step_order?: number
          tool?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "nexus_mission_steps_mission_id_fkey"
            columns: ["mission_id"]
            isOneToOne: false
            referencedRelation: "nexus_missions"
            referencedColumns: ["id"]
          },
        ]
      }
      nexus_missions: {
        Row: {
          context: Json
          created_at: string
          created_by: string | null
          finished_at: string | null
          id: string
          objective: string
          plan: Json
          result: Json | null
          started_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          context?: Json
          created_at?: string
          created_by?: string | null
          finished_at?: string | null
          id?: string
          objective: string
          plan?: Json
          result?: Json | null
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          context?: Json
          created_at?: string
          created_by?: string | null
          finished_at?: string | null
          id?: string
          objective?: string
          plan?: Json
          result?: Json | null
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      nexus_plugins: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          manifest: Json
          name: string
          slug: string
          updated_at: string
          version: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          manifest?: Json
          name: string
          slug: string
          updated_at?: string
          version?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          manifest?: Json
          name?: string
          slug?: string
          updated_at?: string
          version?: string
        }
        Relationships: []
      }
      nexus_references: {
        Row: {
          created_at: string
          id: string
          metadata: Json
          mission_id: string | null
          source: string
          title: string | null
          url: string
        }
        Insert: {
          created_at?: string
          id?: string
          metadata?: Json
          mission_id?: string | null
          source: string
          title?: string | null
          url: string
        }
        Update: {
          created_at?: string
          id?: string
          metadata?: Json
          mission_id?: string | null
          source?: string
          title?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "nexus_references_mission_id_fkey"
            columns: ["mission_id"]
            isOneToOne: false
            referencedRelation: "nexus_missions"
            referencedColumns: ["id"]
          },
        ]
      }
      nexus_sessions: {
        Row: {
          cookies: Json | null
          created_at: string
          expires_at: string | null
          id: string
          last_used_at: string | null
          profile: string
          status: string
          storage: Json | null
          tool: string
          updated_at: string
        }
        Insert: {
          cookies?: Json | null
          created_at?: string
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          profile?: string
          status?: string
          storage?: Json | null
          tool: string
          updated_at?: string
        }
        Update: {
          cookies?: Json | null
          created_at?: string
          expires_at?: string | null
          id?: string
          last_used_at?: string | null
          profile?: string
          status?: string
          storage?: Json | null
          tool?: string
          updated_at?: string
        }
        Relationships: []
      }
      nexus_tools: {
        Row: {
          category: string
          config: Json
          created_at: string
          enabled: boolean
          id: string
          name: string
          plugin_id: string | null
          preferred_browser: string | null
          slug: string
          updated_at: string
        }
        Insert: {
          category?: string
          config?: Json
          created_at?: string
          enabled?: boolean
          id?: string
          name: string
          plugin_id?: string | null
          preferred_browser?: string | null
          slug: string
          updated_at?: string
        }
        Update: {
          category?: string
          config?: Json
          created_at?: string
          enabled?: boolean
          id?: string
          name?: string
          plugin_id?: string | null
          preferred_browser?: string | null
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      nexus_uploads: {
        Row: {
          bytes: number | null
          created_at: string
          filename: string | null
          id: string
          metadata: Json
          mission_id: string | null
          status: string
          target: string
          updated_at: string
        }
        Insert: {
          bytes?: number | null
          created_at?: string
          filename?: string | null
          id?: string
          metadata?: Json
          mission_id?: string | null
          status?: string
          target: string
          updated_at?: string
        }
        Update: {
          bytes?: number | null
          created_at?: string
          filename?: string | null
          id?: string
          metadata?: Json
          mission_id?: string | null
          status?: string
          target?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "nexus_uploads_mission_id_fkey"
            columns: ["mission_id"]
            isOneToOne: false
            referencedRelation: "nexus_missions"
            referencedColumns: ["id"]
          },
        ]
      }
      nexus_vision_observations: {
        Row: {
          class: string
          confidence: number
          created_at: string
          id: string
          metadata: Json
          mission_id: string | null
          screenshot_url: string | null
          url: string | null
        }
        Insert: {
          class: string
          confidence?: number
          created_at?: string
          id?: string
          metadata?: Json
          mission_id?: string | null
          screenshot_url?: string | null
          url?: string | null
        }
        Update: {
          class?: string
          confidence?: number
          created_at?: string
          id?: string
          metadata?: Json
          mission_id?: string | null
          screenshot_url?: string | null
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nexus_vision_observations_mission_id_fkey"
            columns: ["mission_id"]
            isOneToOne: false
            referencedRelation: "nexus_missions"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          id: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
        }
        Relationships: []
      }
      providers: {
        Row: {
          avg_response_ms: number
          base_url: string
          created_at: string
          default_model: string | null
          enabled: boolean
          error_count: number
          id: string
          last_error: string | null
          last_error_at: string | null
          last_used_at: string | null
          name: string
          notes: string | null
          queue_position: number
          request_count: number
          secret_name: string
          slug: string
          status: Database["public"]["Enums"]["provider_status"]
          success_count: number
          updated_at: string
        }
        Insert: {
          avg_response_ms?: number
          base_url: string
          created_at?: string
          default_model?: string | null
          enabled?: boolean
          error_count?: number
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          last_used_at?: string | null
          name: string
          notes?: string | null
          queue_position?: number
          request_count?: number
          secret_name: string
          slug: string
          status?: Database["public"]["Enums"]["provider_status"]
          success_count?: number
          updated_at?: string
        }
        Update: {
          avg_response_ms?: number
          base_url?: string
          created_at?: string
          default_model?: string | null
          enabled?: boolean
          error_count?: number
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          last_used_at?: string | null
          name?: string
          notes?: string | null
          queue_position?: number
          request_count?: number
          secret_name?: string
          slug?: string
          status?: Database["public"]["Enums"]["provider_status"]
          success_count?: number
          updated_at?: string
        }
        Relationships: []
      }
      request_logs: {
        Row: {
          caller: string | null
          error: string | null
          est_tokens: number | null
          http_status: number | null
          id: string
          latency_ms: number | null
          model: string | null
          provider_id: string | null
          provider_slug: string | null
          queue: string | null
          status: string | null
          success: boolean
          switch_reason: string | null
          ts: string
        }
        Insert: {
          caller?: string | null
          error?: string | null
          est_tokens?: number | null
          http_status?: number | null
          id?: string
          latency_ms?: number | null
          model?: string | null
          provider_id?: string | null
          provider_slug?: string | null
          queue?: string | null
          status?: string | null
          success?: boolean
          switch_reason?: string | null
          ts?: string
        }
        Update: {
          caller?: string | null
          error?: string | null
          est_tokens?: number | null
          http_status?: number | null
          id?: string
          latency_ms?: number | null
          model?: string | null
          provider_id?: string | null
          provider_slug?: string | null
          queue?: string | null
          status?: string | null
          success?: boolean
          switch_reason?: string | null
          ts?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_logs_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value?: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      sr_cache: {
        Row: {
          created_at: string
          decision: Json
          expires_at: string | null
          hits: number
          key: string
          task_kind: string
        }
        Insert: {
          created_at?: string
          decision: Json
          expires_at?: string | null
          hits?: number
          key: string
          task_kind: string
        }
        Update: {
          created_at?: string
          decision?: Json
          expires_at?: string | null
          hits?: number
          key?: string
          task_kind?: string
        }
        Relationships: []
      }
      sr_jobs: {
        Row: {
          attempts: number
          cached: boolean
          created_at: string
          created_by: string | null
          error: string | null
          est_tokens: number | null
          fallbacks: number
          finished_at: string | null
          id: string
          latency_ms: number | null
          model: string | null
          prompt: string
          provider_slug: string | null
          quality: number | null
          result: string | null
          source: string
          started_at: string | null
          status: string
          task_kind: string
          task_size: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          cached?: boolean
          created_at?: string
          created_by?: string | null
          error?: string | null
          est_tokens?: number | null
          fallbacks?: number
          finished_at?: string | null
          id?: string
          latency_ms?: number | null
          model?: string | null
          prompt: string
          provider_slug?: string | null
          quality?: number | null
          result?: string | null
          source?: string
          started_at?: string | null
          status?: string
          task_kind?: string
          task_size?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          cached?: boolean
          created_at?: string
          created_by?: string | null
          error?: string | null
          est_tokens?: number | null
          fallbacks?: number
          finished_at?: string | null
          id?: string
          latency_ms?: number | null
          model?: string | null
          prompt?: string
          provider_slug?: string | null
          quality?: number | null
          result?: string | null
          source?: string
          started_at?: string | null
          status?: string
          task_kind?: string
          task_size?: string
          updated_at?: string
        }
        Relationships: []
      }
      sr_model_stats: {
        Row: {
          avg_quality: number
          created_at: string
          failures: number
          fallbacks: number
          id: string
          last_used_at: string | null
          model: string
          provider_slug: string
          runs: number
          successes: number
          task_kind: string
          total_latency_ms: number
          total_tokens: number
          updated_at: string
        }
        Insert: {
          avg_quality?: number
          created_at?: string
          failures?: number
          fallbacks?: number
          id?: string
          last_used_at?: string | null
          model: string
          provider_slug: string
          runs?: number
          successes?: number
          task_kind?: string
          total_latency_ms?: number
          total_tokens?: number
          updated_at?: string
        }
        Update: {
          avg_quality?: number
          created_at?: string
          failures?: number
          fallbacks?: number
          id?: string
          last_used_at?: string | null
          model?: string
          provider_slug?: string
          runs?: number
          successes?: number
          task_kind?: string
          total_latency_ms?: number
          total_tokens?: number
          updated_at?: string
        }
        Relationships: []
      }
      sr_settings: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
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
      [_ in never]: never
    }
    Functions: {
      executor_is_member: { Args: { _company: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
      bolt_action_kind:
        | "create_file"
        | "replace_file"
        | "delete_file"
        | "create_folder"
        | "move_file"
        | "run_command"
        | "install_package"
        | "run_build"
        | "run_preview"
        | "run_tests"
        | "commit_git"
        | "push_git"
        | "pull_git"
        | "deploy_project"
        | "custom"
      bolt_action_status:
        | "queued"
        | "dispatching"
        | "running"
        | "succeeded"
        | "failed"
        | "cancelled"
        | "awaiting_runner"
      bolt_project_status: "draft" | "active" | "archived" | "error"
      bolt_runner_status: "offline" | "online" | "error" | "unknown"
      provider_status: "active" | "no_credit" | "error" | "disabled" | "testing"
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
      app_role: ["admin", "user"],
      bolt_action_kind: [
        "create_file",
        "replace_file",
        "delete_file",
        "create_folder",
        "move_file",
        "run_command",
        "install_package",
        "run_build",
        "run_preview",
        "run_tests",
        "commit_git",
        "push_git",
        "pull_git",
        "deploy_project",
        "custom",
      ],
      bolt_action_status: [
        "queued",
        "dispatching",
        "running",
        "succeeded",
        "failed",
        "cancelled",
        "awaiting_runner",
      ],
      bolt_project_status: ["draft", "active", "archived", "error"],
      bolt_runner_status: ["offline", "online", "error", "unknown"],
      provider_status: ["active", "no_credit", "error", "disabled", "testing"],
    },
  },
} as const
