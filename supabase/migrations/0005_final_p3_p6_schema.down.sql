-- Reversible rollback for 0005_final_p3_p6_schema.sql

drop table if exists public.workspace_notifications;
drop table if exists public.external_issue_links;
drop table if exists public.project_integrations;
drop table if exists public.project_document_versions;
drop table if exists public.project_documents;
drop table if exists public.project_specifications;

