-- Rollback P7 Demo Isolation Migration

drop policy if exists "projects_delete_owner" on public.projects;
create policy "projects_delete_owner" on public.projects
  for delete using (owner_id = auth.uid());

drop policy if exists "projects_insert_owner" on public.projects;
create policy "projects_insert_owner" on public.projects
  for insert with check (owner_id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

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

drop index if exists idx_projects_is_demo;
drop index if exists idx_profiles_is_demo;

alter table public.projects drop column if exists is_demo;
alter table public.profiles drop column if exists is_demo;

