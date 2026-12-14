-- Reversible rollback for 0003_p2_scope_intelligence.sql

drop function if exists public.approve_scope_baseline_tx(uuid, uuid, uuid);
drop trigger if exists prevent_scope_baseline_req_update on public.scope_baseline_requirements;
drop function if exists public.prevent_scope_baseline_req_mutation();
drop trigger if exists guard_scope_baseline_immutability on public.scope_baselines;
drop function if exists public.prevent_scope_baseline_mutation();

drop table if exists public.scope_dependency_snapshots;
drop table if exists public.scope_change_impacts;
drop table if exists public.scope_change_proposals;
drop table if exists public.scope_baseline_requirements;
drop table if exists public.scope_baselines;

alter table public.approval_records
  drop constraint if exists approval_records_target_type_check;
alter table public.approval_records
  add constraint approval_records_target_type_check
  check (target_type in ('requirement', 'reply_proposal', 'contradiction', 'brief_version'));

alter table public.approval_records
  drop constraint if exists approval_records_decision_check;
alter table public.approval_records
  add constraint approval_records_decision_check
  check (decision in ('approved', 'rejected', 'not_a_conflict'));

