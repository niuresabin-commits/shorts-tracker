/* Things that can suggest time for you: a calendar file you choose, "arrived / left" signals from your phone.
   They never write time directly. They create SUGGESTIONS; you Accept, Adjust or Dismiss. Everything is local and parsed here. */
import {ev} from './events.js';
import {catForArea} from './cats.js';
import {guessArea} from './areas.js';
import {intervals} from './derive.js';
const MAXLEN=16*3600e3,MIN_MS=5*60e3;
const hash=s=>{let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))>>>0;return h.toString(36)};

/* ---------- calendar (.ics) ---------- */
const unesc=s=>String(s||'').replace(/\\n/gi,' ').replace(/\\([,;\\])/g,'$1');
function parseWhen(val,params){
  const m=String(val).trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);if(!m)return null;
  if(m[4]===undefined)return{allDay:true};
  const a=[+m[1],+m[2]-1,+m[3],+m[4],+m[5],+(m[6]||0)];
  const t=m[7]?Date.UTC(...a):new Date(...a).getTime();      /* a time with a named zone is read as this device's local time (approximate) */
  return isFinite(t)?{t,approxZone:!m[7]&&/TZID=/i.test(params||'')}:null;
}
function parseDuration(v){const m=String(v).match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);if(!m)return null;return((+m[1]||0)*7*864e5)+((+m[2]||0)*864e5)+((+m[3]||0)*36e5)+((+m[4]||0)*6e4)+((+m[5]||0)*1e3)}
export function parseICS(text){
  const res={events:[],skipped:{allDay:0,recurring:0,cancelled:0,bad:0,tooLong:0}};
  if(typeof text!=='string'||text.length>2e6)return Object.assign(res,{error:text&&text.length>2e6?'That file is too big (over 2 MB).':'That does not look like a calendar file.'});
  if(!/BEGIN:VCALENDAR/i.test(text))return Object.assign(res,{error:'That does not look like a calendar file.'});
  const lines=text.replace(/\r\n?/g,'\n').replace(/\n[ \t]/g,'').split('\n');
  let cur=null,n=0;
  for(const ln of lines){
    if(/^BEGIN:VEVENT/i.test(ln)){cur={};continue}
    if(/^END:VEVENT/i.test(ln)){
      if(cur&&++n<=5000){
        if(cur.cancelled)res.skipped.cancelled++;else if(cur.rrule)res.skipped.recurring++;
        else if(!cur.start)res.skipped.bad++;else if(cur.start.allDay)res.skipped.allDay++;
        else{let end=cur.end&&!cur.end.allDay?cur.end.t:cur.dur!=null?cur.start.t+cur.dur:null;
          if(end==null||!(end>cur.start.t))res.skipped.bad++;else if(end-cur.start.t>MAXLEN)res.skipped.tooLong++;
          else res.events.push({start:cur.start.t,end,title:unesc(cur.summary).slice(0,60),desc:unesc(cur.desc).slice(0,80),uid:String(cur.uid||'').slice(0,80)})}
      }
      cur=null;continue}
    if(!cur)continue;
    const i=ln.indexOf(':');if(i<1)continue;const head=ln.slice(0,i),val=ln.slice(i+1),name=head.split(';')[0].toUpperCase(),params=head.slice(name.length);
    if(name==='DTSTART')cur.start=parseWhen(val,params);else if(name==='DTEND')cur.end=parseWhen(val,params);else if(name==='DURATION')cur.dur=parseDuration(val);
    else if(name==='SUMMARY')cur.summary=val;else if(name==='DESCRIPTION')cur.desc=val;else if(name==='UID')cur.uid=val;else if(name==='RRULE')cur.rrule=true;else if(name==='STATUS'&&/CANCELLED/i.test(val))cur.cancelled=true;
  }
  return res;
}
/* total seconds of the given time already logged, as a fraction of [start,end] */
export function overlapFraction(log,start,end){
  let sum=0;log.live('span').forEach(s=>{if(typeof s.start!=='number'||typeof s.end!=='number')return;const lo=Math.max(start,s.start),hi=Math.min(end,s.end);if(hi>lo)sum+=hi-lo});
  return Math.min(1,sum/(end-start));
}
export function suggest(log,{id,src,start,end,area,cat,note},now=Date.now()){
  if(!(end>start)||end>now||end-start<MIN_MS||end-start>MAXLEN)return false;
  const c=cat||(catForArea(log,area)||{}).id;if(!c)return false;
  if(log.m.has(id))return false;                                   /* already suggested, accepted or dismissed: never come back */
  if(overlapFraction(log,start,end)>=.5)return false;              /* you already logged this time */
  log.add(ev('suggestion',{id,src,cat:c,start,end,note:String(note||'').slice(0,60)},now));return true;
}
/* calendar events become suggestions only when their title clearly names a goal area.
   A file made by the Mac helper (it says so in its header) may be added automatically when {auto:true}: only finished blocks of the last 7 days
   that overlap NOTHING already logged. Anything else stays a suggestion you decide on. Other calendar files are never added automatically. */
