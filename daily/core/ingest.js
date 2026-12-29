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
/* "youtube.com@0+480;docs.google.com@480+360" -> [[start,end,name],...] inside the block */
function parseSites(v,start,end){return String(v||'').slice(0,20000).split(';').map(x=>/^(.{1,80})@(\d+)\+(\d+)$/.exec(x.trim())).filter(Boolean).map(m=>[start+m[2]*1e3,Math.min(end,start+m[2]*1e3+m[3]*1e3),m[1]]).filter(r=>r[1]>r[0]).slice(0,300)}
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
          else res.events.push({start:cur.start.t,end,title:unesc(cur.summary).slice(0,60),desc:unesc(cur.desc).slice(0,80),uid:String(cur.uid||'').slice(0,80),sites:parseSites(cur.sites,cur.start.t,end)})}
      }
      cur=null;continue}
    if(!cur)continue;
    const i=ln.indexOf(':');if(i<1)continue;const head=ln.slice(0,i),val=ln.slice(i+1),name=head.split(';')[0].toUpperCase(),params=head.slice(name.length);
    if(name==='DTSTART')cur.start=parseWhen(val,params);else if(name==='DTEND')cur.end=parseWhen(val,params);else if(name==='DURATION')cur.dur=parseDuration(val);
    else if(name==='SUMMARY')cur.summary=val;else if(name==='DESCRIPTION')cur.desc=val;else if(name==='X-DT-SITES')cur.sites=val;else if(name==='UID')cur.uid=val;else if(name==='RRULE')cur.rrule=true;else if(name==='STATUS'&&/CANCELLED/i.test(val))cur.cancelled=true;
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
/* the parts of [start,end] that nothing you logged (spans, a running timer) and nothing you removed ("skip") already covers */
const MIN_ASK=10*60e3,ASK_DAYS=1,MIN_PART=2*60e3,HELPER_DAYS=14,NEAR=10*60e3;
export function uncovered(log,start,end,now,min=MIN_ASK){
  const skip=log.live('metric').filter(m=>m.name==='skip');
  const iv=intervals(log,now).concat(skip).filter(x=>x.end>start&&x.start<end).sort((a,b)=>a.start-b.start),out=[];let at=start;
  iv.forEach(x=>{if(x.start>at&&x.start-at>=min)out.push([at,x.start]);at=Math.max(at,x.end)});
  if(end-at>=min)out.push([at,end]);return out;
}
/* you removed or shortened time the Mac added: remember that stretch so it never comes back by itself */
export const noteSkip=(log,s,now=Date.now())=>s&&s.src==='helper'?log.put(ev('metric',{id:'skip:'+s.id,name:'skip',start:s.start,end:s.end},now)):null;
export const dropSkip=(log,s,now=Date.now())=>log.remove('skip:'+s.id,now);
const sum=parts=>parts.reduce((a,[x,y])=>a+(y-x),0);
/* what a question is still about: its pieces, minus everything logged since it was asked */
export const askParts=(log,s,now=Date.now())=>(Array.isArray(s.parts)?s.parts:[[s.start,s.end]]).flatMap(([a,b])=>uncovered(log,a,b,now,MIN_PART));
/* worth a question? At least 10 minutes, and not a few minutes scattered over a long stretch: nobody remembers those */
const worth=(s,parts)=>{const t=sum(parts);return t>=MIN_ASK&&!(t<20*60e3&&t<(s.end-s.start)/2)};
/* minutes per website (or app) inside a question, biggest first */
const runs=(log,s,now)=>{const p=askParts(log,s,now);return(s.sites||[]).flatMap(([a,b,l])=>p.map(([x,y])=>[Math.max(a,x),Math.min(b,y),l]).filter(r=>r[1]>r[0]))};
export function askSites(log,s,now=Date.now()){const m={};runs(log,s,now).forEach(([a,b,l])=>{m[l]=(m[l]||0)+b-a});return Object.keys(m).map(l=>({l,ms:m[l]})).sort((a,b)=>b.ms-a.ms||(a.l<b.l?-1:1))}
/* learning: how often you gave a website which answer. Only a scrambled id is stored, not the website's name. 'none' = not work */
const APPS=['Google Chrome'],sid=l=>'site:'+hash(l)+hash(l+'~');
export function learn(log,labels,cat,now=Date.now()){
  const undo=[];labels.filter(l=>!APPS.includes(l)).forEach(l=>{const id=sid(l),old=log.get(id),n=Object.assign({},old&&old.n);n[cat]=(n[cat]||0)+1;log.put(ev('metric',{id,name:'site',n},now));undo.push(()=>old?log.edit(id,{n:old.n}):log.remove(id))});
  return()=>undo.forEach(f=>f());
}
export function usual(log,l){const e=log.get(sid(l));if(!e||!e.n)return null;const a=Object.entries(e.n).sort((x,y)=>y[1]-x[1]),t=a.reduce((x,y)=>x+y[1],0);return a[0][1]>=2&&a[0][1]/t>=.7?a[0][0]:null}
/* what this question probably is, when most of its minutes were at websites you always answer the same way */
export function guess(log,s,now=Date.now()){const m={};let t=0;askSites(log,s,now).forEach(({l,ms})=>{t+=ms;const u=usual(log,l);if(u)m[u]=(m[u]||0)+ms});const k=Object.keys(m).sort((a,b)=>m[b]-m[a])[0];return k&&m[k]>=t*.6?k:null}
/* websites that made up a real share of the answer (a short stop at Gmail teaches nothing) */
export const mainSites=(log,s,now=Date.now())=>{const a=askSites(log,s,now),t=a.reduce((x,y)=>x+y.ms,0);return a.filter(x=>x.ms>=t/4).map(x=>x.l)};
/* a different answer per website: pick = {name: category or 'none'}; names left out count as 'none' */
export function acceptSplit(log,id,pick,now=Date.now()){
  const s=log.get(id);if(!s)return{ok:false,error:'That suggestion is gone.'};const all=runs(log,s,now).sort((a,b)=>a[0]-b[0]),out=[];
  askParts(log,s,now).forEach(([x,y])=>{const r=all.filter(q=>q[0]>=x&&q[1]<=y);
    r.forEach((q,i)=>{const c=pick[q[2]],a=i?q[0]:x,b=i<r.length-1?r[i+1][0]:y;if(!c||c==='none')return;const l=out[out.length-1];if(l&&l.cat===c&&l.end===a)l.end=b;else out.push({cat:c,start:a,end:b})})});
  if(!out.length)return{ok:false,error:'Pick at least one.'};
  const spans=out.map(o=>ev('span',Object.assign({src:'helper'},o),now));log.remove(id,now);spans.forEach(x=>log.add(x));return{ok:true,span:spans[0],spans};
}
/* time at a research app (Chrome, ChatGPT) with no coding next to it: the tracker asks ONCE per stretch what it was, never decides */
function askAbout(log,pieces,now){
  const groups=[];let made=0;
  pieces.slice().sort((a,b)=>a.start-b.start).forEach(e=>{const g=groups[groups.length-1];if(g&&e.start-g.end<=NEAR){g.list.push(e);g.end=Math.max(g.end,e.end)}else groups.push({start:e.start,end:e.end,list:[e]})});
  groups.forEach(g=>{
    if(g.end<now-ASK_DAYS*864e5||g.end>now)return;
    const id='S:q:'+hash(String(g.start));if(log.m.has(id))return;
    /* questions made by the previous version: answered ones stay answered, waiting ones are replaced by this one */
    const parts=g.list.map(e=>[e.start,e.end,'S:ask:'+hash(e.start+'|'+e.end+'|'+e.start)]).filter(p=>!(log.m.has(p[2])&&!log.get(p[2]))).map(p=>[p[0],p[1]]);
    const s=ev('suggestion',{id,src:'helper',ask:true,cat:'',start:g.start,end:g.end,parts,note:[...new Set(g.list.flatMap(e=>String(e.desc||'').split(' + ')).filter(Boolean))].join(' + ').slice(0,60),sites:g.list.flatMap(e=>e.sites||[]).slice(0,300)},now);
    if(!worth(s,askParts(log,s,now)))return;
    log.live('suggestion').filter(x=>x.ask&&x.id.startsWith('S:ask:')&&x.start<g.end&&x.end>g.start).forEach(x=>log.remove(x.id,now));
    log.add(s);made++;
  });
  return made;
}
/* a finished block from the Mac: add exactly the part nothing covers yet. A block that grew since last time only adds what is new. */
function addFromHelper(log,e,id,area,now){
  if(log.live('span').some(s=>s.src==='helper'&&s.rev>1&&s.start<e.end&&s.end>e.start))return[];      /* you corrected this time by hand: hands off */
  const c=(catForArea(log,area)||{}).id;if(!c)return[];
  const spans=uncovered(log,e.start,e.end,now,MIN_PART).map(([start,end])=>ev('span',{cat:c,start,end,src:'helper'},now));
  if(!spans.length)return[];
  spans.forEach(s=>log.add(s));
  /* partly covered by something you logged: look again later, in case you remove that (a forgotten timer) */
  if(spans.reduce((a,s)=>a+s.end-s.start,0)<e.end-e.start-MIN_PART)return spans;
  if(!log.m.has(id))log.add(ev('suggestion',{id,src:'helper',cat:c,start:e.start,end:e.end},now));log.remove(id,now);      /* handled: this exact block never comes back */
  return spans;
}
/* calendar events become suggestions only when their title clearly names a goal area.
   A file made by the Mac helper (it says so in its header) may be added automatically when {auto:true}: finished blocks of the last 14 days,
   and only the minutes nothing else covers. Other calendar files are never added automatically. */
