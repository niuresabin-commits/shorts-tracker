/* "dev 3h", "gym 1h yesterday", "study 2-4pm", "dev 90m monday": typed shorthand -> a time span. Never throws. */
import {areaMap} from './derive.js';
import {guessArea} from './areas.js';
const DAYS=['sun','mon','tue','wed','thu','fri','sat'],FULL=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
const pad=n=>n<10?'0'+n:''+n;
const keyOf=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const atMin=(day,min)=>{const d=new Date(day.getFullYear(),day.getMonth(),day.getDate(),0,0,0,0);d.setMinutes(min);return d.getTime()};
const ALIASES={dev:'dev',develop:'dev',developing:'dev',code:'dev',coding:'dev',programming:'dev',build:'dev',building:'dev',study:'study',studying:'study',learn:'study',learning:'study',read:'study',reading:'study',revision:'study',gym:'gym',workout:'gym',lift:'gym',lifting:'gym',run:'gym',running:'gym',shorts:'content',short:'content',edit:'content',editing:'content',content:'content',clips:'content',outreach:'work',work:'work',sales:'work'};
export function resolveCat(word,cats){
  const w=String(word||'').toLowerCase().trim();if(w.length<2)return null;
  const byId=cats.find(c=>String(c.id).toLowerCase()===w);if(byId)return byId;
  const exact=cats.find(c=>String(c.n).toLowerCase()===w);if(exact)return exact;
  const starts=cats.find(c=>String(c.n).toLowerCase().startsWith(w)||String(c.n).toLowerCase().split(/\s+/).some(t=>t.startsWith(w)&&w.length>=3));if(starts)return starts;
  const area=ALIASES[w]||(guessArea(w,'')!=='other'?guessArea(w,''):null);
  if(area){const inArea=cats.filter(c=>c.area===area);if(inArea.length)return inArea.find(c=>String(c.n).toLowerCase().includes(w))||inArea[0]}
  return null;
}
const parseTime=(h,m,ap)=>{let hh=+h,mm=m==null||m===''?0:+m;if(mm>59||hh>24)return null;if(ap){ap=ap[0];if(hh<1||hh>12)return null;if(ap==='p'&&hh<12)hh+=12;if(ap==='a'&&hh===12)hh=0}return{h:hh,m:mm,ap:!!ap}};
export function parseQuick(text,now,cats){
  try{
    let t=String(text==null?'':text).toLowerCase().replace(/\s+/g,' ').trim();
    if(!t||t.length>80)return{ok:false,error:'Type something like "dev 3h" or "gym 1h yesterday".'};
    const today=new Date(now);today.setHours(0,0,0,0);let day=new Date(today),dayWord='';
    let m;
    if((m=t.match(/\b(yesterday|yday)\b/))){day=new Date(today.getFullYear(),today.getMonth(),today.getDate()-1);t=t.replace(m[0],' ');dayWord='yesterday'}
    else if((m=t.match(/\btoday\b/))){t=t.replace(m[0],' ')}
    else{const w=t.match(/\b(?:on |last )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)\b/);
      if(w){const i=DAYS.indexOf(w[1].slice(0,3));let back=(today.getDay()-i+7)%7;day=new Date(today.getFullYear(),today.getMonth(),today.getDate()-back);t=t.replace(w[0],' ');dayWord=w[1]}}
    const isToday=keyOf(day)===keyOf(today);
    let start=null,end=null,approx=false;
    const range=t.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?\s*(?:-|–|—|to|until)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?(?!\d)/);
    if(range){
      let a=parseTime(range[1],range[2],range[3]),b=parseTime(range[4],range[5],range[6]);
      if(!a||!b)return{ok:false,error:'I could not read that time range.'};
      if(!a.ap&&b.ap){const bb=b.h;a=parseTime(range[1],range[2],range[6]);if(a&&(a.h*60+a.m)>(b.h*60+b.m)){a=parseTime(range[1],range[2],(range[6]||'')[0]==='p'?'am':'pm')}}
      if(!a)return{ok:false,error:'I could not read that time range.'};
      let s=a.h*60+a.m,e=b.h*60+b.m;if(e<=s)e+=24*60;
      if(e-s>16*60)return{ok:false,error:'That is more than 16 hours. Check the times.'};
      start=atMin(day,s);end=atMin(day,e);t=t.replace(range[0],' ');
      if(end>now+60000)return{ok:false,error:'That time has not happened yet.'};
    }else{
      const dur=t.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b\s*(?:(\d{1,2})\s*(?:m|min|mins|minutes)?\b)?|(\d+(?:\.\d+)?)\s*(?:m|min|mins|minutes)\b|\b(\d+)h(\d{1,2})\b/);
      if(!dur)return{ok:false,error:'How long? For example "dev 3h", "study 45m" or "gym 2-3:30pm".'};
      let mins;
      if(dur[4]!==undefined)mins=+dur[4]*60+ +dur[5];else if(dur[1]!==undefined)mins=+dur[1]*60+(dur[2]?+dur[2]:0);else mins=+dur[3];
      t=t.replace(dur[0],' ');
      if(!(mins>=1))return{ok:false,error:'That is less than a minute.'};
      if(mins>16*60)return{ok:false,error:'That is more than 16 hours. Check the number.'};
      if(isToday){end=now;start=now-Math.round(mins*60000)}
      else{start=atMin(day,9*60);end=start+Math.round(mins*60000);approx=true}
    }
    const word=t.replace(/\b(on|for|of|at|the|my|spent|did|i)\b/g,' ').replace(/[^a-z\s]/g,' ').replace(/\s+/g,' ').trim();
    if(!word)return{ok:false,error:'Which category? For example dev, study or gym.'};
    const cat=word.split(' ').map(w=>resolveCat(w,cats)).find(Boolean)||resolveCat(word,cats);
    if(!cat)return{ok:false,error:'I do not know "'+word.slice(0,20)+'". Try one of: '+cats.slice(0,6).map(c=>c.n).join(', ')+'.'};
    return{ok:true,cat:String(cat.id),catName:cat.n,start,end,day:keyOf(day),approx,minutes:Math.round((end-start)/60000)};
  }catch(e){return{ok:false,error:'I could not read that.'}}
}
export function catsFromLog(log){
  const m=areaMap(log),cfg=log.live('config').filter(c=>Array.isArray(c.cats)).sort((a,b)=>a.ts-b.ts).pop();
  return cfg?cfg.cats.map(c=>({id:c.id,n:c.n,area:c.area})):[];
}
