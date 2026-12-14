-- Rollback for 0002_p1_rls_policies.sql

drop policy if exists "activity_editor_insert" on public.activity_events;
drop policy if exists "activity_member_read" on public.activity_events;
drop policy if exists "approval_records_editor_insert" on public.approval_records;
drop policy if exists "approval_records_member_read" on public.approval_records;
drop policy if exists "client_responses_editor_write" on public.client_responses;
drop policy if exists "client_responses_member_read" on public.client_responses;
drop policy if exists "share_links_editor_write" on public.share_links;
drop policy if exists "share_links_member_read" on public.share_links;
drop policy if exists "brief_versions_editor_insert" on public.brief_versions;
drop policy if exists "brief_versions_member_read" on public.brief_versions;
drop policy if exists "questions_editor_write" on public.client_questions;
drop policy if exists "questions_member_read" on public.client_questions;
drop policy if exists "contradictions_editor_write" on public.contradiction_findings;
drop policy if exists "contradictions_member_read" on public.contradiction_findings;
drop policy if exists "requirements_editor_write" on public.requirements;
drop policy if exists "requirements_member_read" on public.requirements;
drop policy if exists "analyses_editor_write" on public.analyses;
drop policy if exists "analyses_member_read" on public.analyses;
drop policy if exists "members_manage_owner" on public.project_members;
drop policy if exists "members_select" on public.project_members;
drop policy if exists "projects_delete_owner" on public.projects;
drop policy if exists "projects_update_editor" on public.projects;
drop policy if exists "projects_insert_owner" on public.projects;
drop policy if exists "projects_select_member" on public.projects;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "profiles_select_own" on public.profiles;

drop function if exists public.can_edit_project(uuid);
drop function if exists public.is_project_member(uuid);

