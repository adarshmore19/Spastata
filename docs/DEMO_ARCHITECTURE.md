# Spastata Public Demo Architecture

## Overview

Spastata's Public Demo Experience enables visitors, hackathon judges, and prospective users to explore **Freelancer**, **Agency**, and **Client Portal** workflows without creating an account, without exposing real user workspaces, and without shipping admin or Supabase credentials to browser code.

## Fictional Demo Personas (`rules/demoFixtures.ts`)

| Persona Key  | Badge Label     | Fictional Identity | Demo User UUID                         | Workspace Scenarios Covered                                                                                                                                                                                                     |
| ------------ | --------------- | ------------------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `freelancer` | Freelancer Demo | **Alex Morgan**    | `00000000-0000-4000-8000-000000000101` | 2 projects (`Harbor Roast Coffee` active, `Greenleaf Dental` draft): vague terms, offline/cloud sync contradiction, missing decisions, `v1 -> v2` brief versions, approved baseline, pending client reply, pending scope change |
| `agency`     | Agency Demo     | **Jordan Lee**     | `00000000-0000-4000-8000-000000000102` | 3 projects (`Northstar Retail` active, `Meridian Studio` completed, `Civic Docs` draft): approved baseline, `v1 -> v3` version comparison, pending scope drift proposals, PRD specification, client submission                  |
| `client`     | Client Demo     | **Taylor Smith**   | `00000000-0000-4000-8000-000000000103` | Shared interactive portal (`Oakridge Clinic — Patient Web Portal`) accessed via `demo-client-taylor-smith-v1` with confirmed quotes, unclear/contradiction warnings, clarification questions, and live answer submission        |

All names, client entities, requests, and briefs are strictly fictional demonstration data.

## Authentication & Isolation Model

### 1. Ephemeral Signed Demo Tokens (`api/_auth.ts`, `api/auth.ts`)

- Launching any demo persona calls `POST /api/auth` with `{ action: "start_demo", persona }` (rate-limited via `ANALYZE_RATE_LIMIT_RPM`).
- The server mints an HMAC-SHA256 bearer token (`demo.<base64url-payload>.<sig>`, 4-hour TTL) containing `{ sub, persona, jti, iat, exp }`.
- Signing secret resolution (`resolveDemoSigningSecret`):
  1. `DEMO_SESSION_SECRET` (recommended for production serverless consistency), else
  2. HMAC-SHA256 derivation from server-only `SUPABASE_SERVICE_ROLE_KEY`, else
  3. Process-local CSPRNG 256-bit key for zero-config local/CI execution.
- Frontend stores the active demo token solely in `window.sessionStorage` (`spastata.demo.session`) and clears it immediately on **Exit Demo**, real Supabase login, logout, or session expiration (`401`).

### 2. Concurrent Visitor Sandboxes (`api/_demoStore.ts`)

- When `resolveWorkspaceContext()` (`api/_workspaceStore.ts`) authenticates a `demo.` bearer token, it resolves an isolated `InMemoryWorkspaceStore` keyed by `jti` (`getOrCreateDemoWorkspaceStore`), bounded at 250 active sessions with 4-hour TTL pruning.
- Visitor A's temporary projects, analyses, or resets (`POST /api/auth { action: "reset_demo" }`) never affect Visitor B's sandbox and never touch production PostgreSQL data.
- `InMemoryWorkspaceStore.listProjects` and `assertAccess` strictly require `Boolean(project.isDemo) === callerIsDemo`, preventing cross-access between demo and real accounts even if placed inside the same store instance.

### 3. Server-Side Destructive Protections (`403 DEMO_RESTRICTED`)

Destructive and security-sensitive actions are blocked on the server (never only in frontend UI):

- `PATCH /api/auth` — blocks demo profile / credential modifications (`403 DEMO_RESTRICTED`).
- `DELETE /api/auth` — blocks deleting shared public demo accounts (`403 DEMO_RESTRICTED`).
- `DELETE /api/projects` — blocks deleting projects in demo mode (`403 DEMO_RESTRICTED`).
- `DELETE /api/analyses` — blocks deleting saved analyses in demo mode (`403 DEMO_RESTRICTED`).
- `POST /api/integrations` — blocks `connect`, `revoke`, `push_stories`, `sync_statuses`, and `notify_slack` (`403 DEMO_RESTRICTED`).

### 4. Database Schema & PostgreSQL RLS Isolation (`supabase/migrations/0008_demo_isolation.sql`)

For persistent PostgreSQL environments, migration `0008_demo_isolation.sql`:

- Adds `is_demo boolean not null default false` to `public.profiles` and `public.projects`.
- Updates `public.is_project_member` and `public.can_edit_project` to enforce `p.is_demo = coalesce(actor.is_demo, false)`.
- Restricts `profiles_update_own`, `projects_insert_owner`, and `projects_delete_owner` RLS policies so demo identities (`is_demo = true`) cannot modify profile rows, insert non-demo projects, or delete seeded demo projects.

## Database Seeding & Reset (`scripts/seed-demo.ts`)

```bash
# Idempotently seed/upsert demo personas & deterministic is_demo = true projects into Supabase
npm run seed:demo

# Delete ONLY is_demo = true demo rows belonging to demo personas and re-seed cleanly
npm run reset:demo
```

When `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is unset, `runDemoDatabaseSeedOrReset()` exits gracefully (`skipped: true`) and reports that ephemeral API demo mode remains active.

## Environment Variables

| Variable              | Required?           | Purpose                                                                                                    |
| --------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------- |
| `DEMO_SESSION_SECRET` | Recommended in prod | Minimum 16-character server-only secret used to sign & verify `demo.` tokens across serverless invocations |

Never prefix demo secrets or `SUPABASE_SERVICE_ROLE_KEY` with `VITE_`.

## Known Limitations

- **Vercel multi-instance ephemeral state:** Ephemeral visitor edits inside Freelancer and Agency sandboxes live in per-instance memory (`api/_demoStore.ts`). If a serverless cold start or instance switch occurs mid-session without shared storage, `getOrCreateDemoWorkspaceStore` deterministically re-hydrates the canonical seeded fixtures rather than persisting visitor edits across containers.
- **Client Demo shared portal sandbox:** Public client portal requests targeting `demo-client-taylor-smith-v1` operate against an isolated per-instance demo portal store (`getDemoClientPortalStore`) rather than per-visitor client tokens; clicking **Reset Demo** restores the canonical Oakridge Clinic portal state.
