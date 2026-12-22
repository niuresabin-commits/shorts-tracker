/* Things you have planned: a party, going out, a holiday, an exam. Typed in one line, kept as days and clock times (so they stay right when clocks change).
   {n, day, to, from, till, open, off}: from/till are minutes since midnight (till may pass 1440 = after midnight), from null = no time set,
   open = no end time was given (till is a guess), off = days off (they count as Rest, so the streak is protected). */
import {ev} from './events.js';
import {key,fk,addk,validKey,mondayOf} from './derive.js';
import {hourGrid} from './dash.js';
import {setMode} from './config.js';
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'],WD=['sun','mon','tue','wed','thu','fri','sat'];
const MO='(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WDAY='(?:sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)';
const DATE='(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}(?:st|nd|rd|th)?(?: of)? '+MO.replace('(','(?:')+'(?: 20\\d\\d)?|'+MO.replace('(','(?:')+' \\d{1,2}(?:st|nd|rd|th)?(?![\\d:.]| ?[ap]m)|\\d{1,2}/\\d{1,2}(?:/(?:20)?\\d\\d)?|\\d{1,2}(?:st|nd|rd|th)|today|tonight|tomorrow|tmrw|tmr|(?:(?:this|next) )?'+WDAY+'|in \\d{1,3} (?:days?|weeks?))';
const mk=(y,m,d)=>{const x=new Date(y,m,d);return x.getMonth()===m&&x.getDate()===d?key(x):null};
/* one date word -> a day; from = the earliest day it may mean */
function dateOf(s,today,from=today){
  s=s.toLowerCase();let m;const t=fk(from),y=t.getFullYear();
  if(validKey(s))return s;
  if(s==='today'||s==='tonight')return today;if(/^(tomorrow|tmrw|tmr)$/.test(s))return addk(today,1);
  if((m=/^in (\d+) (day|week)/.exec(s)))return addk(today,+m[1]*(m[2]==='week'?7:1));
  if((m=/^(\d{1,2})\/(\d{1,2})(?:\/(\d+))?$/.exec(s))){if(m[3])return mk(+m[3]%100+2000,m[2]-1,+m[1]);const a=mk(y,m[2]-1,+m[1]);return a&&a<from?mk(y+1,m[2]-1,+m[1]):a}
  let d,mo,yr;
  if((m=new RegExp('^(\\d{1,2})(?:st|nd|rd|th)?(?: of)? '+MO+'(?: (20\\d\\d))?$').exec(s))){d=+m[1];mo=m[2];yr=m[3]}
  else if((m=new RegExp('^'+MO+' (\\d{1,2})').exec(s))){mo=m[1];d=+m[2]}
  if(mo){const i=MONTHS.indexOf(mo.slice(0,3));if(yr)return mk(+yr,i,d);const a=mk(y,i,d);return !a||a<from?mk(y+1,i,d):a}
  if((m=/^(\d{1,2})(?:st|nd|rd|th)$/.exec(s))){for(let i=0;i<13;i++){const a=mk(y,t.getMonth()+i-(t.getMonth()+i>11?12:0),+m[1]),b=t.getMonth()+i>11?mk(y+1,t.getMonth()+i-12,+m[1]):a;if(b&&b>=from)return b}return null}
  if((m=/^(?:(this|next) )?([a-z]{3})/.exec(s))){const w=WD.indexOf(m[2]);if(w<0)return null;
    if(m[1]==='next'){const mon=mondayOf(fk(today));mon.setDate(mon.getDate()+7+(w+6)%7);return key(mon)}
    return addk(from,(w-t.getDay()+7)%7)}
  return null;
}
const EVENING=/\b(party|dinner|drinks?|pub|club(?:bing)?|night|cinema|movie|film|concert|gig|date|tonight|evening)\b/i,AWAY=/\b(holidays?|vacation|trip|away|abroad|travel(?:l?ing)?|festival|day off|days off|off)\b/i;
export function parsePlan(text,now=Date.now()){
  try{
    let t=String(text==null?'':text).replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();const raw=t;
    if(!t||t.length>120)return{ok:false,error:'Type something like "party sat 8pm".'};
    const today=key(new Date(now)),X=s=>new RegExp(s,'i'),SEP=' ?(?:-|to|until|till) ?';let day=null,to=null,m;
    const cut=()=>{t=(t.slice(0,m.index)+' ~ '+t.slice(m.index+m[0].length)).replace(/ +/g,' ')};
    if((m=X('\\b(?:from |on )?(\\d{1,2})(?:st|nd|rd|th)?'+SEP+'(\\d{1,2}(?:st|nd|rd|th)? '+MO+')\\b').exec(t))){       /* 27-30 dec */
      to=dateOf(m[2],today);day=to&&mk(+to.slice(0,4),+to.slice(5,7)-1,+m[1]);if(!day||!to||day>to)return{ok:false,error:'I could not read those dates.'};cut()}
    else if((m=X('\\b(?:from |on )?('+DATE+')'+SEP+'('+DATE+')(?![\\w/])').exec(t))){day=dateOf(m[1],today);to=day&&dateOf(m[2],today,day);if(!day||!to)return{ok:false,error:'I could not read those dates.'};cut()}
    else if((m=/\b(?:on |at )?(?:(this|next) |the )?weekend\b/i.exec(t))){day=dateOf((m[1]||'').toLowerCase()==='next'?'next sat':'sat',today);to=addk(day,1);if(fk(today).getDay()===0&&!m[1]){day=to=today}cut()}
    else if((m=X('(?:^|[\\s~])(?:from |on )?(?:the )?('+DATE+')(?![\\w/])').exec(t))){day=dateOf(m[1],today);if(!day)return{ok:false,error:'That date does not exist.'};cut()}
    if((m=/\bfor (\d{1,2}|a|an|one|two|three) (day|week|night)s?\b/i.exec(t))){const n=({a:1,an:1,one:1,two:2,three:3})[m[1].toLowerCase()]||+m[1];if(!day)day=today;to=addk(day,m[2].toLowerCase()==='week'?n*7-1:m[2].toLowerCase()==='night'?n:n-1);cut()}
    /* times */
    let from=null,till=null,open=false;const eve=EVENING.test(raw),TM='(\\d{1,2})(?:[:.](\\d{2}))? ?(am|pm)?';
    const mins=(h,mm,ap)=>{const H=+h,M=+(mm||0);if(M>59||H>24||(ap&&(H<1||H>12)))return null;
      if(ap)return(H%12+(ap.toLowerCase()==='pm'?12:0))*60+M;
      if(h.length<2&&H>=1&&(H<8||(eve&&H<12)))return(H+12)*60+M;                       /* "at 7" is 19:00; "07:00" stays morning */
      if(eve&&(H===10||H===11)&&!mm)return(H+12)*60;return H*60+M};
    const bad={ok:false,error:'I could not read that time.'};
    if((m=X('(?:^|[\\s~])(?:from |at )?'+TM+SEP+TM+'(?![\\w:])').exec(t))){
      const [,h1,m1,a1,h2,m2,a2]=m;from=mins(h1,m1,a1);if(from==null)return bad;
      if(!a1&&a2){const b=mins(h2,m2,a2),p=mins(h1,m1,a2),q=mins(h1,m1,a2.toLowerCase()==='pm'?'am':'pm');if(b==null)return bad;from=+h1>12?from:p!=null&&p<b?p:q}
      if(from==null)return bad;
      if(a2){till=mins(h2,m2,a2);if(till==null)return bad;if(till<=from)till+=1440}
      else{const e=+h2*60+ +(m2||0);if(+h2>24||+(m2||0)>59)return bad;till=[e,e+720,e+1440].find(x=>x>from&&(+h2<=12||x!==e+720));if(till==null)return bad}
      if(till-from>18*60)return{ok:false,error:'That is more than 18 hours. Check the times.'};cut();
    }else if((m=X('(?:^|[\\s~])at '+TM+'(?![\\w:])').exec(t))||(m=X('(?:^|[\\s~])(\\d{1,2})(?:[:.](\\d{2}))? ?(am|pm)\\b').exec(t))||(m=/(?:^|[\s~])(\d{1,2}):(\d{2})(?![\w:])/.exec(t))){from=mins(m[1],m[2],m[3]);if(from==null)return bad;cut()}
    else if((m=/\b(?:at )?(noon|midday|midnight)\b/i.exec(t))){from=/midnight/i.test(m[1])?1440:720;cut()}
    else if((m=/\b(?:in the |this )?(morning|afternoon|evening)\b/i.exec(t))){[from,till]={morning:[540,720],afternoon:[780,1020],evening:[1080,1320]}[m[1].toLowerCase()];cut()}
    else if(/\btonight\b/i.test(raw)){from=1140;open=true}
    if(from===1440){from=1439;till=1560;open=true}
    if((m=/\bfor (\d+(?:\.\d+)?) ?(h|hrs?|hours?|m|mins?|minutes?)\b/i.exec(t))&&from!=null){till=from+Math.round(+m[1]*(m[2][0].toLowerCase()==='h'?60:1));cut();if(till-from>18*60||till<=from)return bad}
    if(from!=null&&till==null){till=from+(eve?240:120);open=true}
    if(!day&&from==null)return{ok:false,error:'When is it? For example "party sat 8pm" or "holiday 27 dec to 2 jan".'};
    const at=(d,x)=>{const q=fk(d);q.setMinutes(x);return q.getTime()};
    if(!day)day=at(today,from)>now?today:addk(today,1);
    else if(day===today&&from!=null&&at(today,till)<=now&&/\b(sun|mon|tue|wed|thu|fri|sat)/i.test(raw)&&!/\b(today|tonight)\b/i.test(raw))day=addk(day,7);
    if(!to||to<day)to=day;
    if(to<today||(to===today&&from!=null&&at(day,till)<=now))return{ok:false,error:'That is already over.'};
    if(day>addk(today,800))return{ok:false,error:'That is too far away. Check the year.'};if(to>addk(day,60))return{ok:false,error:'That is longer than two months. Check the dates.'};
    let n=t.replace(/~/g,' ').replace(/\s+/g,' ').trim();for(let p='';p!==n;){p=n;n=n.replace(/^(?:on|at|from|the|to|for|this|and|i have|i've got|there is|,|\.|-)(?= |$)/i,'').replace(/(?:^| |(?=[,.-]))(?:on|at|from|to|for|the|this|is|,|\.|-)$/i,'').trim()}
    if(!n)return{ok:false,error:'What is it? For example "party sat 8pm".'};
    n=n[0].toUpperCase()+n.slice(1,60);
    return{ok:true,plan:{n,day,to,from,till,open,off:from==null&&AWAY.test(n)}};
  }catch(e){return{ok:false,error:'I could not read that.'}}
}
export const good=p=>!!p&&validKey(p.day)&&validKey(p.to)&&p.to>=p.day&&(p.from==null||(p.from>=0&&p.till>p.from));
export const addPlan=(log,p,now=Date.now())=>log.put(ev('plan',Object.assign({},p),now));
const endMs=p=>{const q=fk(p.to);q.setMinutes(p.from==null?1440:p.till);return q.getTime()};
/* what is still to come (or happening), soonest first */
export const upcoming=(log,now=Date.now())=>log.live('plan').filter(p=>good(p)&&endMs(p)>now).sort((a,b)=>a.day<b.day?-1:a.day>b.day?1:(a.from??-1)-(b.from??-1)||(a.id<b.id?-1:1));
/* taking away days off that already passed must not break the streak they protected: write those days down as Rest first */
export function keepPast(log,p,today,now=Date.now()){if(!p||!p.off||!good(p))return;for(let d=p.day;d<today&&d<=p.to;d=addk(d,1))if(!log.get('mode:'+d))setMode(log,d,'rest',now)}
/* minutes of a day that a plan takes: pieces [a,b] within 0..1440 */
export function piecesOn(p,day){
  if(p.from==null)return p.off&&p.day<=day&&day<=p.to?[[0,1440]]:[];
  const out=[];if(p.day<=day&&day<=p.to)out.push([p.from,Math.min(1440,p.till)]);
  const y=addk(day,-1);if(p.till>1440&&p.day<=y&&y<=p.to)out.push([0,p.till-1440]);return out;
}
export const plansOn=(log,day)=>log.live('plan').filter(p=>good(p)&&((p.day<=day&&day<=p.to)||piecesOn(p,day).length)).sort((a,b)=>(a.from??-1)-(b.from??-1));
export const clashes=(log,p)=>p.from==null?[]:plansOn(log,p.day).filter(q=>q.id!==p.id&&piecesOn(q,p.day).some(([a,b])=>a<p.till&&b>p.from));
/* the next days, hour by hour: use = how often you usually work then (0..1, from the last 4 weeks, half this weekday and half every day), plan = minutes taken */
export const DAY_FROM=8,DAY_TO=23,FREE=.4;
export function outlook(log,today,now,n=7){
  let rows=hourGrid(log,addk(today,-1),now,28);const f=rows.findIndex(r=>r.min.some(m=>m>=5));rows=f<0?[]:rows.slice(f);
  const known=rows.length>=7,all=Array(24).fill(0),wd=Array.from({length:7},()=>({n:0,h:Array(24).fill(0)}));
  rows.forEach(r=>{const w=wd[fk(r.day).getDay()];w.n++;r.min.forEach((m,h)=>{if(m>=15){all[h]++;w.h[h]++}})});
  const share=all.map(x=>rows.length?x/rows.length:0),nowH=new Date(now);
  const days=Array.from({length:n},(_,i)=>{const day=addk(today,i),w=wd[fk(day).getDay()],plan=Array(24).fill(0),ps=plansOn(log,day),off=ps.some(p=>p.off);
    ps.forEach(p=>piecesOn(p,day).forEach(([a,b])=>{for(let h=Math.floor(a/60);h<24&&h*60<b;h++)plan[h]=Math.min(60,plan[h]+Math.min(b,h*60+60)-Math.max(a,h*60))}));
    const use=share.map((s,h)=>!known||off?0:w.n?(s+w.h[h]/w.n)/2:s),free=[];
    for(let h=Math.max(DAY_FROM,i===0?nowH.getHours()+(nowH.getMinutes()>0?1:0):0);h<DAY_TO;h++)if(!plan[h]&&use[h]<FREE){const l=free[free.length-1];if(l&&l[1]===h)l[1]=h+1;else free.push([h,h+1])}
    return{day,use,plan,plans:ps,off,free:free.filter(([a,b])=>b-a>=2)}});
  let part=null;if(known){const avg=(a,b)=>share.slice(a,b).reduce((x,y)=>x+y,0)/(b-a);part=[['Mornings',8,12],['Afternoons',12,17],['Evenings',17,22]].map(([w,a,b])=>({w,u:avg(a,b)})).sort((x,y)=>x.u-y.u)[0].w}
  return{days,known,part};
}
