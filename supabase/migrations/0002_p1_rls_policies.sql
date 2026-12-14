-- Spastata P1 Row Level Security Policies
-- Enforces strict per-owner / project-member isolation across all tables.

alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.project_members enable row level security;
alter table public.analyses enable row level security;
alter table public.requirements enable row level security;
alter table public.contradiction_findings enable row level security;
alter table public.brief_versions enable row level security;
alter table public.client_questions enable row level security;
alter table public.share_links enable row level security;
alter table public.client_responses enable row level security;
alter table public.approval_records enable row level security;
alter table public.activity_events enable row level security;

create or replace function public.is_project_member(target_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = target_project
      and (
        p.owner_id = auth.uid()
        or exists (
          select 1 from public.project_members m
          where m.project_id = target_project and m.user_id = auth.uid()
        )
      )
  );
$$;

create or replace function public.can_edit_project(target_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.projects p
    where p.id = target_project
      and (
        p.owner_id = auth.uid()
        or exists (
          select 1 from public.project_members m
          where m.project_id = target_project
            and m.user_id = auth.uid()
            and m.role in ('owner', 'editor')
        )
      )
  );
$$;

-- Profiles: users can view and edit only their own profile
create policy "profiles_select_own" on public.profiles
  for select using (id = auth.uid());
create policy "profiles_update_own" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

-- Projects
create policy "projects_select_member" on public.projects
  for select using (public.is_project_member(id));
create policy "projects_insert_owner" on public.projects
  for insert with check (owner_id = auth.uid());
create policy "projects_update_editor" on public.projects
  for update using (public.can_edit_project(id)) with check (public.can_edit_project(id));
create policy "projects_delete_owner" on public.projects
  for delete using (owner_id = auth.uid());

-- Project members
create policy "members_select" on public.project_members
  for select using (public.is_project_member(project_id));
create policy "members_manage_owner" on public.project_members
  for all using (
    exists (select 1 from public.projects p where p.id = project_id and p.owner_id = auth.uid())
  );

-- Analyses, Requirements, Contradictions, Client Questions
create policy "analyses_member_read" on public.analyses
  for select using (public.is_project_member(project_id));
create policy "analyses_editor_write" on public.analyses
  for all using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

create policy "requirements_member_read" on public.requirements
  for select using (public.is_project_member(project_id));
create policy "requirements_editor_write" on public.requirements
  for all using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

create policy "contradictions_member_read" on public.contradiction_findings
  for select using (public.is_project_member(project_id));
create policy "contradictions_editor_write" on public.contradiction_findings
  for all using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

create policy "questions_member_read" on public.client_questions
  for select using (public.is_project_member(project_id));
create policy "questions_editor_write" on public.client_questions
  for all using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

-- Brief Versions (immutable insert + select only)
create policy "brief_versions_member_read" on public.brief_versions
  for select using (public.is_project_member(project_id));
create policy "brief_versions_editor_insert" on public.brief_versions
  for insert with check (public.can_edit_project(project_id));

-- Share Links (owner/editor access; public portal goes through server API token hash lookup)
create policy "share_links_member_read" on public.share_links
  for select using (public.is_project_member(project_id));
create policy "share_links_editor_write" on public.share_links
  for all using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

-- Client Responses & Approval Records
create policy "client_responses_member_read" on public.client_responses
  for select using (public.is_project_member(project_id));
create policy "client_responses_editor_write" on public.client_responses
  for all using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

create policy "approval_records_member_read" on public.approval_records
  for select using (public.is_project_member(project_id));
create policy "approval_records_editor_insert" on public.approval_records
  for insert with check (public.can_edit_project(project_id));

-- Activity Events (append-only insert + select for project members)
create policy "activity_member_read" on public.activity_events
  for select using (public.is_project_member(project_id));
create policy "activity_editor_insert" on public.activity_events
  for insert with check (public.can_edit_project(project_id));

