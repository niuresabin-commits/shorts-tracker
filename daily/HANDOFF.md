# Daily Tracker: hand-off

Address: https://niuresabin-commits.github.io/shorts-tracker/daily/

Four parts: **how to use it**, **if something breaks**, **privacy check**, **switch-over plan**.

---

## 1. How to use it

### Every day
- **Today** shows what is left for today. Tap a category to start the timer and tap again to stop it.
- Forgot to start the timer? Use **Started earlier**. Forgot to stop it? Use **I stopped earlier**.
- Quick-add box: type things like `dev 2h` or `gym 1h yesterday`.
- Pick the kind of day (normal, build, exam, out, rest, sick). Rest and sick days never break the streak.
- **Week** shows hours per day and how each goal is pacing.
- **Log** is the dashboard. Open **Edit blocks** to change or delete anything.

### Mac helper (automatic coding time)
- Already installed. Once a minute it notes which app is in front and how long the Mac has been idle. Nothing else is noted.
- Only the Claude app counts as development. Chrome and ChatGPT count as **research apps**: time in them joins a coding session when it is within 10 minutes of Claude time. Research with no coding near it is never added by itself: Today asks "What was this?" and you tap what it was. Websites are never tracked.
- Away for 5 minutes or more = not working. Short pieces with breaks of up to 10 minutes between them count together; the breaks themselves are never counted. If all the pieces together are under 10 minutes, they are ignored.
- About every 10 minutes it writes `~/DailyTracker/coding.ics`.
- **One-time step in Chrome on the Mac:** Settings → Mac helper → **Connect helper file** → choose `DailyTracker/coding.ics` in your home folder.
  - After that, finished blocks from the last 7 days are added by themselves. Nothing is added over time you already logged, and nothing is added while a timer is running. You can undo any of them.
- **End-of-day check:** after 5 pm, Today shows "Check what your Mac added". Fix anything that is wrong, then tap **Looks right**.
- To remove the helper, open Terminal and run `sh ~/Downloads/daily-helper/uninstall.sh`. Add ` data` at the end to also delete what it recorded.

### Gym by iPhone
- Settings → **Gym from your iPhone** has two links to copy into the Shortcuts app (Arrive and Leave). Gym time is then added by itself, with Undo. See `PHONE.md`.

### Sync between iPhone and Mac
- Settings → Sync. Sign in, then type your **passphrase** (the same one on every device).
- The passphrase is never saved or sent anywhere. If you lose it, the copy on the server can't be read. Your devices still keep their own data.
- **Add a device:** open the address, Settings → Sync, use the same sign-in and the same passphrase.
- **Sync now** checks straight away. Sync otherwise runs about every 20 seconds while the app is open.
- **Turn off sync** stops this device from syncing. Nothing is deleted.

### Backup
- Settings → **Download backup** saves one file. Keep it somewhere safe, maybe once a week.
- **Restore backup** only adds data. It never erases newer work.

### The old streak
- The old 48-day streak is paused. While paused it doesn't count up and it can't break.
- When you're ready: Settings → Streak → **Start counting from today**. This syncs to your other devices.

---

## 2. If something breaks
1. Pull down to reload, or close the app and open it again.
0. Look at the bottom of Today: it says when your Mac was last seen, when it last synced and when the last automatic copy was made. An orange box appears on Today if something has stopped.
2. Mac blocks not showing up? Go to Settings → Mac helper. If it asks, tap the button once. Chrome sometimes asks again after a restart.
3. Sync shows an error? Tap **Sync now**. If it says "signed out", sign in again (your passphrase stays the same).
4. Data looks wrong? Use Log → Edit blocks. Every delete has an Undo.
5. Still stuck? Download a backup first, then ask for help. Nothing in the old tracker is ever touched, so it is always there as a fallback.

---

## 3. Final privacy check (18 Dec 2026)

**Checked by automated tests on every run, and by reading the code.**

