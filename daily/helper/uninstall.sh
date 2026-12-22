#!/bin/sh
# Stops the helper and removes it. Add the word  data  to also delete everything it recorded.
PLIST="$HOME/Library/LaunchAgents/com.dailytracker.sample.plist"
launchctl bootout "gui/$(id -u)" "$PLIST" 2>/dev/null || true
rm -f "$PLIST"
if [ "$1" = "data" ]; then rm -rf "$HOME/.daily-tracker" "$HOME/DailyTracker/coding.ics"; rmdir "$HOME/DailyTracker" 2>/dev/null; echo "Stopped, removed, and all recorded data deleted."
else rm -f "$HOME/.daily-tracker/dt-sample.sh" "$HOME/.daily-tracker/dt-export.sh" "$HOME/.daily-tracker/dt-check.sh" "$HOME/.daily-tracker/dt-apps.sh" "$HOME/.daily-tracker/dt-site.sh" "$HOME/.daily-tracker/sites.on" "$HOME/.daily-tracker/sites.log"; echo "Stopped and removed. Your recorded samples are still in ~/.daily-tracker (run again with the word 'data' to delete them)."; fi
