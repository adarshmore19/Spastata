-- Rollback for 0001_p1_core_schema.sql

drop trigger if exists prevent_activity_event_update on public.activity_events;
drop function if exists public.prevent_activity_event_mutation();

drop trigger if exists prevent_brief_version_update on public.brief_versions;
drop function if exists public.prevent_brief_version_mutation();

drop trigger if exists on_project_created_add_owner on public.projects;
drop function if exists public.handle_new_project_owner();

drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();

drop table if exists public.activity_events;
drop table if exists public.approval_records;
drop table if exists public.client_responses;
drop table if exists public.share_links;
drop table if exists public.client_questions;
drop table if exists public.brief_versions;
drop table if exists public.contradiction_findings;
drop table if exists public.requirements;
drop table if exists public.analyses;
drop table if exists public.project_members;
drop table if exists public.projects;
drop table if exists public.profiles;

