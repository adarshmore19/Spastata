-- Spastata P1 Core Relational Schema
-- Uses Supabase Auth (auth.users) for identity; never stores plaintext passwords or raw share tokens.

create extension if not exists pgcrypto;

-- 1. User Profiles (1:1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Projects (Owned workspace containers)
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  description text not null default '',
  project_type text not null check (project_type in ('website', 'app', 'design', 'content', 'other')),
  client_name text,
  status text not null default 'draft' check (status in ('draft', 'active', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Project Members (Supports future multi-member collaboration + explicit role checks)
create table if not exists public.project_members (
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  joined_at timestamptz not null default now(),
  primary key (project_id, user_id)
);

-- 4. Persistent Analyses (Preserves original_text verbatim alongside P0 result snapshot)
create table if not exists public.analyses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  original_text text not null,
  project_type text not null check (project_type in ('website', 'app', 'design', 'content', 'other')),
  mode text not null check (mode in ('ai-assisted', 'rules-only')),
  review_level text not null check (review_level in ('full', 'rules_only')),
  result_payload jsonb not null,
  editable_brief jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Normalized Canonical Requirements (Preserves P0 REQ-XXX stable IDs & traceability)
create table if not exists public.requirements (
  pk uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references public.analyses(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  req_id text not null,
  category text not null,
  classification text not null check (classification in ('Confirmed', 'Unclear', 'Missing')),
  label text not null,
  source_quote text,
  explanation text not null,
  verification_status text not null check (verification_status in ('verified', 'unverified', 'rejected')),
  origin text not null default 'Rules' check (origin in ('Rules', 'AI', 'User')),
  approval_status text not null default 'Pending' check (approval_status in ('Pending', 'Approved', 'Rejected')),
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  source_document_id text not null default 'initial-request',
  source_span jsonb,
  dependencies jsonb not null default '[]'::jsonb,
  modification_history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (analysis_id, req_id)
);

-- 6. Normalized Contradiction Findings
create table if not exists public.contradiction_findings (
  pk uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references public.analyses(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  finding_id text not null,
  category text not null,
  severity text not null check (severity in ('critical', 'high', 'medium', 'low')),
  is_potential_risk boolean not null default false,
  first_statement text not null,
  second_statement text not null,
  first_quote text not null,
  second_quote text not null,
  explanation text not null,
  recommended_question text not null,
  resolution_status text not null default 'unresolved' check (resolution_status in ('unresolved', 'resolved', 'not_a_conflict')),
  decision_note text,
  decision_history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (analysis_id, finding_id)
);

-- 7. Immutable Brief Versions
create table if not exists public.brief_versions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  analysis_id uuid references public.analyses(id) on delete set null,
  parent_version_id uuid references public.brief_versions(id) on delete set null,
  version_number integer not null check (version_number > 0),
  author_id uuid not null references public.profiles(id) on delete cascade,
  author_name text not null,
  description text not null,
  change_summary text not null default '',
  approval_status text not null default 'draft' check (approval_status in ('draft', 'approved', 'superseded')),
  brief_snapshot jsonb not null,
  requirement_snapshot jsonb not null,
  missing_snapshot jsonb not null default '[]'::jsonb,
  conflict_snapshot jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (project_id, version_number)
);

-- 8. Client Questions
create table if not exists public.client_questions (
  id uuid primary key default gen_random_uuid(),
  analysis_id uuid not null references public.analyses(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  question_key text not null,
  question_text text not null,
  priority text not null check (priority in ('high', 'medium', 'low')),
  explanation text not null,
  related_item_id text,
  unique (analysis_id, question_key)
);

-- 9. Share Links (Stores ONLY SHA-256 hash of CSPRNG token)
create table if not exists public.share_links (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  analysis_id uuid references public.analyses(id) on delete set null,
  created_by uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Client review link',
  token_hash text not null unique,
  permissions jsonb not null default '{"readOnly": true, "answerQuestions": true, "approveRequirements": false}'::jsonb,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_accessed_at timestamptz,
  created_at timestamptz not null default now()
);

-- 10. Client Responses / Submissions (Unauthenticated client proposals awaiting owner approval)
create table if not exists public.client_responses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  analysis_id uuid references public.analyses(id) on delete set null,
  share_link_id uuid references public.share_links(id) on delete set null,
  responder_name text not null default 'Client',
  answers jsonb not null default '[]'::jsonb,
  additional_notes text not null default '',
  requirement_decisions jsonb not null default '[]'::jsonb,
  proposals jsonb not null default '[]'::jsonb,
  status text not null default 'pending_review' check (status in ('pending_review', 'partially_reviewed', 'completed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- 11. Approval Audit Records
create table if not exists public.approval_records (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  analysis_id uuid references public.analyses(id) on delete set null,
  client_response_id uuid references public.client_responses(id) on delete set null,
  target_type text not null check (target_type in ('requirement', 'reply_proposal', 'contradiction', 'brief_version')),
  target_id text not null,
  decision text not null check (decision in ('approved', 'rejected', 'not_a_conflict')),
  note text,
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz not null default now()
);

-- 12. Append-Only Project Activity Timeline (No raw sensitive prose stored)
create table if not exists public.activity_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  actor text not null,
  actor_id uuid references public.profiles(id) on delete set null,
  event_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_projects_owner_updated on public.projects (owner_id, updated_at desc);
create index if not exists idx_project_members_user on public.project_members (user_id);
create index if not exists idx_analyses_project_updated on public.analyses (project_id, updated_at desc);
create index if not exists idx_requirements_project on public.requirements (project_id, req_id);
create index if not exists idx_brief_versions_project_num on public.brief_versions (project_id, version_number desc);
create index if not exists idx_share_links_token_hash on public.share_links (token_hash);
create index if not exists idx_share_links_project on public.share_links (project_id, created_at desc);
create index if not exists idx_client_responses_project on public.client_responses (project_id, created_at desc);
create index if not exists idx_activity_events_project_time on public.activity_events (project_id, created_at desc);

-- Auto-create profile row upon Supabase user sign-up (Email/Password)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(
      nullif(new.raw_user_meta_data ->> 'display_name', ''),
      split_part(coalesce(new.email, 'User'), '@', 1)
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Automatically register owner inside project_members
create or replace function public.handle_new_project_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.project_members (project_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (project_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_project_created_add_owner on public.projects;
create trigger on_project_created_add_owner
  after insert on public.projects
  for each row execute procedure public.handle_new_project_owner();

-- Enforce brief_versions immutability at DB trigger level
create or replace function public.prevent_brief_version_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'brief_versions rows are immutable; create a new version instead.';
end;
$$;

drop trigger if exists prevent_brief_version_update on public.brief_versions;
create trigger prevent_brief_version_update
  before update on public.brief_versions
  for each row execute procedure public.prevent_brief_version_mutation();

-- Enforce append-only activity_events
create or replace function public.prevent_activity_event_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'activity_events is append-only.';
end;
$$;

drop trigger if exists prevent_activity_event_update on public.activity_events;
create trigger prevent_activity_event_update
  before update or delete on public.activity_events
  for each row execute procedure public.prevent_activity_event_mutation();

