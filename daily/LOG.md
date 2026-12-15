# Build log (newest last)

## Day 1, 15 Dec: research and plan
Researched: forgiving habit scores (Loop), daily readiness-driven targets (Oura/Whoop), automatic correlations (Exist), local-first / event-sourced sync, minimum-viable-day design, ActivityWatch, iOS Shortcuts automations, Claude Code hooks, Supabase free-tier limits, privacy-by-design.
Decisions: see PLAN.md. Open items needing the owner (ask only when needed, one at a time): Mac helper install window (Day 6), permission for any private source.
Hints to give when asked (one per day, never the full design):
- D1: "It stops being a checklist."
- D2: "Everything you do becomes a record that can't be overwritten."
- D3: "It knows what kind of day it is."
- D4: "It talks back with what it noticed."
- D5: "Your phone and Mac start doing the logging."
- D6: "Forgetting the timer stops mattering."
- D7: "Locked down tighter than anything you've used."

## Day 1 (continued, 15 Dec): foundation done early
Built `core/`: event log (merge = union, tombstones, convergence proven on random 3-device histories), `legacy-engine.js` (the old grading rules copied verbatim), `legacy-import.js` (read-only import), `store.js` (own `dt1-*` keys; first-launch import; streak pause for the unused gap), `derive.js` (per-day seconds by category/area).
Proofs (all green in UTC, London, New York, Sydney):
- old rules vs the real old app: 683 days x 14 fake histories identical (cnt, kept, full, rest, XP, seconds, per-category, streaks, level)
- import -> new totals identical to the old per-day per-category seconds (980 days)
- merge convergence (60 random histories), delete/edit sync, junk rejected
- boot: `sp5*` byte-for-byte unchanged and never written; zero requests outside the site; damaged/absent old data opens fine
Bug caught by tests: the old streak must be computed AS OF the last day the old tracker was used. Using the launch day would have shown 0 for a streak that was really paused. Fixed (`lastLegacyDay`).
Next (Day 2 on the calendar, can start early): goals + modes + floor, the plan engine, the Today screen, timer port, quick-add parser.
