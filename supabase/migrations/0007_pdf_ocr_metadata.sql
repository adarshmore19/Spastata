-- Additive PDF OCR metadata storage for scanned and hybrid document versions

alter table public.project_document_versions
  add column if not exists extraction_metadata jsonb;

