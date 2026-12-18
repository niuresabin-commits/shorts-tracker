#!/bin/sh
# Which apps were in front while you were actually active? (minutes per app, last 7 days). Helps you choose what counts in apps.conf.
# Reads only your own samples file on this Mac. Prints to the screen, writes nothing, sends nothing.
DIR="$HOME/.daily-tracker"; SAMPLES="${1:-$DIR/samples.log}"; NOW="${2:-$(date +%s)}"
[ -f "$SAMPLES" ] || { echo "No samples yet." >&2; exit 1; }
/usr/bin/awk -F'|' -v now="$NOW" '$1>=now-7*86400 && $3+0<300 && $2!="" && $2!="loginwindow" {c[$2]++} END{for(a in c)printf "%6d min  %s\n", c[a], a}' "$SAMPLES" | sort -rn | head -15
