-- Spastata P2 Row Level Security Policies
-- Enforces strict per-project membership and editor authorization across all P2 tables.

alter table public.scope_baselines enable row level security;
alter table public.scope_baseline_requirements enable row level security;
alter table public.scope_change_proposals enable row level security;
alter table public.scope_change_impacts enable row level security;
alter table public.scope_dependency_snapshots enable row level security;

-- Scope Baselines
create policy "scope_baselines_member_read" on public.scope_baselines
  for select using (public.is_project_member(project_id));
create policy "scope_baselines_editor_insert" on public.scope_baselines
  for insert with check (public.can_edit_project(project_id));
create policy "scope_baselines_editor_update" on public.scope_baselines
  for update using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

-- Baseline Requirements (insert + select only)
create policy "scope_baseline_reqs_member_read" on public.scope_baseline_requirements
  for select using (public.is_project_member(project_id));
create policy "scope_baseline_reqs_editor_insert" on public.scope_baseline_requirements
  for insert with check (public.can_edit_project(project_id));

-- Scope Change Proposals
create policy "scope_proposals_member_read" on public.scope_change_proposals
  for select using (public.is_project_member(project_id));
create policy "scope_proposals_editor_write" on public.scope_change_proposals
  for all using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

-- Scope Change Impacts
create policy "scope_impacts_member_read" on public.scope_change_impacts
  for select using (public.is_project_member(project_id));
create policy "scope_impacts_editor_write" on public.scope_change_impacts
  for all using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

-- Scope Dependency Snapshots
create policy "scope_dep_snapshots_member_read" on public.scope_dependency_snapshots
  for select using (public.is_project_member(project_id));
create policy "scope_dep_snapshots_editor_insert" on public.scope_dependency_snapshots
  for insert with check (public.can_edit_project(project_id));

