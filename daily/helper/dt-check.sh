#!/bin/sh
# Safe look: shows what the helper would record right now. Writes nothing, installs nothing.
ASN=$(/usr/bin/lsappinfo front 2>/dev/null)
APP=$(/usr/bin/lsappinfo info -only name "$ASN" 2>/dev/null | /usr/bin/sed -n 's/.*"LSDisplayName"="\(.*\)".*/\1/p')
IDLE=$(/usr/sbin/ioreg -c IOHIDSystem 2>/dev/null | /usr/bin/awk '/HIDIdleTime/ {printf "%d", $NF/1000000000; exit}')
echo "Front app : ${APP:-(could not read)}"
echo "Idle      : ${IDLE:-(could not read)} seconds"
if [ -f "$HOME/.daily-tracker/sites.on" ]; then echo "Website names are ON: in Chrome it also notes the name of the website (never the page, never Incognito)."
else echo "That is ALL the helper records: the app name and the idle seconds, once a minute."; fi
