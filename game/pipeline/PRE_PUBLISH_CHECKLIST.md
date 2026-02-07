# Pre-Publish Checklist

## Story safety and policy
- [ ] 100% fictional entities and events
- [ ] No sexual crimes
- [ ] No real political figures
- [ ] No real accusations or identifiable real people

## Logic quality
- [ ] Culprit inferable from published clues only
- [ ] At least two independent clues support final answer
- [ ] Each non-culprit can be eliminated by explicit logic
- [ ] No twist that depends on hidden/off-screen facts

## UX readiness
- [ ] Suspect and clue codes match submission form values
- [ ] Reasoning prompt encourages structured argument
- [ ] Countdown dates verified in `Africa/Tunis`
- [ ] Mobile pass: reading + form + submit on small screen

## Backend readiness
- [ ] Case row exists with correct `slug` and `status`
- [ ] Suspects and clues inserted with stable codes
- [ ] Reveal text preloaded in `case_reveals`
- [ ] Scheduler cron active and tested

## QA
- [ ] Dry-run successful submission to backend
- [ ] Rate limit verified (429 works)
- [ ] Blocklist/moderation flag path verified
- [ ] Reveal state transition verified on staging timestamps

