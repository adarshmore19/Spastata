-- Spastata Final Milestone Schema (P3 Specification Studio, P4 Document Intelligence, P5 Integrations, P6 Notifications)

-- 1. Project Specifications (Versioned editable PRD/SRS/Stories/etc.)
create table if not exists public.project_specifications (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  baseline_id uuid references public.scope_baselines(id) on delete set null,
  source_version_number integer,
  doc_type text not null check (doc_type in (
    'prd', 'srs', 'technical_spec', 'frd', 'user_stories',
    'acceptance_criteria', 'use_cases', 'fnfr', 'scope_statement',
    'sow', 'roadmap', 'qa_plan'
  )),
  title text not null,
  version_number integer not null default 1 check (version_number > 0),
  status text not null default 'draft' check (status in ('draft', 'approved')),
  sections jsonb not null default '[]'::jsonb,
  user_stories jsonb not null default '[]'::jsonb,
  missing_info_warnings jsonb not null default '[]'::jsonb,
  clarification_questions jsonb not null default '[]'::jsonb,
  revisions jsonb not null default '[]'::jsonb,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_specs_project
  on public.project_specifications (project_id, updated_at desc);

-- 2. Project Documents (Untrusted document parsing metadata & provenance; never served via public URLs)
create table if not exists public.project_documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  file_name text not null,
  sanitized_file_name text not null,
  format text not null check (format in ('pdf', 'docx', 'txt', 'markdown', 'eml', 'csv')),
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 10485760),
  current_version integer not null default 1 check (current_version > 0),
  analysis_summary jsonb,
  requirement_ids jsonb not null default '[]'::jsonb,
  contradictions_count integer not null default 0,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_project_documents_project
  on public.project_documents (project_id, updated_at desc);

-- 3. Document Versions (Stores extracted segments with page numbers/headings/email headers)
create table if not exists public.project_document_versions (
  pk uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.project_documents(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  version_number integer not null check (version_number > 0),
  file_name text not null,
  file_hash text not null,
  extracted_text text not null,
  segments jsonb not null default '[]'::jsonb,
  page_count integer,
  heading_count integer,
  email_meta jsonb,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  uploaded_at timestamptz not null default now(),
  unique (document_id, version_number)
);

-- 4. External Integrations (AES-256-GCM encrypted token stored server-only; revoked from client SELECT)
create table if not exists public.project_integrations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  provider text not null check (provider in ('github', 'jira', 'linear', 'slack')),
  status text not null default 'connected' check (status in ('connected', 'disconnected', 'error', 'pending_setup')),
  account_identity text not null,
  permission_scope jsonb not null default '[]'::jsonb,
  external_resource_id text not null,
  external_resource_label text,
  token_ciphertext text,
  sync_status text not null default 'idle' check (sync_status in ('idle', 'syncing', 'synced', 'error')),
  last_sync_at timestamptz,
  error_message text,
  notification_prefs jsonb,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, provider)
);

create index if not exists idx_project_integrations_project
  on public.project_integrations (project_id, provider);

-- 5. External Issue Links (Idempotent duplicate prevention per integration + story)
create table if not exists public.external_issue_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  integration_id uuid not null references public.project_integrations(id) on delete cascade,
  provider text not null check (provider in ('github', 'jira', 'linear')),
  source_story_id text,
  requirement_ids jsonb not null default '[]'::jsonb,
  external_issue_key text not null,
  external_issue_url text not null,
  title text not null,
  status text not null default 'open',
  priority text,
  synced_at timestamptz not null default now(),
  unique (integration_id, source_story_id)
);

create index if not exists idx_external_issue_links_project
  on public.external_issue_links (project_id, provider);

-- 6. In-App Notification Centre (Deduplicated per user via dedup_key)
create table if not exists public.workspace_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid references public.projects(id) on delete cascade,
  category text not null check (category in (
    'client_response', 'approval_request', 'scope_change',
    'document_analysis', 'integration_failure', 'integration_sync'
  )),
  title text not null,
  message text not null,
  read boolean not null default false,
  dedup_key text not null,
  created_at timestamptz not null default now(),
  unique (user_id, dedup_key)
);

create index if not exists idx_workspace_notifications_user_time
  on public.workspace_notifications (user_id, created_at desc);

