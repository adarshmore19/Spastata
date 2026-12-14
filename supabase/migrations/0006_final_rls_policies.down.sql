-- Reversible rollback for 0006_final_rls_policies.sql

drop policy if exists "notifications_insert_own" on public.workspace_notifications;
drop policy if exists "notifications_update_own" on public.workspace_notifications;
drop policy if exists "notifications_select_own" on public.workspace_notifications;
drop policy if exists "issue_links_editor_write" on public.external_issue_links;
drop policy if exists "issue_links_member_read" on public.external_issue_links;
drop policy if exists "integrations_editor_write" on public.project_integrations;
drop policy if exists "integrations_member_read" on public.project_integrations;
drop policy if exists "doc_versions_editor_insert" on public.project_document_versions;
drop policy if exists "doc_versions_member_read" on public.project_document_versions;
drop policy if exists "docs_editor_write" on public.project_documents;
drop policy if exists "docs_member_read" on public.project_documents;
drop policy if exists "specs_editor_write" on public.project_specifications;
drop policy if exists "specs_member_read" on public.project_specifications;

alter table public.workspace_notifications disable row level security;
alter table public.external_issue_links disable row level security;
alter table public.project_integrations disable row level security;
alter table public.project_document_versions disable row level security;
alter table public.project_documents disable row level security;
alter table public.project_specifications disable row level security;

