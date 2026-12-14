-- P7 Public Demo Experience: Database & RLS Demo-to-Production Isolation
-- Marks demo identities and demo projects explicitly with `is_demo = true`
-- and enforces strict RLS separation from normal user records (`is_demo = false`).

alter table public.profiles
  add column if not exists is_demo boolean not null default false;

alter table public.projects
  add column if not exists is_demo boolean not null default false;

create index if not exists idx_profiles_is_demo on public.profiles (is_demo);
create index if not exists idx_projects_is_demo on public.projects (is_demo);

-- Replace member helpers so demo users can ONLY touch is_demo = true projects
-- and registered non-demo users ONLY see non-demo projects.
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
    left join public.profiles actor on actor.id = auth.uid()
    where p.id = target_project
      and p.is_demo = coalesce(actor.is_demo, false)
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
    left join public.profiles actor on actor.id = auth.uid()
    where p.id = target_project
      and p.is_demo = coalesce(actor.is_demo, false)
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

-- Demo profiles cannot modify security settings or delete their own profile row directly via RLS
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update
  using (id = auth.uid() and is_demo = false)
  with check (id = auth.uid() and is_demo = false);

-- Prevent demo accounts from inserting non-demo projects or deleting seeded demo projects
drop policy if exists "projects_insert_owner" on public.projects;
create policy "projects_insert_owner" on public.projects
  for insert
  with check (
    owner_id = auth.uid()
    and is_demo = coalesce((select pr.is_demo from public.profiles pr where pr.id = auth.uid()), false)
  );

drop policy if exists "projects_delete_owner" on public.projects;
create policy "projects_delete_owner" on public.projects
  for delete
  using (owner_id = auth.uid() and is_demo = false);

