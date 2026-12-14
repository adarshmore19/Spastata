-- Spastata P2 Scope Intelligence Relational Schema
-- Reuses P0 requirements & P1 projects, brief_versions, analyses, client_responses, approval_records, and activity_events.

-- 1. Scope Baselines (Immutable once approved / rejected / superseded; at most 1 active approved baseline per project)
create table if not exists public.scope_baselines (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  source_version_id uuid not null references public.brief_versions(id) on delete cascade,
  source_version_number integer not null check (source_version_number > 0),
  name text not null,
  status text not null default 'draft' check (status in ('draft', 'pending_approval', 'approved', 'rejected', 'superseded')),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_by_name text not null,
  approved_at timestamptz,
  approved_by uuid references public.profiles(id) on delete set null,
  rejection_reason text,
  superseded_at timestamptz,
  superseded_by_baseline_id uuid references public.scope_baselines(id) on delete set null,
  unclear_requirements jsonb not null default '[]'::jsonb,
  unresolved_decisions jsonb not null default '[]'::jsonb,
  scope_inclusions jsonb not null default '[]'::jsonb,
  scope_exclusions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create unique index if not exists uniq_scope_baseline_active_approved
  on public.scope_baselines (project_id)
  where status = 'approved';

create index if not exists idx_scope_baselines_project
  on public.scope_baselines (project_id, created_at desc);

-- 2. Normalized Approved Baseline Requirements Snapshot
create table if not exists public.scope_baseline_requirements (
  pk uuid primary key default gen_random_uuid(),
  baseline_id uuid not null references public.scope_baselines(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  req_id text not null,
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  dependencies jsonb not null default '[]'::jsonb,
  requirement_snapshot jsonb not null,
  created_at timestamptz not null default now(),
  unique (baseline_id, req_id)
);

create index if not exists idx_scope_baseline_reqs_project
  on public.scope_baseline_requirements (baseline_id, req_id);

-- 3. Scope Change Proposals (Never silently mutate baseline)
create table if not exists public.scope_change_proposals (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  baseline_id uuid not null references public.scope_baselines(id) on delete cascade,
  source_type text not null check (source_type in ('client_message', 'client_portal', 'owner_addition', 'brief_update', 'requirement_proposal')),
  source_id text,
  source_label text,
  classification text not null check (classification in ('added', 'modified', 'removed', 'unchanged', 'potential_conflict', 'uncertain')),
  related_requirement_ids jsonb not null default '[]'::jsonb,
  original_requirement jsonb,
  proposed_requirement jsonb,
  evidence_quote text,
  verification_status text not null check (verification_status in ('verified', 'unverified', 'rejected')),
  confidence text not null check (confidence in ('high', 'medium', 'low')),
  explanation text not null,
  conflict_finding jsonb,
  review_status text not null default 'pending' check (review_status in ('pending', 'approved', 'rejected', 'needs_clarification')),
  review_note text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_scope_proposals_project
  on public.scope_change_proposals (project_id, baseline_id, created_at desc);

-- 4. Multi-Dimensional Change Impact Analysis
create table if not exists public.scope_change_impacts (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.scope_change_proposals(id) on delete cascade unique,
  project_id uuid not null references public.projects(id) on delete cascade,
  baseline_id uuid not null references public.scope_baselines(id) on delete cascade,
  overall_rating text not null check (overall_rating in ('low', 'medium', 'high', 'unknown')),
  dimensions jsonb not null default '[]'::jsonb,
  affected_requirement_ids jsonb not null default '[]'::jsonb,
  derived_technical_implications jsonb not null default '[]'::jsonb,
  suggested_considerations jsonb not null default '[]'::jsonb,
  unresolved_decisions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_scope_impacts_project
  on public.scope_change_impacts (project_id, baseline_id);

-- 5. Dependency Impact Snapshots
create table if not exists public.scope_dependency_snapshots (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  baseline_id uuid references public.scope_baselines(id) on delete set null,
  nodes jsonb not null default '[]'::jsonb,
  edges jsonb not null default '[]'::jsonb,
  affected_requirement_ids jsonb not null default '[]'::jsonb,
  broken_dependency_ids jsonb not null default '[]'::jsonb,
  unresolved_dependency_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_scope_dep_snapshots_project
  on public.scope_dependency_snapshots (project_id, created_at desc);

-- 6. Extend existing P1 approval_records constraints cleanly for P2 targets & decisions
alter table public.approval_records
  drop constraint if exists approval_records_target_type_check;
alter table public.approval_records
  add constraint approval_records_target_type_check
  check (target_type in ('requirement', 'reply_proposal', 'contradiction', 'brief_version', 'scope_baseline', 'scope_proposal'));

alter table public.approval_records
  drop constraint if exists approval_records_decision_check;
alter table public.approval_records
  add constraint approval_records_decision_check
  check (decision in ('approved', 'rejected', 'not_a_conflict', 'needs_clarification'));

-- 7. Enforce scope_baselines immutability after approval/rejection/supersession
create or replace function public.prevent_scope_baseline_mutation()
returns trigger
language plpgsql
as $$
begin
  if old.status in ('rejected', 'superseded') then
    raise exception 'Scope baseline % is immutable once %.', old.id, old.status;
  end if;

  if old.status = 'approved' then
    -- Only allow atomic supersession marking while preserving all snapshot columns
    if new.status = 'superseded'
       and new.name = old.name
       and new.source_version_id = old.source_version_id
       and new.unclear_requirements = old.unclear_requirements
       and new.unresolved_decisions = old.unresolved_decisions
       and new.scope_inclusions = old.scope_inclusions
       and new.scope_exclusions = old.scope_exclusions then
      return new;
    end if;
    raise exception 'Approved scope baseline % is immutable; create and approve a new baseline instead.', old.id;
  end if;

  return new;
end;
$$;

drop trigger if exists guard_scope_baseline_immutability on public.scope_baselines;
create trigger guard_scope_baseline_immutability
  before update on public.scope_baselines
  for each row execute procedure public.prevent_scope_baseline_mutation();

-- Enforce immutability of normalized baseline requirements rows
create or replace function public.prevent_scope_baseline_req_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'scope_baseline_requirements rows are immutable.';
end;
$$;

drop trigger if exists prevent_scope_baseline_req_update on public.scope_baseline_requirements;
create trigger prevent_scope_baseline_req_update
  before update on public.scope_baseline_requirements
  for each row execute procedure public.prevent_scope_baseline_req_mutation();

-- 8. Transactional baseline approval RPC (supersedes prior active approved baseline atomically)
create or replace function public.approve_scope_baseline_tx(
  p_baseline_id uuid,
  p_project_id uuid,
  p_actor_id uuid
)
returns public.scope_baselines
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_updated public.scope_baselines;
begin
  update public.scope_baselines
    set status = 'superseded',
        superseded_at = v_now,
        superseded_by_baseline_id = p_baseline_id
  where project_id = p_project_id
    and status = 'approved'
    and id <> p_baseline_id;

  update public.scope_baselines
    set status = 'approved',
        approved_at = v_now,
        approved_by = p_actor_id
  where id = p_baseline_id
    and project_id = p_project_id
    and status in ('draft', 'pending_approval')
  returning * into v_updated;

  if v_updated.id is null then
    raise exception 'Baseline % is missing or not eligible for approval.', p_baseline_id;
  end if;

  return v_updated;
end;
$$;

