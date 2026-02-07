# Supabase MVP Backend

This folder contains the first production scaffold for Boite d'Archive.

## Tooling requirements
- `deno` (for local function type-checking)
- `supabase` CLI (for local serve/deploy)

Windows install (PowerShell):

```powershell
npm i -g deno
```

Then verify:

```powershell
deno.cmd --version
npx supabase@latest --version
```

Notes:
- Global npm install for `supabase` CLI is not supported.
- If PowerShell blocks `deno` script shims, use `deno.cmd` explicitly.

## Included
- Core SQL schema and RLS policies
- Rate limiting and moderation support tables
- Reveal scheduling SQL function
- Edge Functions:
  - `submit_case`
  - `get_case_public`
  - `reveal_scheduler`
  - shared import map in `supabase/functions/deno.json`

## Setup
1. Create a Supabase project.
2. Run the SQL migration in `supabase/migrations/20260207101500_init_core.sql`.
3. Deploy functions:
   - `npx supabase@latest functions deploy submit_case`
   - `npx supabase@latest functions deploy get_case_public`
   - `npx supabase@latest functions deploy reveal_scheduler`
4. Set function secrets:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `HASH_SALT`
   - `SCHEDULER_SECRET` (for `reveal_scheduler`)
5. Create a cron schedule that triggers `reveal_scheduler` every minute.

## Local function checks

```powershell
cd supabase/functions
deno.cmd task check
```

## Cron Request Example

```bash
curl -X POST \
  "$SUPABASE_URL/functions/v1/reveal_scheduler" \
  -H "x-scheduler-key: $SCHEDULER_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"runAt":"2026-02-07T18:00:00Z"}'
```
