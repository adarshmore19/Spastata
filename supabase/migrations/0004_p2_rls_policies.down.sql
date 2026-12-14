-- Reversible rollback for 0004_p2_rls_policies.sql

drop policy if exists "scope_dep_snapshots_editor_insert" on public.scope_dependency_snapshots;
drop policy if exists "scope_dep_snapshots_member_read" on public.scope_dependency_snapshots;
drop policy if exists "scope_impacts_editor_write" on public.scope_change_impacts;
drop policy if exists "scope_impacts_member_read" on public.scope_change_impacts;
drop policy if exists "scope_proposals_editor_write" on public.scope_change_proposals;
drop policy if exists "scope_proposals_member_read" on public.scope_change_proposals;
drop policy if exists "scope_baseline_reqs_editor_insert" on public.scope_baseline_requirements;
drop policy if exists "scope_baseline_reqs_member_read" on public.scope_baseline_requirements;
drop policy if exists "scope_baselines_editor_update" on public.scope_baselines;
drop policy if exists "scope_baselines_editor_insert" on public.scope_baselines;
drop policy if exists "scope_baselines_member_read" on public.scope_baselines;

alter table public.scope_dependency_snapshots disable row level security;
alter table public.scope_change_impacts disable row level security;
alter table public.scope_change_proposals disable row level security;
alter table public.scope_baseline_requirements disable row level security;
alter table public.scope_baselines disable row level security;

