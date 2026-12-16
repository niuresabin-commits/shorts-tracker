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

## Day 2 (calendar 16 Dec) — goals, kinds of day, timer, quick-add
- Built: goals with weekly pace, kinds of day (normal / build / exam / out / rest / sick), the minimum-day floor, new streak rules, consistency score, the timer (start, pause, resume, finish, "started N minutes ago", "I stopped earlier") and the typed quick-add ("dev 3h", "gym 1h yesterday", "study 1-3pm").
- Tests: 38 passing in 4 time zones (UTC, London, New York, Sydney), including a 60-seed property test and a 3000-input fuzz of the quick-add parser.
- Bugs caught by tests before they ever reached the screen: (1) the old streak was computed as of launch day, which would show 0 for a paused streak, so it is now computed as of the last day the old tracker was used; (2) pausing a day could lower the streak, so paused days now count as kept when any goal time exists; (3) time that has not happened yet could be counted, so every span is clamped to "now"; (4) test data generated sessions in the future.
- Privacy: nothing outside daily/ changed; sp5* untouched; no network.
- Next: the Today screen.
- Hint if asked: "It knows what kind of day it is."

## Day 2 (continued) — first real screen
- Built the Today / Week / Log screens: plain white, system fonts, no outside requests. Timer, quick add, undo on everything, "I went today" for visit goals, kind-of-day picker, goal rows with weekly pace and what today needs.
- Two open tabs merge instead of overwriting each other; saves are debounced and flushed when the page hides.
- Tests: 42 passing in 4 time zones. UI test covers the whole flow, hostile category names (shown as text, never run), two tabs, and layouts from 320 to 1100 px (no sideways scroll).
- Fixed on the way: consistency score hidden until there are 7 days of history; a timer shorter than a second says "Too short to save" instead of "Saved 0m".
- Privacy audit so far: only dt1-* keys written; zero requests outside the page's own origin.
- Next: insights and the weekly review (what the app notices), then the ingest layer.

## Day 3–4 (calendar 16 Dec, continued) — what it notices, and what it finds for you
Research first (summary): correlation tools (Exist.io) say outright that a strong pattern with little data has low confidence and is not a cause; weekly-review practice says show few, actionable things and keep the tone kind. So: every claim carries its sample size, nothing is said below a month of data, and the wording is "tends to", never "because".
- Insights engine: pace forecast, strongest weekday, next-day effects (28+ ordinary days, |r|>=.45, 0.5h minimum difference), quiet-gap alerts that skip rest/sick days, auto weekly review (goals met, days kept, best day, change vs previous week, notes when days were not normal). Paused days never count as zero.
- Bug caught by tests: the next-day effect used a median split, which silently dropped yes/no patterns like "went to gym" (median = 1, nobody above it). Now splits on the average.
- Ingest layer: anything external only ever creates a SUGGESTION (Add / Change / Dismiss); it never writes time itself. Sources so far: a calendar file you pick (parsed on the device, 2 MB cap, only events whose title names a goal area, titles cut to 60 chars, recurring/all-day/cancelled skipped) and phone "arrived / left" links opened by an iPhone Shortcut (strict format, cleaned from the address bar, same link twice in a minute counts once, arrive+leave under 8h = a visit). Dismissed or accepted suggestions never come back; time you already logged is never double-counted.
- Tests: 60 in 4 time zones incl. a 2000-input calendar fuzz and an end-to-end browser test (phone link -> found-for-you -> change -> dismiss). Zero outside requests.
- Hint if asked: "It talks back with what it noticed."