export const isHelperFile=text=>typeof text==='string'&&/^PRODID:-\/\/daily-tracker-helper\/\//im.test(text.slice(0,400));
/* the parts of [start,end] that nothing you logged (spans, a running timer) already covers, at least MIN_ASK long */
const MIN_ASK=10*60e3,ASK_DAYS=3;
export function uncovered(log,start,end,now){
  const iv=intervals(log,now).filter(x=>x.end>start&&x.start<end).sort((a,b)=>a.start-b.start),out=[];let at=start;
  iv.forEach(x=>{if(x.start>at&&x.start-at>=MIN_ASK)out.push([at,x.start]);at=Math.max(at,x.end)});
  if(end-at>=MIN_ASK)out.push([at,end]);return out;
}
/* time at a research app (Chrome, ChatGPT) with no coding next to it: the tracker asks what it was, never decides */
function askAbout(log,e,now){
  let made=0;if(e.end<now-ASK_DAYS*864e5)return 0;
  uncovered(log,e.start,Math.min(e.end,now),now).forEach(([a,b])=>{
    const id='S:ask:'+hash(a+'|'+b+'|'+e.start);if(log.m.has(id))return;
    log.add(ev('suggestion',{id,src:'helper',ask:true,cat:'',start:a,end:b,note:String(e.desc||'').slice(0,60)},now));made++});
  return made;
}
export function importICS(log,text,now=Date.now(),{auto=false}={}){
  const p=parseICS(text);if(p.error)return{ok:false,error:p.error};
  const helper=isHelperFile(text);
  let made=0,ignored=0;const added=[];
  p.events.forEach(e=>{
    if(helper&&e.title==='Unsorted'){const k=askAbout(log,e,now);made+=k;if(!k)ignored++;return}
    const area=guessArea(e.title,'');if(area==='other'){ignored++;return}
    const id='S:ics:'+hash((e.uid||'')+'|'+e.start+'|'+e.end);
    const fresh=e.end>=now-7*864e5&&overlapFraction(log,e.start,e.end)===0;
    const waiting=log.get(id);                                     /* suggested earlier (e.g. picked by hand before auto was on) and still waiting */
    if(auto&&helper&&fresh&&waiting&&waiting.kind==='suggestion'){const r=accept(log,id,{},now);if(r.ok)added.push(r.span);return}
    if(!suggest(log,{id,src:helper?'helper':'calendar',start:e.start,end:e.end,area,note:e.title},now)){ignored++;return}
    made++;
    if(auto&&helper&&fresh){const r=accept(log,id,{},now);if(r.ok)added.push(r.span)}
  });
  return{ok:true,made,added,helper,ignored,skipped:p.skipped,total:p.events.length};
}

/* ---------- phone signals: ?s=arrive.gym / ?s=leave.gym (a Shortcut opens the link) ---------- */
export function parseSignal(search){
  try{const v=new URLSearchParams(search).get('s');if(!v)return null;const m=v.match(/^(arrive|leave)\.([a-z][a-z0-9]{1,19})$/);return m?{type:m[1],place:m[2]}:null}catch(e){return null}
}
export function recordSignal(log,sig,now=Date.now()){
  if(!sig)return false;const id='sig:'+sig.type+':'+sig.place+':'+Math.floor(now/60000);   /* the same link opened twice in a minute counts once */
  if(log.m.has(id))return false;log.add(ev('signal',{id,type:sig.type,place:sig.place,at:now},now));return true;
}
/* an arrive followed by a leave at the same place (under 8 hours apart) is a visit */
export function pairSignals(log,now=Date.now(),{auto=false,added=[]}={}){
  const sigs=log.live('signal').sort((a,b)=>a.at-b.at),open={};let made=0;
  sigs.forEach(s=>{
    if(s.type==='arrive'){open[s.place]=s;return}
    const a=open[s.place];if(!a)return;delete open[s.place];
    if(s.at-a.at>8*3600e3||s.at<=a.at)return;
    const area=guessArea(s.place,'');if(area==='other')return;
    const id='S:sig:'+s.place+':'+a.at;
    if(suggest(log,{id,src:'phone',start:a.at,end:s.at,area,note:'At '+s.place},now)){made++;
      if(auto&&s.at>=now-864e5){const r=accept(log,id,{},now);if(r.ok)added.push(Object.assign({place:s.place},r.span))}}   /* your phone said you were there: no tap needed (Undo is offered) */
  });
  return made;
}

/* ---------- decisions ---------- */
export const pending=(log,now=Date.now())=>log.live('suggestion').filter(s=>s.end<=now).sort((a,b)=>b.end-a.end);
export function accept(log,id,{start,end,cat}={},now=Date.now()){
  const s=log.get(id);if(!s)return{ok:false,error:'That suggestion is gone.'};
  const st=start==null?s.start:start,en=end==null?s.end:end,c=cat||s.cat;
  if(!c)return{ok:false,error:'Pick what it was.'};
  if(!(en>st)||en>now+60000||en-st>MAXLEN)return{ok:false,error:'Check the times.'};
  if(overlapFraction(log,st,en)>=.5){log.remove(id,now);return{ok:false,error:'You already logged this time.'}}
  const span=ev('span',{cat:c,start:st,end:en,src:s.src==='helper'?'helper':s.src==='phone'?'phone':'suggested'},now);log.add(span);log.remove(id,now);return{ok:true,span};
}
export const dismiss=(log,id,now=Date.now())=>log.remove(id,now)?{ok:true}:{ok:false};
