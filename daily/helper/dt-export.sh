#!/bin/sh
# Turns the samples into a calendar file (activity.ics) that you choose in the app: Log tab -> "Find time in a calendar file".
# Usage: dt-export.sh [samples.log] [apps.conf] [now-epoch] [sites.log]   (the arguments are only for testing)
DIR="$HOME/.daily-tracker"
SAMPLES="${1:-$DIR/samples.log}"; CONF="${2:-$DIR/apps.conf}"; NOW="${3:-$(date +%s)}"; SITES="${4:-$DIR/sites.log}"
[ -f "$SAMPLES" ] || { echo "No samples yet." >&2; exit 1; }
[ -f "$CONF" ] || { echo "No apps.conf found." >&2; exit 1; }
printf 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//daily-tracker-helper//EN\r\n'
/usr/bin/awk -F'|' -v now="$NOW" -v conf="$CONF" -v sites="$SITES" '
function pad(n){return n<10?"0" n:"" n}
function stamp(t,   z,y,era,doe,yoe,doy,mp,d,m,s){          # epoch -> 20261216T090000Z (UTC), no date/strftime needed
  s=t%86400; z=int(t/86400)+719468; era=int(z/146097); doe=z-era*146097
  yoe=int((doe-int(doe/1460)+int(doe/36524)-int(doe/146096))/365); y=yoe+era*400
  doy=doe-(365*yoe+int(yoe/4)-int(yoe/100)); mp=int((5*doy+2)/153); d=doy-int((153*mp+2)/5)+1; m=mp<10?mp+3:mp-9; if(m<=2)y++
  return y pad(m) pad(d) "T" pad(int(s/3600)) pad(int(s%3600/60)) pad(s%60) "Z"
}
function where(a,b,   j,r,l,at,to,lab){       # what was in front inside a question: name@seconds-from-start+length;...
  r=""; lab=""; for(j=1;j<=n;j++) if(K[j]=="~" && T[j]>=a && T[j]<b){ l=(APP[j]=="Google Chrome" && (T[j] in SITE))?SITE[T[j]]:APP[j]; gsub(/[;@+]/," ",l)
    if(l==lab && T[j]-to<=GAP-60) to=T[j]+60; else { if(lab!="") r=r lab "@" at-a "+" to-at ";"; lab=l; at=T[j]; to=T[j]+60 } }
  return r lab "@" at-a "+" to-at }
function put(i){ print "BEGIN:VEVENT\r"; print "UID:dt-" S[i] "-" A[i] "\r"; print "DTSTART:" stamp(S[i]) "\r"; print "DTEND:" stamp(E[i]) "\r"
  if(A[i]=="u"){ print "SUMMARY:Unsorted\r"; print "DESCRIPTION:" N[i] "\r"; print "X-DT-SITES:" where(S[i],E[i]) "\r" } else print "SUMMARY:" word[A[i]] "\r"
  print "END:VEVENT\r" }
function session(from,to,   i,sum){          # pieces of one kind, each at most NEAR apart: they count when TOGETHER they reach MIN. Breaks are never counted.
  sum=0; for(i=from;i<=to;i++) sum+=E[Q[i]]-S[Q[i]]
  if(sum<MIN) return
  if(A[Q[to]]=="u" && E[Q[to]]>now-NEAR-60) return      # a question waits until it is certain (coding may still follow)
  for(i=from;i<=to;i++) if(E[Q[i]]-S[Q[i]]>=TINY && E[Q[i]]<=now-GAP) ok[Q[i]]=1 }
BEGIN{ IDLE=300; GAP=180; MIN=600; NEAR=600; TINY=120; KEEP=14*86400
  word["dev"]="Coding"; word["study"]="Study"; word["content"]="Editing"; word["work"]="Outreach"; word["gym"]="Gym"
  while((getline line < conf)>0){ if(line ~ /^[ \t]*#/ || line !~ /=/) continue; i=index(line,"="); k=substr(line,1,i-1); v=substr(line,i+1)
    gsub(/^[ \t]+|[ \t\r]+$/,"",k); gsub(/^[ \t]+|[ \t\r]+$/,"",v); if(v in word) map[k]=v; else if(v=="support") sup[k]=1 }
  while((getline line < sites)>0){ i=index(line,"|"); if(i>1) SITE[substr(line,1,i-1)+0]=substr(line,i+1) }
  n=0; seen=0 }
# 1) read the samples. K[i] = the work area (an app that counts), "~" (a support app such as Chrome or ChatGPT) or "" (not counted / away)
{ t=$1+0; if(t<=0 || t<now-KEEP) next; n++; T[n]=t; K[n]=""; if($2!="") seen=t; if($3+0>=IDLE) next
  if(map[$2]!="") K[n]=map[$2]; else if(($2 in sup)) { K[n]="~"; APP[n]=$2 } }
END{
  # 2) a support-app minute within NEAR seconds of a counted-app minute (before or after) joins that work; the rest stays "u" (unsorted)
  la=""; for(i=1;i<=n;i++){ if(K[i]!="" && K[i]!="~"){ la=K[i]; lt=T[i] } else if(K[i]=="~" && la!="" && T[i]-lt<=NEAR){ F[i]=la; D[i]=T[i]-lt } }
  na=""; for(i=n;i>=1;i--){ if(K[i]!="" && K[i]!="~"){ na=K[i]; nt=T[i] } else if(K[i]=="~" && na!="" && nt-T[i]<=NEAR && (F[i]=="" || nt-T[i]<D[i])){ F[i]=na } }
  # 3) minutes in a row of the same kind become a piece (gaps up to GAP are bridged)
  m=0; for(i=1;i<=n;i++){ a=K[i]; if(a=="") continue; if(a=="~") a=(F[i]!=""?F[i]:"u"); t=T[i]
    if(m && A[m]==a && t-E[m]<=GAP-60) E[m]=t+60; else { m++; A[m]=a; S[m]=t; E[m]=t+60; N[m]="" }
    if(a=="u" && index(N[m],APP[i])==0) N[m]=(N[m]==""?"":N[m] " + ") APP[i] }
  # 4) a short research tail (under MIN) right next to work belongs to that work; then join what now touches
  for(i=1;i<=m;i++) if(A[i]=="u" && E[i]-S[i]<MIN){
    if(i>1 && A[i-1]!="u" && S[i]-E[i-1]<=GAP-60) A[i]=A[i-1]; else if(i<m && A[i+1]!="u" && S[i+1]-E[i]<=GAP-60) A[i]=A[i+1] }
  k=0; for(i=1;i<=m;i++){ if(k && A[k]==A[i] && S[i]-E[k]<=GAP-60) E[k]=E[i]; else { k++; A[k]=A[i]; S[k]=S[i]; E[k]=E[i]; N[k]=N[i] } }
  # 5) group pieces of the same kind into sessions
  for(i=1;i<=k;i++) kinds[A[i]]=1
  for(a in kinds){ q=0; from=1; for(i=1;i<=k;i++) if(A[i]==a){ q++; Q[q]=i; if(q>from && S[i]-E[Q[q-1]]>NEAR){ session(from,q-1); from=q } } if(q) session(from,q) }
  for(i=1;i<=k;i++) if(i in ok) put(i)
  print "X-DT-SEEN:" seen "\r"      # when this Mac was last recorded, so the app can warn you if recording stops
}' "$SAMPLES"
printf 'END:VCALENDAR\r\n'
