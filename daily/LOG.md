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

## Day 5–6 (calendar 16 Dec, continued) — safety, sync engine, offline app, bug hunt
- Installable and offline: manifest ("Daily Tracker"), own icons, own service worker with its own cache name (`daily-tracker-v1`), scope = this folder only. Tested: works offline after the first visit and keeps data; only its own cache exists; every file the app imports is in the offline list.
- Encryption + sync engine (NOT switched on, NOT wired into the screens): passphrase -> PBKDF2-SHA-256 600k rounds -> AES-256-GCM, fresh IV per message, row name bound in as extra data. Server rows are `shard-0..15`, a plain random salt and one scrambled check row. Compare-and-set writes, retry on conflict, give-up message. Tested with a fake server, a REST stand-in, 3 devices x 300 random changes, tampered and swapped rows, junk events inside a valid blob, wrong passphrase. `supabase-daily.sql` is written but has NOT been run; turning sync on needs the user's go-ahead + running it.
- Bug hunt results: (1) a stray text "null" was being added under the tab bar on every screen redraw (replaceChildren(null)); fixed. (2) a full or blocked disk made saves fail silently; now a visible warning and recovery. (3) private-window browsers crashed the app; now it works in memory for the visit and says so. (4) unreadable saved data would have been overwritten by the next save; now a copy is kept aside first. Checked and fine: clock changes (6 zones), midnight rollover with a running timer, a 250-step random-clicking monkey over 9 seeds, hostile text, two tabs.
- Standing privacy audit (test): no web address and no network call anywhere in the app code except the sync module, sync not loaded by the screens, old tracker keys never written/removed/cleared, no cookies/analytics/location/camera.
- Tests: 89 in 4 time zones.
- Hint if asked: "Locked down tighter than anything you've used."
- Still needs the user: (a) OK + SQL to turn on sync, (b) explicit approval and an install window for the Mac helper.

## Scheduled check-in, Day 2 (16 Dec, 10:00)
- Day 2's goal (goals, kinds of day, pace, timer, screens) was already done and logged earlier today; the build is ahead of the calendar (Day 6 scope reached).
- Added today: forgotten-timer safety. A timer left running counts at most 12 hours until it is finished, and after 2 hours the screen says so and points to "I stopped earlier". Tested.
- Still waiting on the owner: sync go-ahead (+ SQL) and approval for the Mac helper. Nothing downloaded, nothing private touched.