| What | Result |
|---|---|
| Requests when sync is off | **Zero.** The sync code isn't even loaded. |
| Requests when sync is on | Only to your own Supabase project, and the browser's security policy (CSP) blocks every other site. No fonts, CDNs, analytics or trackers. |
| What the server holds | 16 encrypted blobs, plus a "salt" and a "check" value. Encryption is AES-256 with a key made from your passphrase (600,000 rounds). The server can't read any of it. |
| Passphrase and password | Never stored. The encryption key is kept on the device in a form that can't be copied out. Turning sync off deletes it. |
| What stays on the device | Your log and settings (`dt1-…` keys), the sign-in token, and the link to the helper file. |
| Old tracker data (`sp5`, `sp5-ms`, `sp5-inbox`) | Read once to bring your history over. **Never written.** Old app files unchanged since 20 Nov. |
| Mac helper | Records the time, the front app's **name**, and idle seconds. If website names are turned on (owner said yes on 22 Dec), also the website's **name** in Chrome, e.g. `youtube.com`: never the page, never Incognito, deleted after 3 days. No keystrokes, screenshots or window titles. Built-in macOS tools only, no downloads. Website names leave the Mac only inside a "What was this?" question, through the encrypted sync, and disappear when you answer. They are never put in a downloaded backup. |
| Links you click | No referrer is sent, and forms can't post anywhere. |
| Search engines | The page is marked "noindex". |

**Could be improved later (not urgent):**
- The repo is public, so anyone can read the code. That's fine because there are no secrets in it. Your data is never in the repo.
- The Supabase key in the code is the public kind. It is safe because each row can only be read by its owner.
- To fully forget a device, turn sync off there, then clear the site's data in that browser.

---

## 4. Switch-over plan

1. **Now:** both trackers work. The old one is frozen as a backup and is never changed.
2. **iPhone:** open the address in Safari → Share → **Add to Home Screen**. Use that icon from now on and move the old icon off your first page.
3. **Mac:** open the address in Chrome → ⋮ → Cast, save and share → **Install page as app** (or bookmark it). Then connect the helper file (see above).
4. **Check sync:** add something on one device, wait about 20 seconds, and see it on the other.
5. **Streak:** when you're happy, press **Start counting from today**.
6. **Make it official:** say "go ahead". The app is already live at the address above. Making it official only merges the build history into the main branch. The old app stays where it is as a backup.
7. **Undo plan:** if anything goes wrong, open the old tracker. Its data is untouched.

## Safety nets (22 Dec)
- **Automatic copies:** one a day, the last 14 days, on each device. Settings → Your data → Bring back. If the saved data is ever damaged or missing, the newest copy is used by itself.
- **These copies live on the device.** Losing a device is covered by sync, and by the backup file you download.
- **Sync warning:** appears after 6 hours of failed syncing. A free Supabase project can be paused when unused: open supabase.com and wake it up there.
- Time you delete or shorten yourself is never added back by the Mac helper.

## Plan tab (22 Dec)
- Type one line: `party sat 8pm`, `holiday 27 dec to 2 jan`, `exam 14 jan 10am-12`, `dinner tomorrow 7pm`. Dates are day/month.
- **When you are free:** the next 7 days. Orange = plans, blue = when you usually work (last 4 weeks), grey = free. Tap a day to read the free hours.
- Holidays, trips and days away with no time become **days off**: they count as Rest, so the streak is protected. Tap a plan to change this, or to edit or remove it.
- Today shows the next plan of the coming week. Plans sync and are in backups like everything else.

## "What was this?" (22 Dec)
- Says the day in words and uses am/pm, shows the websites with minutes, and what you logged just before or after.
- **Not work** teaches the tracker; **Not sure** skips it and teaches nothing; **It was a mix** lets you answer per website. After two same answers for a website it suggests that answer.
- Few minutes scattered over a long stretch are not asked about. Questions disappear after a day.
- Turn website names off on the Mac: Terminal, `rm ~/.daily-tracker/sites.on`. On again: `touch ~/.daily-tracker/sites.on`. macOS permission: System Settings, Privacy & Security, Automation.

## Logged something by mistake? (26 Dec)
- **Timer still running:** press **Cancel timer**. Nothing is saved.
- **Forgot to stop:** Finish asks first when a timer ran over 3 hours: save it, "I stopped earlier", or cancel.
- **Already saved:** Today shows **Last logged** under the timer (last 24 hours) with **Change** and **Remove**. Older ones: Log, Edit blocks, tap one, Delete.
- Coding the Mac saw during a removed timer is added again by itself.

## Gym visit missing? (29 Dec)
1. The phone opens the gym link in **Safari**, which keeps its own data, separate from the Home Screen app. Open the tracker in Safari: if it says the visit is "only in this browser", turn on sync there. Safari may clear a site's data after about a week without a tap on the page, which also turns sync off, so tap the page now and then.
2. If only the arrival or only the leaving was heard, Today asks "How long were you at the gym?".
3. Always works: type `gym 1h 40m` on Today.
