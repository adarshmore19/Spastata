-- Spastata Final Milestone Row Level Security Policies
-- Enforces strict project membership & prevents credential exposure to browser clients.

alter table public.project_specifications enable row level security;
alter table public.project_documents enable row level security;
alter table public.project_document_versions enable row level security;
alter table public.project_integrations enable row level security;
alter table public.external_issue_links enable row level security;
alter table public.workspace_notifications enable row level security;

-- Specifications
create policy "specs_member_read" on public.project_specifications
  for select using (public.is_project_member(project_id));
create policy "specs_editor_write" on public.project_specifications
  for all using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

-- Documents & Versions
create policy "docs_member_read" on public.project_documents
  for select using (public.is_project_member(project_id));
create policy "docs_editor_write" on public.project_documents
  for all using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

create policy "doc_versions_member_read" on public.project_document_versions
  for select using (public.is_project_member(project_id));
create policy "doc_versions_editor_insert" on public.project_document_versions
  for insert with check (public.can_edit_project(project_id));

-- Integrations (Server service_role handles tokens; revoke token_ciphertext column from client roles)
revoke select (token_ciphertext) on public.project_integrations from authenticated, anon;

create policy "integrations_member_read" on public.project_integrations
  for select using (public.is_project_member(project_id));
create policy "integrations_editor_write" on public.project_integrations
  for all using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

-- Linked External Issues
create policy "issue_links_member_read" on public.external_issue_links
  for select using (public.is_project_member(project_id));
create policy "issue_links_editor_write" on public.external_issue_links
  for all using (public.can_edit_project(project_id)) with check (public.can_edit_project(project_id));

-- Workspace Notifications (Strictly own user)
create policy "notifications_select_own" on public.workspace_notifications
  for select using (user_id = auth.uid());
create policy "notifications_update_own" on public.workspace_notifications
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications_insert_own" on public.workspace_notifications
  for insert with check (user_id = auth.uid());