## Mac helper prepared (16 Dec) — owner said "Yes, set it up" to preparing it
- NOT installed anywhere (this build runs in the cloud, not on the owner's Mac). Written, tested and documented in `daily/helper/`; the owner installs it themselves with one command when they want to, and can see what it records first with `dt-check.sh`.
- Design: built-in macOS tools only (`lsappinfo`, `ioreg`): no permission pop-ups, no admin password, no downloads. Records time | front app name | idle seconds, once a minute, to `~/.daily-tracker/samples.log` (30-day prune). No titles, URLs, files, screen or keystrokes. No network commands.
- Output goes through the app's existing "calendar file" door as suggestions, so there is no new permission in the app and nothing counts until the owner presses Add. Blocks: 10+ minutes, gaps under 3 minutes bridged, idle over 2 minutes ignored, unfinished block held back (so re-importing never duplicates).
- Tests (8): blocks/gaps/idle/unmapped/short, held-back open block, app names with spaces + Windows line endings in settings, exact UTC stamps on awkward dates (leap day, year end), stable output, end-to-end into the app's import, source scan (no network or snooping commands).
- Not tested (needs a Mac): the sampler and the launchd install. Said so in the README.

## Mac helper INSTALLED (16 Dec, ~17:00) — owner asked me to do it on their Mac
- Owner approved access in person (trust card), then I removed the 6 session-bound check-ins (owner OK'd) so the Mac could attach, attached only the Downloads folder, and copied the helper to `~/Downloads/daily-helper/`. All 6 files matched the tested originals byte for byte (SHA-256).
- Checked on the Mac before installing: `dt-check.sh` read the front app + idle seconds fine; the exporter ran correctly on macOS's own awk with made-up samples (one Coding block, UTC stamps right, Chrome and idle ignored). Test file deleted.
- Installed with `install.sh` (per-user launch agent, no admin, no downloads). Verified: loaded, exit code 0, one line per minute in `~/.daily-tracker/samples.log` (time|app|idle only). Remove with `sh ~/Downloads/daily-helper/uninstall.sh` (add `data` to delete samples).
- Nothing else on the Mac was read or changed. Default apps counted as development: Terminal, iTerm2, Cursor, VS Code, Xcode (edit `~/.daily-tracker/apps.conf`; the Claude app is not counted by default).
- Check-ins re-created as fresh-session routines (cloud environment "clipz-cloud research", 10:00 London, 17–22 Dec) because a computer cannot attach while session-bound reminders are pending. Routine ids: day3 trig_01G7tiSDTEHW1L5yoKQgJvKx, day4 trig_01WtM6JRnNwKrkrx4wJ36LLR, day5 trig_01SHNTfP6Jqruzc18zfSzWQa, day6 trig_01BhUGfSsa9AQCkfCzmXbi4T, day7 trig_015axDuBZhJ4CrRrkkFbZUjF, deadline trig_01THrG1DLnAo9EPnPHh6yNkj.

## Settings, backup, phone guide (16 Dec, evening)
- Added a Settings screen: weekly goals, daily minimum per kind of day, rename/add categories and set their area, download a backup file, restore a backup (restore only ADDS: an old backup can never erase newer work; junk files and junk records are refused). Old history keeps its meaning when categories are renamed.
- Caught by the random-clicking test: my own "long-running timer" hint put a stray text "null" on screen. Fixed + regression test. (The test earlier caught the same class of bug in the tab bar.)
- One unexplained single failure of the random-clicking test (London run, passed on 3 full re-runs and 12 extra seeds under heavy load). Not reproduced; keep an eye on it in the Day 7 hunt.
- `PHONE.md`: optional iPhone Shortcut recipe (arrive/leave link). Honest note in it: cannot be tested on an iPhone from here.
- Tests: 103 passing in 4 time zones.

## PREVIEW PUBLISHED (16 Dec, evening) — owner said "Yes, preview it"
- Published ONLY the app's runtime files (index.html, main.js, style.css, sw.js, manifest, icons, core/*.js) to `main` as commit a812f42, under `daily/`. Nothing outside `daily/` changed (checked: 0 files). Docs, tests, LOG, PLAN, helper scripts and SQL stay on the `daily-tracker` branch only, because the repo is public.
- Address: https://niuresabin-commits.github.io/shorts-tracker/daily/ (noindex). Could not be checked from the cloud session (host not allowed here); verified instead by loading the exact main checkout in a local browser: loads, no errors, no missing files.
- On first open in the Chrome where the old tracker's data lives, it imports once (read-only, never writes sp5*). The iPhone has separate storage, so move history by backup file (Settings -> Download backup, AirDrop, Settings -> Restore backup).
- Heads-up: do not use the old tracker's streak after the import snapshot; a re-import (merge) button is a possible next step.

## First look on the owner's real data (16 Dec, evening) — fixes made from their screenshots
- Owner opened the preview in Chrome: imported fine (streak 48, consistency 97, real sessions and categories showed). They like how it looks.
- Found from the screenshots: (1) Today said "streak 48 at risk" and expected a full day, but the owner wants the 48 frozen while the new tracker is tried; my pause ended at yesterday. Fixed: the pause now includes today and follows the calendar until the owner presses "Start counting from today" (Settings). While paused: header says "(paused)", status says "Paused", the streak is strictly held (work does not move it, missed days do not break it), and paused days expect nothing in this week's goals. After "Start counting" a missed day resets the streak as normal. A fresh install is never paused. (2) The week chart drew one huge black block; bars are slimmer now. (3) Old categories (Making Shorts, Clip hunting, Youtube...) clutter the timer; categories can now be hidden (history keeps its names; undo available).
- Tests: 106 in 4 time zones, including a browser test of the whole pause -> days pass -> resume -> missed day flow on imported data, with the old tracker's data confirmed byte-identical.

## Day 3 (17 Dec) — accessibility pass, "which apps?" tool, check-in problem
- New browser test `a11y.test.mjs`: every screen at phone width must have named buttons, tap targets big enough, readable text contrast, exactly one main heading, language + viewport set, and be fully reachable with the keyboard alone. It found the screens used plain boxes instead of headings; fixed (real h1/h2). Week bars slimmed again.
- Mac helper: new `dt-apps.sh` prints minutes per app (last 7 days, counts only, nothing written or sent). Installed on the Mac (SHA-256 matched the tested file).
- REAL-DATA FINDING: the owner's coding happens in the Claude app, which is not in `apps.conf`, so the exporter makes 0 coding blocks. NOT changed — waiting for the owner's yes before counting Claude (or Chrome) as development.
- PROBLEM: the fresh-session check-in routines run but cannot push to the repo (git proxy 403 — repo not authorised for those sessions). The Day 3 routine re-ran the tests (all passed) but its log commit was lost. Real work therefore happens in the live session when the owner writes; routines are only a safety net.
- Tests: 109 passing (UTC, London, New York, Sydney — see final run below).

## Claude app counted as development (17 Dec) — owner said "only count Claude"
- Added one line `Claude=dev` to `~/.daily-tracker/apps.conf` on the Mac (backup kept as `apps.conf.bak`). Chrome is NOT counted. Exporter now finds coding blocks from the real samples; saved as `~/Downloads/my-coding-blocks.ics` for the owner to pick in the app (suggestions only, nothing is added without a tap).

## No more clicking Add / picking files (17 Dec, afternoon) — owner's request
- Owner: "I don't want to keep clicking Add, and I don't want to keep dragging the file in (what if I pick the wrong file?)".
- Mac helper now refreshes ONE file every ~10 min: `~/DailyTracker/coding.ics` (folder made by install; delete it to stop).
- App: Settings -> "Mac helper" -> connect that file ONCE. The browser remembers only a reference (IndexedDB, `core/link.js`), the app reads only that file while open (Chrome on a computer; may ask for one tap per visit; elsewhere the manual picker remains). Wrong file refused (must carry the helper's header).
- Auto-add rules (tested): only the helper's file; only finished blocks of the last 7 days; only if they overlap NOTHING already logged (anything else waits as "Found for you"); not while a timer is open (would double count); every batch has Undo and undone/deleted time never returns; toggle On/Off in Settings; other calendar files are never added automatically; Log marks such time "from your Mac".
- Tests: 111 passing in 4 time zones (new: link.test.mjs, an auto-add test in helper.test.mjs).
- Also: blocks suggested earlier (picked by hand before auto was on) are added at the next check. 112 tests passing in 4 time zones.

## Smoother everyday use (17 Dec, evening) — owner: "make it smoother, easier, a bit futuristic, only important features"
- Looked at every screen with realistic imported data (phone + Mac widths) and fixed what felt clumsy:
  - Today: while the streak is paused the big line now shows today's time ("2h 10m today" / "Nothing logged yet") instead of a word that never changes.
  - Goal notes could say "On pace for today · behind" at once (a paused day expects nothing while the week is behind). Now: "Today: 1h more", "Done for today", "Behind for the week" or "On pace" — never contradictory.
  - Timer preselects the category you used most in the last 14 days (old Shorts categories no longer come first).
  - Log: grouped by day ("Today", "Yesterday", "Monday 14 Dec") with day totals, no raw dates. Tap a row to change its category or times (past midnight works, future end refused, Undo after saving); Delete lives there too.
  - Week: "Kinds of day" now says only what is unusual (or "All normal days so far").
- New test `log.test.mjs`; ui/pause tests updated for the new wording. 113 passing (pause file re-run in UTC + Sydney after the wording fix).
- Week: one clear chart of hours per day + the week's total, goals as simple progress rows (was five separate mini charts).
- No more pop-up boxes: "Started earlier" / "I stopped earlier" now show one-tap choices (5 min ... 2h, only times that fit) plus a minutes box; a suggestion's "Change" opens the same inline editor as the Log (category + times).
- **BUG FOUND AND FIXED (important):** after a timer was finished or discarded, starting another one silently did nothing (the new timer reused a fixed id and lost to that id's earlier delete). Same class: "I went today" -> "Undo today" -> "I went today" did not stick. Added `Log.put()` (a new local record under a fixed id always beats an earlier delete, also after merging with another device) and used it for timer, gym visits, settings, kinds of day, categories. Regression tests in timer.test.mjs and log.test.mjs.
- Tests: 116 passing in 4 time zones.

## SYNC SWITCHED ON in the app (17 Dec, night) — owner said "Set up sync"
- Settings -> "Sync between your devices": sign in with the old tracker's Supabase email + password (password never stored; only a session token), choose a passphrase (typed twice). Everything is scrambled on the device (AES-256-GCM, key from PBKDF2 600k) before it leaves; the key is kept as a non-readable browser key (IndexedDB, `core/vault.js`). Wrong passphrase refused; "create an account" path too.
- Syncs on open, when you come back to the app, 15 s after a change, when you leave the app with unsynced changes, every 5 min, and "Sync now". Turning off on a device deletes nothing.
- The sync code is loaded ONLY after sync is turned on (lazy import); with sync off the app makes zero requests (tested).
- The streak pause now travels between devices (freeze "hold" + a separate "resumed" record that a lagging device cannot undo), so the phone shows "(paused)" too.
- Page-level lock: Content Security Policy — scripts only from this site, network only to this site + the owner's Supabase project, no frames/objects/forms.
- Owner's step: run `supabase-daily.sql` once in Supabase SQL Editor (copy placed in ~/Downloads/daily-tracker-sync-setup.sql, byte-identical). Without it the app says exactly that.
- New tests: syncui.test.mjs (two browsers vs an intercepted stand-in for Supabase: off = no requests, encrypted rows only, data both ways, deletes travel, wrong passphrase, missing table, turn off keeps data, no password stored). Fixed a flawed check of mine (searching random base64 for words can match by chance; now checks decoded bytes). 119 passing in 4 time zones.

## Faster sync (17 Dec, late) — owner: "the sync works, but it's very slow"
- Cause: every round read all 16 parts one after another (16+ round trips to the server in Ireland), changes waited 15 s before going up, and the other device only looked for news when reopened or every 5 min.
- Now: one tiny request asks for the version of every part; only parts that changed are downloaded (one request for all of them); only parts with something new are uploaded, in parallel. Nothing new = ONE small request. Changes go up ~2 s after you make them (and right away when you leave the app); an open app checks for news every 20 s and when the connection comes back. "Sync now" still does a full check as a safety net.
- Tests: quick-path unit tests (one request when idle, one shard moved per change, deletes, 3 devices writing at once with caches, wiped server refilled) + the two-browser test now syncs with no buttons. 121 passing in 4 time zones; two-browser test 3/3 under load.

## Day 4 (18 Dec) — it talks back; tighter lock
- Two new kinds of "noticed", both kind and factual, both silent unless the difference is real: "This week so far: Xh, Yh ahead of / behind the same point last week" (only if 30 min or more apart, counts the running timer) and "Yesterday (Xh) was your best <weekday> in N weeks" (needs 3+ earlier same weekdays; rest/sick days never count).
- Today now shows the single most useful thing noticed, in one soft box. Worked out at most once a minute or after a change (it reads the whole history: ~40 ms on a laptop for 2 years of data).
- Lock: no-referrer (the page address is never sent along with sync requests); removed an unused import. Tests: 123 passing in 4 time zones.

## Accuracy: reading time counts + end-of-day check (18 Dec) — owner chose options 1 and 4
- Helper: "away" now means 5+ minutes without touching anything (was 2), so reading/thinking pauses stay inside the block. Applied to dt-export.sh and dt-apps.sh; copied to the Mac (checksums match the tested files). Test added (4 min reading stays, 7 min away splits).
- App: "Check what your Mac added" card on Today (today after 17:00, otherwise yesterday): total, number of blocks, the times; "Looks right" (one tap, undoable, remembered per day) or "Change something" (opens the Log where each block can be fixed). Shows once per day, only when the Mac actually added time.
- Computer reconnect note: after the cloud worker restarted I re-attached only the Downloads folder (owner-approved prompt).
- Tests: 125 passing in 4 time zones.

## Log tab is now a dashboard (18 Dec) — owner: "too many words and numbers; make it a dashboard, chart/line graph, a bit glassy but not too much"
- Log = four soft glass cards over a very faint colour wash (only this screen; the rest stays plain white): (1) Last 7 days: total, change vs the week before, stacked bar per day coloured by category, tap a day for its breakdown; (2) Where it went: bars per category (doubles as the legend); (3) Last 4 weeks: daily hours + 7-day average line; (4) When you work: hour-by-day heat grid + busiest hour. The old list of blocks is one tap away under "Edit blocks" (still editable, undo works).
- Method: dataviz skill: categorical colours from the validated palette in fixed slot order, colour follows the category (never its rank; dropping categories repaints nothing; >8 share a neutral), 4 px rounded bars with 2 px gaps, one hue for the sequential heat grid, no dual axis, labels only where needed, charts have text alternatives, tap targets >= 44 px. Plain HTML/SVG, no libraries, nothing loaded from outside.
- `core/dash.js` (pure numbers, DST-safe hour splitting) + `derive.intervals()` shared with the existing day totals (legacy-equivalence tests unchanged and green).
- Tests: dash.test.mjs + a dashboard browser test; a11y test now judges translucent backgrounds over white; 132 passing in 4 time zones.

## Finish day: bug hunt, privacy check, hand-off, switch-over (18 Dec)
- Bug hunt: new final.test.mjs (sync at real size: 2500+ events, fresh device ends identical, idle check = 1 request; every screen at 320/390/768/1280 on 2 years of data; monkey test on imported history). Extended monkey seeds 4-9 (Sydney) and 21-23 (New York): all pass. Full suite: 135/135 pass in UTC, London, New York and Sydney.
- Privacy check written up in HANDOFF.md section 3: zero requests with sync off, only the owner's Supabase with sync on (CSP), server holds encrypted blobs only, passphrase never stored, key non-extractable and deleted on sync off, sp5 never written, old files unchanged since 20 Nov, helper records app name + idle only.
- HANDOFF.md: how to use it, if something breaks, privacy check, switch-over plan. Merge to main still waits for the owner's go-ahead.

## Polish (20 Dec)
- Settings: the "New category" box was squeezed to "New catego" on phones; it now has its own full-width line. Full suite 135/135 in 4 time zones.

## Timer fix (20 Dec)
- Real bug: every timer shared one id ("timer:current"). If another device had finished timers before (a higher revision of that id), sync could silently wipe a newly started timer. Each timer now has its own id. New regression test; 136/136 in 4 time zones.

## "5 minutes" bug (20 Dec)
- Found from the owner's backup: a timer on a user-made category ("research", area "other") WAS saved (1h 55m) but the day's minimum and the streak only counted areas that have a goal, so Today said "5m to keep the day". All logged time now counts toward the day and the streak. Tested on the owner's real data; 137/137 in 4 time zones.

## Sharper "When you work" (20 Dec)
- Busiest hour now uses the last 4 weeks (was 1 week), breaks ties by days worked, shows how many of the 28 days you worked in it, and the window holding the middle 80% of your time. The heat grid still shows the last 7 days. 138/138 in 4 time zones.

## Research apps, "What was this?" and gym by phone (21 Dec)
- Helper: apps marked `support` (ChatGPT, Chrome) join a counted-app session when within 10 min of it; otherwise they come out as "Unsorted" blocks (app names only). Only the last 14 days of samples are read.
- App: an Unsorted block becomes a question on Today (only the part not already logged, last 3 days, newest 2 shown); one tap on a category adds it, "Not work" dismisses. Never added by itself.
- Phone: arrive+leave at the gym (last 24 h) is added by itself with Undo; Settings -> "Gym from your iPhone" has the two links with Copy. Note on iOS Safari vs Home Screen app storage added to PHONE.md.
- Tests: research.test.mjs; ui.test.mjs updated for the automatic gym add.

## No lost minutes, and hard to break (22 Dec)
- Fixed: duplicate "What was this?" questions; minutes lost where research turned into coding; everything lost when apps were switched often (pieces under 10 min).
- The Mac's time is now added minute-exact: only the parts nothing covers, also while a timer runs. Deleted or shortened Mac time is remembered (`skip:`) and never returns.
- One question per stretch of research, with real minutes only. Gym visits are also paired after a sync, and have one fixed id so two devices cannot add them twice.
- New `core/health.js` (last seen / synced / backed up line, warnings) and `core/snap.js` (daily copies, automatic recovery, Bring back). Sync requests give up after 20 s instead of hanging.
- Tests: reliable.test.mjs (incl. 25 random days through the real helper); 159/159 in 4 time zones.

## Plan tab (22 Dec) — owner: not an exam planner but any plan (party, going out, holiday), short, like the "When you work" card
- `core/plans.js`: one typed line -> plan (new event kind `plan`), free/busy outlook for 7 days, clash note, days off = Rest (your own choice for a day always wins; leaving a holiday early keeps past days protected).
- Also fixed: a message disappearing while you were typing in an edit form could put that text in the wrong box.
- Tests: plans.test.mjs; 166 in 4 time zones.

## Clear "What was this?" (22 Dec) — owner could not tell the day, am or pm, or what it had been
- Day in words, am/pm across the app, websites with minutes, context before/after, Not sure, It was a mix, learning per website (stored as a scrambled id), scattered bits not asked, questions expire after a day.
- Helper: optional `dt-site.sh` (owner agreed to website names); separate `sites.log`, 3 days; exporter adds `X-DT-SITES` to questions only.
- Tests: sites.test.mjs.

## Mistakes are easy to fix (26 Dec) — owner forgot to stop the timer and logged 4 h by accident
- "Discard" is now "Cancel timer"; Finish asks when a timer ran over 3 h; "Last logged" row with Change / Remove on Today.
- A Mac block that was only partly free is looked at again later, so removing a wrong timer brings back all the real time under it.
- Tests: mistake.test.mjs.

## Gym visits cannot vanish (29 Dec) — owner's automation ran but no visit appeared
- Found: GPS wobble (leave right after arrive), a double arrive, or one missing signal lost the visit silently; and Safari without sync kept it to itself.
- Now: wobble merges into one visit, a visit grows if you were still there, half a visit is asked about, the link confirms "Saved", Safari without sync warns. A timer running through the gym leaves gym time out; time already logged as something else still ticks the visit.
- Not verified on a real iPhone. Tests: gym.test.mjs.
