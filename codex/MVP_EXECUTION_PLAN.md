# MVP Execution Plan (2026-02-07 baseline)

## Scope locked for Ramadan launch
- 3 cases in 1 box
- Submit flow with backend sync + local fallback
- Scheduled close/reveal state transitions
- Minimal moderation and anti-spam

## Implementation slices

### Slice A - Data and API (done in scaffold)
- [x] SQL schema for boxes/cases/clues/submissions/players
- [x] `submit_case` Edge Function
- [x] `get_case_public` Edge Function
- [x] `reveal_scheduler` Edge Function

### Slice B - Frontend integration (in progress)
- [x] Runtime config support for Supabase URL + anon key
- [x] API-first submit path with local fallback
- [ ] Replace hardcoded suspects/clues with `get_case_public` response
- [ ] Add locked/revealed UI states based on API status

### Slice C - Content operations
- [x] Structured case file template
- [x] Production workflow docs
- [x] Publish checklist
- [ ] Create case_02 and case_03 in same schema
- [ ] Run blind solve test for all three cases

### Slice D - Launch hardening
- [ ] Add CAPTCHA token verification in `submit_case`
- [ ] Add admin moderation query/view
- [ ] Run load smoke test with burst submission traffic
- [ ] Freeze and tag release candidate

## Immediate next commands (manual)
1. Apply SQL migration in Supabase SQL editor.
2. Deploy functions and set secrets.
3. Set `web/runtime-config.js` with Supabase values.
4. Validate submit path from `web/index.html`.

