Boite d'Archive - MVP Workspace
===============================

Current date baseline: 2026-02-07
Target launch window: Ramadan 2026 (dashboard currently tracks 2026-02-19)

What is implemented in this repo now
------------------------------------
- Web prototype page: `web/index.html` (case_01 cinematic dossier)
- Dashboard page: `web/dashboard.html`
- Supabase MVP backend scaffold:
  - SQL migration: `supabase/migrations/20260207101500_init_core.sql`
  - Edge Function: `supabase/functions/submit_case/index.ts`
  - Edge Function: `supabase/functions/get_case_public/index.ts`
  - Edge Function: `supabase/functions/reveal_scheduler/index.ts`
  - Shared utilities: `supabase/functions/_shared/*.ts`
- Content pipeline docs and templates in `game/pipeline/`
- Structured case content example in `game/cases/`

Quick start
-----------
0. Install tooling:
   - `npm i -g deno`
   - verify with `deno.cmd --version`
   - use Supabase CLI via `npx supabase@latest`
1. Create a Supabase project.
2. Execute `supabase/migrations/20260207101500_init_core.sql`.
3. Deploy functions:
   - `npx supabase@latest functions deploy submit_case`
   - `npx supabase@latest functions deploy get_case_public`
   - `npx supabase@latest functions deploy reveal_scheduler`
4. Configure function secrets:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `HASH_SALT`
   - `SCHEDULER_SECRET`
5. Set `web/runtime-config.js`:
   - `supabaseUrl`
   - `supabaseAnonKey`
6. Open `web/index.html` and validate submit flow:
   - With runtime config: remote sync enabled
   - Without runtime config: local-only fallback

MVP delivery focus
------------------
- Keep single source of truth in Postgres for case status + reveals.
- Keep frontend playable offline with local storage fallback.
- Keep all case content fictional and logic-verifiable before publish.
