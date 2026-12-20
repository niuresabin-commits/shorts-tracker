#!/bin/sh
# Daily Tracker helper: runs once a minute. Writes ONE line: time | front app name | seconds since last key/mouse.
# It does NOT read window titles, web pages, files, screens, keystrokes or anything else. Built-in macOS tools only. No network.
DIR="$HOME/.daily-tracker"; mkdir -p "$DIR"; chmod 700 "$DIR"
NOW=$(date +%s)
ASN=$(/usr/bin/lsappinfo front 2>/dev/null)
APP=$(/usr/bin/lsappinfo info -only name "$ASN" 2>/dev/null | /usr/bin/sed -n 's/.*"LSDisplayName"="\(.*\)".*/\1/p' | /usr/bin/tr -d '|\n')
IDLE=$(/usr/sbin/ioreg -c IOHIDSystem 2>/dev/null | /usr/bin/awk '/HIDIdleTime/ {printf "%d", $NF/1000000000; exit}')
[ -z "$IDLE" ] && IDLE=0
echo "$NOW|$APP|$IDLE" >> "$DIR/samples.log"
# keep 30 days only
if [ -f "$DIR/.pruned" ] && [ -z "$(find "$DIR/.pruned" -mmin +1440 2>/dev/null)" ]; then :; else
  CUT=$((NOW-30*86400)); /usr/bin/awk -F'|' -v c="$CUT" '$1>=c' "$DIR/samples.log" > "$DIR/samples.tmp" && mv "$DIR/samples.tmp" "$DIR/samples.log"; touch "$DIR/.pruned"
fi
# every ~10 minutes, refresh the calendar file the app reads: ~/DailyTracker/coding.ics (only if that folder exists; delete the folder to stop)
OUT="$HOME/DailyTracker/coding.ics"
if [ -d "$HOME/DailyTracker" ] && { [ ! -f "$OUT" ] || [ -n "$(find "$OUT" -mmin +9 2>/dev/null)" ]; }; then
  /bin/sh "$DIR/dt-export.sh" > "$OUT.tmp" 2>/dev/null && mv "$OUT.tmp" "$OUT"; rm -f "$OUT.tmp"
fi