export const isHelperFile=text=>typeof text==='string'&&/^PRODID:-\/\/daily-tracker-helper\/\//im.test(text.slice(0,400));
/* when the Mac last recorded anything (ms), as written by the helper itself */
export const helperSeen=text=>{const m=/^X-DT-SEEN:(\d{9,11})\s*$/m.exec(String(text||''));return m?+m[1]*1000:null};
export function importICS(log,text,now=Date.now(),{auto=false}={}){
  const p=parseICS(text);if(p.error)return{ok:false,error:p.error};
  const helper=isHelperFile(text);
  let made=0,ignored=0;const added=[],unsorted=[];
  p.events.forEach(e=>{
    if(helper&&e.title==='Unsorted'){unsorted.push(e);return}
    const area=guessArea(e.title,'');if(area==='other'){ignored++;return}
    const id='S:ics:'+hash((e.uid||'')+'|'+e.start+'|'+e.end);
    if(auto&&helper&&e.end>=now-HELPER_DAYS*864e5&&e.end<=now){
      if(log.m.has(id)&&!log.get(id)){ignored++;return}
      const got=addFromHelper(log,e,id,area,now);if(got.length)added.push(...got);else ignored++;return}
    if(!suggest(log,{id,src:helper?'helper':'calendar',start:e.start,end:e.end,area,note:e.title},now)){ignored++;return}
    made++;
  });
  if(unsorted.length){const k=askAbout(log,unsorted,now);made+=k;if(!k)ignored+=unsorted.length}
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
/* visits from the signals. Phones wobble at the door, so: a second arrive changes nothing, a leave followed by another arrive within 15 minutes
   (or by another leave) is the same visit, and a leave within 5 minutes of arriving does not end it. */
export function visits(log,now=Date.now()){
  const out=[],cur={},M=6e4;
  log.live('signal').filter(s=>s.at>now-3*864e5&&s.at<=now+M).sort((a,b)=>a.at-b.at).forEach(s=>{
    let v=cur[s.place];
    if(s.type==='arrive'){
      if(v&&((v.end==null&&s.at-v.start<=3*60*M)||(v.end!=null&&(s.at-v.end<=15*M))))return;
      out.push(cur[s.place]={place:s.place,start:s.at,end:null});return}
    const ok=v&&s.at-v.start<=(v.end==null?8:4)*60*M&&(v.end==null||v.end-v.start<5*M||s.at-v.end<=60*M);
    if(ok){if(s.at>v.start)v.end=s.at}else out.push(cur[s.place]={place:s.place,start:null,end:s.at});
  });
  return out;
}
const gymLike=(log,area)=>{const g={};log.live('config').forEach(c=>(c.cats||[]).forEach(x=>{g[x.id]=x.area}));return s=>(g[s.cat]||guessArea(s.cat,s.cat))===area};
const dayKey=ms=>{const d=new Date(ms),p=n=>(n<10?'0':'')+n;return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())};
export function pairSignals(log,now=Date.now(),{auto=false,added=[]}={}){
  let made=0;
  visits(log,now).forEach(v=>{
    if(v.start==null||v.end==null||v.end-v.start<MIN_MS)return;const area=guessArea(v.place,'');if(area==='other')return;
    const id='S:sig:'+v.place+':'+v.start,pid='P:'+id,old=log.get(pid),sg=log.get(id);
    /* still there after all: make the visit longer, unless you changed it yourself */
    if(old){if(old.sigEnd===old.end&&old.start===v.start&&v.end>old.end){log.edit(pid,{end:v.end,sigEnd:v.end},now);made++}return}
    if(sg){if(v.end>sg.end){log.edit(id,{end:v.end},now);made++}return}
    if(log.m.has(id)||log.m.has(pid))return;
    const mine=gymLike(log,area),hit=log.live('span').filter(s=>s.start<v.end&&s.end>v.start);if(hit.some(s=>mine(s)&&(s.src==='phone'||Math.min(s.end,v.end)-Math.max(s.start,v.start)>=(v.end-v.start)/2)))return;      /* already logged */
    if(overlapFraction(log,v.start,v.end)>=.5){       /* the time is already logged as something else (a forgotten timer): never count it twice, but the visit still counts */
      const cfg=log.get('cfg:v1'),g=((cfg&&cfg.goals)||[{id:'gym',area:'gym',kind:'visits'}]).find(g=>g.area===area&&g.kind==='visits'),day=dayKey(v.start);
      if(auto&&g&&!log.m.has('done:'+g.id+':'+day)){log.put(ev('done',{id:'done:'+g.id+':'+day,goal:g.id,day},now));made++}return}
    if(suggest(log,{id,src:'phone',start:v.start,end:v.end,area,note:'At '+v.place},now)){made++;
      if(auto&&v.end>=now-864e5){const r=accept(log,id,{},now);if(r.ok){log.edit(r.span.id,{sigEnd:v.end},now);added.push(Object.assign({place:v.place},r.span))}}}   /* your phone said you were there: no tap needed (Undo is offered) */
  });
  return made;
}
/* only half of a visit was heard (last 24 hours): ask how long it was instead of losing it */
export function halfVisits(log,now=Date.now()){
  return visits(log,now).filter(v=>{
    const at=v.start??v.end;if(at<now-864e5)return false;const area=guessArea(v.place,'');if(area==='other')return false;
    if(v.start!=null&&v.end!=null?v.end-v.start>=MIN_MS||now-v.end<10*6e4:v.end==null&&now-v.start<3*3600e3)return false;
    const id='S:half:'+v.place+':'+at;v.id=id;v.at=at;v.known=v.start!=null&&v.end==null?'arrive':'leave';if(v.known==='leave')v.at=v.end;if(log.get(id))return false;
    const mine=gymLike(log,area),day=dayKey(at);return !log.live('span').some(s=>mine(s)&&dayKey(s.start)===day)&&!log.live('done').some(d=>d.day===day&&d.goal===area);
  });
}
const closeHalf=(log,v,now)=>log.put(ev('metric',{id:v.id,name:'half'},now));      /* removing this record asks again */
export function answerHalf(log,v,minutes,now=Date.now()){
  if(!minutes){closeHalf(log,v,now);return{ok:true,span:null}}const c=(catForArea(log,guessArea(v.place,''))||{}).id;if(!c)return{ok:false,error:'You have no category for this.'};
  const len=minutes*6e4,start=v.known==='arrive'?v.at:v.at-len,span=ev('span',{id:'P:'+v.id,cat:c,start,end:Math.min(now,start+len),src:'phone'},now);closeHalf(log,v,now);log.put(span);return{ok:true,span};
}

