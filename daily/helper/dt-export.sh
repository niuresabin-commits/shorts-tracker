#!/bin/sh
# Turns the samples into a calendar file (activity.ics) that you choose in the app: Log tab -> "Find time in a calendar file".
# Usage: dt-export.sh [samples.log] [apps.conf] [now-epoch]   (the arguments are only for testing)
DIR="$HOME/.daily-tracker"
SAMPLES="${1:-$DIR/samples.log}"; CONF="${2:-$DIR/apps.conf}"; NOW="${3:-$(date +%s)}"
[ -f "$SAMPLES" ] || { echo "No samples yet." >&2; exit 1; }
[ -f "$CONF" ] || { echo "No apps.conf found." >&2; exit 1; }
printf 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//daily-tracker-helper//EN\r\n'
/usr/bin/awk -F'|' -v now="$NOW" -v conf="$CONF" '
function pad(n){return n<10?"0" n:"" n}
function stamp(t,   z,y,era,doe,yoe,doy,mp,d,m,s){          # epoch -> 20261216T090000Z (UTC), no date/strftime needed
  s=t%86400; z=int(t/86400)+719468; era=int(z/146097); doe=z-era*146097
  yoe=int((doe-int(doe/1460)+int(doe/36524)-int(doe/146096))/365); y=yoe+era*400
  doy=doe-(365*yoe+int(yoe/4)-int(yoe/100)); mp=int((5*doy+2)/153); d=doy-int((153*mp+2)/5)+1; m=mp<10?mp+3:mp-9; if(m<=2)y++
  return y pad(m) pad(d) "T" pad(int(s/3600)) pad(int(s%3600/60)) pad(s%60) "Z"
}
function emit(){ if(area=="" || end-start<MIN) return; if(end>now-GAP) return;   # still-growing block: wait until it is closed
  print "BEGIN:VEVENT\r"; print "UID:dt-" start "-" area "\r"; print "DTSTART:" stamp(start) "\r"; print "DTEND:" stamp(end) "\r"; print "SUMMARY:" word[area] "\r"; print "END:VEVENT\r" }
BEGIN{ IDLE=120; GAP=180; MIN=600
  word["dev"]="Coding"; word["study"]="Study"; word["content"]="Editing"; word["work"]="Outreach"; word["gym"]="Gym"
  while((getline line < conf)>0){ if(line ~ /^[ \t]*#/ || line !~ /=/) continue; i=index(line,"="); k=substr(line,1,i-1); v=substr(line,i+1)
    gsub(/^[ \t]+|[ \t\r]+$/,"",k); gsub(/^[ \t]+|[ \t\r]+$/,"",v); if(v in word) map[k]=v }
  area="" }
{ t=$1+0; if(t<=0) next; a=map[$2]; idle=$3+0
  if(a=="" || idle>=IDLE){ next }
  if(area==a && t-last<=GAP){ end=t+60; last=t }
  else { emit(); area=a; start=t; end=t+60; last=t } }
END{ emit() }' "$SAMPLES"
printf 'END:VCALENDAR\r\n'
