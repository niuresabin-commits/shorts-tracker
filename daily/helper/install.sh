#!/bin/sh
# Installs the helper for YOUR user only. No admin password, no downloads, nothing outside your home folder.
set -e
HERE=$(cd "$(dirname "$0")" && pwd); DIR="$HOME/.daily-tracker"; PLIST="$HOME/Library/LaunchAgents/com.dailytracker.sample.plist"
mkdir -p "$DIR" "$HOME/DailyTracker" "$HOME/Library/LaunchAgents"; chmod 700 "$DIR"
cp "$HERE/dt-sample.sh" "$HERE/dt-export.sh" "$HERE/dt-check.sh" "$HERE/dt-apps.sh" "$HERE/dt-site.sh" "$DIR/"; [ -f "$DIR/apps.conf" ] || cp "$HERE/apps.conf" "$DIR/apps.conf"; chmod 755 "$DIR"/*.sh
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>com.dailytracker.sample</string>
<key>ProgramArguments</key><array><string>$DIR/dt-sample.sh</string></array>
<key>StartInterval</key><integer>60</integer>
<key>RunAtLoad</key><true/>
<key>ProcessType</key><string>Background</string>
</dict></plist>
PL
launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed. It records the front app name + idle seconds once a minute into $DIR/samples.log"
echo "Every ~10 minutes it refreshes ~/DailyTracker/coding.ics; connect that file once in the app (Settings -> Mac helper)."
echo "To make a calendar file by hand:  $DIR/dt-export.sh > ~/Desktop/activity.ics"
echo "To remove everything:       $HERE/uninstall.sh"
