#!/bin/sh
# Daily Tracker helper: runs once a minute. Writes ONE line: time | front app name | seconds since last key/mouse.
# It does NOT read window titles, page contents, files, screens, keystrokes or anything else. Built-in macOS tools only. No network.
# If you turned website names on (file sites.on), it also notes the website's name in Chrome in a separate file (see dt-site.sh), kept 3 days.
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
# last, so it can never delay the line above: which website (name only), if turned on and Chrome is in front and in use
if [ -f "$DIR/sites.on" ] && [ "$APP" = "Google Chrome" ] && [ "$IDLE" -lt 300 ]; then
  SITE=$(/bin/sh "$DIR/dt-site.sh"); [ -n "$SITE" ] && echo "$NOW|$SITE" >> "$DIR/sites.log"
fi
if [ -f "$DIR/sites.log" ]; then
  CUT=$((NOW-3*86400)); OLD=$(/usr/bin/head -1 "$DIR/sites.log" | /usr/bin/cut -d'|' -f1)
  if [ "${OLD:-0}" -lt "$CUT" ]; then /usr/bin/awk -F'|' -v c="$CUT" '$1>=c' "$DIR/sites.log" > "$DIR/sites.tmp" && mv "$DIR/sites.tmp" "$DIR/sites.log"; fi
fi