/* ---------- decisions ---------- */
export const pending=(log,now=Date.now())=>log.live('suggestion').filter(s=>s.end<=now&&(!s.ask||(s.end>now-ASK_DAYS*864e5&&worth(s,askParts(log,s,now))))).sort((a,b)=>b.end-a.end);
export function accept(log,id,{start,end,cat}={},now=Date.now()){
  const s=log.get(id);if(!s)return{ok:false,error:'That suggestion is gone.'};
  const st=start==null?s.start:start,en=end==null?s.end:end,c=cat||s.cat;
  if(!c)return{ok:false,error:'Pick what it was.'};
  if(!(en>st)||en>now+60000||en-st>MAXLEN)return{ok:false,error:'Check the times.'};
  if(s.ask){                                                       /* a question: every piece that is still free, never the breaks between them */
    const parts=start==null&&end==null?askParts(log,s,now):uncovered(log,st,en,now,60e3);
    log.remove(id,now);if(!parts.length)return{ok:false,error:'You already logged this time.'};
    const spans=parts.map(([a,b])=>ev('span',{cat:c,start:a,end:b,src:'helper'},now));spans.forEach(x=>log.add(x));
    return{ok:true,span:spans[0],spans};
  }
  if(overlapFraction(log,st,en)>=.5){log.remove(id,now);return{ok:false,error:'You already logged this time.'}}
  const span=ev('span',{...(s.src==='phone'?{id:'P:'+id}:{}),cat:c,start:st,end:en,src:s.src==='helper'?'helper':s.src==='phone'?'phone':'suggested'},now);s.src==='phone'?log.put(span):log.add(span);log.remove(id,now);return{ok:true,span};
}
export const dismiss=(log,id,now=Date.now())=>log.remove(id,now)?{ok:true}:{ok:false};
