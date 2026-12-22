# Mac helper (optional, off until you install it)

**What it records:** once a minute, two things: the name of the front app (e.g. "Terminal") and how many seconds since you last touched the keyboard or mouse. Nothing else, unless you turn on website names (see the end). No window titles, no page contents, no files, no screen, no keystrokes.
**Where it goes:** one text file on your Mac, `~/.daily-tracker/samples.log` (kept 30 days). It never leaves your Mac: the scripts contain no network commands (a test checks this).
**Permissions:** none. It uses two tools already built into macOS, so no pop-ups and no admin password. Nothing is downloaded.
**What it does with it:** `dt-export.sh` turns the samples into a calendar file. You pick that file in the app (Log tab → "Find time in a calendar file"). The app then shows "Found for you" with Add / Change / Dismiss. Nothing counts until you press Add.

## Try it without installing anything
In Terminal, from this folder:

    sh dt-check.sh

It prints the front app and idle seconds right now, and writes nothing.

## Install (about 20 seconds)

    sh install.sh

## Use it
Which apps count is in `~/.daily-tracker/apps.conf` (Terminal, iTerm2, Cursor, VS Code, Xcode count as development by default; Chrome is not counted because it is used for everything). Edit it any time.

    ~/.daily-tracker/dt-export.sh > ~/Desktop/activity.ics

Then choose `activity.ics` in the app. Importing the same period twice never creates duplicates, and time you already logged is never counted twice.

## Which apps did I use?
    ~/.daily-tracker/dt-apps.sh
shows minutes per app over the last 7 days (lock screen and idle time hidden) so you can decide what to count in `apps.conf`.

## Stop / remove completely

    sh uninstall.sh          # stops it, keeps your samples
    sh uninstall.sh data     # stops it and deletes everything it recorded

## Honest notes
- Tested here with made-up samples (the exporter, 8 tests). The sampler itself only runs on a Mac, so `dt-check.sh` is there so you can see it work before installing.
- A block of 10+ minutes in one counted app (gaps under 3 minutes are bridged, idle over 5 minutes is ignored, so reading and thinking time counts) becomes one suggestion. A block still in progress is held back until it is finished.

## Automatic (no files to pick)
Every ~10 minutes the helper refreshes one file, `~/DailyTracker/coding.ics` (the folder is made by `install.sh`; delete the folder to stop it). In the app, open **Settings → Mac helper → Connect helper file** and choose that file once. After that the app reads only that file while it is open and adds your coding time by itself: only finished blocks of the last 7 days that overlap nothing you already logged (anything else waits as "Found for you"). Every automatic add can be undone, and a file that is not the helper's is refused. Works in Chrome on a computer; the browser may ask once per visit to allow reading the file.

## Research apps (Chrome, ChatGPT)
`apps.conf` can mark an app as `support`, e.g. `ChatGPT=support` and `Google Chrome=support`.
- Time in a support app **within 10 minutes of** time in a counted app (like Claude) joins that coding session.
- Time in a support app with no coding near it is **never added by itself**. Today asks "What was this?" and you tap Study, Research and so on, or "Not work".
- The helper still only notes the app's name and idle seconds. It never sees what you type, and website names only if you turn them on (see below).
- Games and every app not listed are never counted.

## How short pieces are counted (22 Dec)
- Pieces of the same kind with at most 10 minutes between them count when together they reach 10 minutes. Each piece is written on its own, so breaks are never counted.
- A short research tail right next to work belongs to that work. Unsorted time is written about 11 minutes after it ended, once it is certain.
- `X-DT-SEEN` in the file is the time of the last recorded sample. The app uses it to warn you if recording stops.

## Website names (off until you turn it on)
`touch ~/.daily-tracker/sites.on` turns it on, `rm ~/.daily-tracker/sites.on` turns it off. While Chrome is in front and in use, `dt-site.sh` then notes the website's **name** (`youtube.com`) once a minute in `sites.log`, kept 3 days. The rest of the address is cut off before anything is written. Incognito windows are skipped. macOS asks once whether it may control Chrome. Names are used only to help you answer "What was this?".
