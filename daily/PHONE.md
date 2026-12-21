# iPhone: let your phone suggest gym visits (optional)

**What it does:** when you arrive at the gym and when you leave, your iPhone opens a tiny link. The app turns the pair into gym time ("At gym, 1h 05m") and **adds it by itself**, with an Undo. (Turn "Add what it finds automatically" off in Settings to be asked first.) Only visits from the last 24 hours are added silently.
**Privacy:** the link only says `arrive.gym` or `leave.gym`. It contains no location, no coordinates and no name. Your iPhone decides when you arrived (using its own Location feature), and the app never asks for location access.

## Setup (about 3 minutes, in the Shortcuts app)
1. Open **Shortcuts → Automation → + → Arrive**. Choose your gym as the location, "Any Time", and **Run Immediately** if offered.
2. Add the action **Open URLs** with: `https://niuresabin-commits.github.io/shorts-tracker/daily/?s=arrive.gym`
3. Repeat with **Leave** and the URL `...?s=leave.gym`.
4. Open the app from your Home Screen once so it is installed (Share → Add to Home Screen).

## Easiest way
In the app: **Settings → Gym from your iPhone** shows both links with Copy buttons.

## Honest notes
- iOS usually opens these links in **Safari**, not in your Home Screen app, and the two keep separate data. If your gym time doesn't appear in the app, open the address in Safari once and turn on sync there too (Settings → Sync, same sign-in and passphrase). Then it travels to the Home Screen app by itself.
- The web address above only works after the new tracker is published; until then use it for testing on the Mac only.
- Whether iOS lets an automation open a link with no tap depends on your iOS version. I can't test an iPhone from here, so if it asks for a tap, that is iOS, not a bug. The fallback is the "I went today" button, which always works.
- The same link opened twice in a minute counts once. An arrive with no leave (or more than 8 hours apart) is ignored.
