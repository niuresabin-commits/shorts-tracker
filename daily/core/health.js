/* Is everything still working? Pure rules, so they can be tested. Quiet when fine, one clear sentence when something has stopped. */
const MIN=60e3,H=60*MIN,D=24*H;
export const ago=(ms,now)=>{const d=Math.max(0,now-ms);return d<90e3?'just now':d<H?Math.round(d/MIN)+' min ago':d<D?Math.round(d/H)+'h ago':Math.round(d/D)+(Math.round(d/D)===1?' day ago':' days ago')};
/* mac: {seen, here, awake}: seen = when the helper last recorded (ms), here = this browser reads the helper file itself, awake = how long this computer has been awake with the app open
   sync: {on,last,err,since}   online: does the browser think there is a connection   backup: time of the newest automatic copy */
export function health({now,mac={},sync={},online=true,backup=null}){
  const line=[],warn=[];
  if(mac.seen){
    const old=now-mac.seen;line.push('Mac seen '+ago(mac.seen,now));
    /* the Mac is on and this page is open on it, yet nothing new was recorded: the helper has stopped. (Asleep or just woken up is normal.) */
    if(mac.here&&mac.awake>20*MIN&&old>30*MIN)warn.push({id:'mac',text:'Your Mac helper has stopped. Nothing recorded since '+ago(mac.seen,now)+'. Restart your Mac. If this stays, run the installer in Downloads/daily-helper again.'});
    else if(!mac.here&&old>3*D)warn.push({id:'mac',text:'Nothing from your Mac for '+Math.round(old/D)+' days. Open the tracker in Chrome on your Mac.'});
  }
  if(sync.on){
    line.push(sync.last?'Synced '+ago(sync.last,now):'Not synced yet');
    const signedOut=/signed out|passphrase again/i.test(sync.err||'');
    if(sync.err&&online&&(signedOut||now-(sync.last||0)>6*H))warn.push({id:'sync',text:signedOut?'Sync stopped: this device is signed out. Turn sync off and on again in Settings.'
      :'Sync has not worked '+(sync.last?'since '+ago(sync.last,now):'yet')+'. Your data is safe on this device. If it stays like this, open supabase.com: a free project that was paused has a button there to wake it up.'});
  }
  if(backup)line.push('Backed up '+ago(backup,now));
  return{line,warn};
}
