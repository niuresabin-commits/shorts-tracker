# Daily Tracker: working plan (challenge: 15 to 22 Dec 2026)

This is the builder's working file. The old tracker (repo root) is frozen and is never modified by this work.

## Non-negotiable rules
1. **Privacy first.** No third-party requests from the app (no CDNs, fonts, analytics). Data lives on the device; sync only to the owner's own Supabase (RLS), with optional end-to-end encryption (WebCrypto AES-GCM, passphrase-derived key).
2. Helpers collect the minimum: category + start/end spans. Never keystrokes, screenshots, window titles or full URLs. Domain-level only if the owner opts in.
3. Anything touching macOS permissions or private data (Claude Code logs, Chrome tab URLs, Calendar, Health, Full Disk Access): **ask the owner first**, one item at a time.
4. Downloads over 5 MB: ask first and say what for. Under 5 MB: fine. Nothing that could harm the Mac. Prefer built-in tools.
5. The old tracker is read-only: never write `sp5`, `sp5-ms`, `sp5-inbox`. The new app reads `sp5` once to import history. Old streak (48 days) is frozen as the starting point.
6. Work independently; the owner is busy (exams). When asked for an update: **hints only**, not the full design. Final product on 22 Dec.
7. After building anything: bug hunt (fuzz, layouts, time zones, privacy audit) before moving on.

## The idea (one line)
The day writes itself: small helpers record what happened, the tracker turns it into progress against a plan that adapts to the kind of day you are having.

## Design
- **Event log, not counters.** Append-only events `{id, ts, kind, start, end, source, meta}`. Merge = union by id, deletes are tombstones. Solves lost updates between devices. Legacy data is imported as events (`source: legacy`).
- **Goals with weekly pace**, not seven fixed daily tasks: each goal has a weekly target (e.g. gym 4x, study 6h, dev 15h, making Shorts Nh). Today shows only what is needed today to stay on pace.
- **Day modes** (one tap or auto-suggested): Normal, Exam, Out, Sick, Rest, Build day. Each scales targets and defines the **floor** (minimum viable day). Emergency/sick = a mode, never a zero.
- **Consistency**: a day counts when the floor is met (streak survives bad days); plus a smooth habit-strength score (exponential smoothing, Loop-style) so one miss never erases progress.
- **Forgotten timers fixed**: "ghost spans" from helpers become suggestions ("Terminal 14:05 to 17:10: log as Development?") with Accept / Adjust. Quick-add parser: "dev 3h", "gym 1h yesterday", "study 2-4pm".
- **Insights (local, plain stats)**: pace forecast, best weekdays, same-day and next-day lag correlations with sample-size guards, quiet-streak alerts, auto weekly review.
- **Sources** (all optional, all revocable): timer, quick-add, iPhone Shortcuts (gym arrive/leave, charger/sleep, steps via Health), Mac helper (frontmost app + idle, built-in tools only), public GitHub commit times, .ics calendar import (exam days).
- **UI**: plain white, minimal numbers, 3 screens (Today, Week, Log/Insights). Old tracker look is not reused.

## Build order
| Day | Goal |
|---|---|
| 1 (15 Dec) | Research, plan, branch, schedule check-ins |
| 2 | Event store, legacy import (read-only), derivations; prove totals equal the old app |
| 3 | Today screen: plan engine, modes, timer port, quick-add |
| 4 | Week dashboard, insights engine, auto review |
| 5 | Ingest layer (suggestions inbox), Shortcuts recipes, GitHub + .ics import, E2E-encrypted sync |
| 6 | Mac helper + install doc, PWA name/icons, migration dry run, polish |
| 7 (22 Dec) | Full bug hunt, privacy audit (zero third-party requests), docs, handoff, switch-over plan |

## Deploy rules
- Branch `daily-tracker`, app in `daily/` (own storage keys `dt1-*`, own service worker scope, own cache name). Do not edit root `sw.js` or any root file.
- Merge to `main` only on Day 7 after the owner's go-ahead. Pages URL then: `.../shorts-tracker/daily/`.

## Definition of done
Migration equivalence vs old app; no writes to `sp5*`; zero third-party requests; fuzz clean; layouts 320 to 1100; DST/timezone tests; offline works; E2E encryption round trip; all documented in `LOG.md`.
