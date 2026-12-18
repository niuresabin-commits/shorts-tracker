/* What the app notices. Local, plain statistics, nothing sent anywhere.
   Rules: say nothing unless there is enough data; show the sample size; never claim cause; stay kind (no "you failed"). */
import {secondsByDayArea,addk,fk,key,validKey,weekDays} from './derive.js';
import {getConfig,dayMode} from './config.js';
import {frozen} from './streak.js';
import {planFor} from './plan.js';
import {dur} from './format.js';
const H=3600,DOW=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

/* one row per finished day since the first day with any data; paused days are marked so they are never counted as "zero" */
export function history(log,today,now){
  const cfg=getConfig(log),sba=secondsByDayArea(log,now),areas=cfg.goals.map(g=>g.area);
  const keys=Object.keys(sba).filter(validKey).sort();if(!keys.length)return{cfg,sba,areas,days:[]};
  const days=[];
  for(let d=keys[0];d<today;d=addk(d,1)){
    const m=dayMode(log,d,cfg),paused=frozen(log,d)||m.paused,by=sba[d]||{};
    let sec=0;areas.forEach(a=>{sec+=by[a]||0});
    days.push({day:d,dow:fk(d).getDay(),paused,sec,by,mode:m.id});
  }
  return{cfg,sba,areas,days};
}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
export function pearson(xs,ys){
  const n=xs.length;if(n<2)return null;const mx=mean(xs),my=mean(ys);let sxy=0,sxx=0,syy=0;
  for(let i=0;i<n;i++){const dx=xs[i]-mx,dy=ys[i]-my;sxy+=dx*dy;sxx+=dx*dx;syy+=dy*dy}
  if(sxx<1e-12||syy<1e-12)return null;return sxy/Math.sqrt(sxx*syy);
}
/* which weekday is usually strongest. Needs 4+ ordinary days for every weekday (about a month). */
export function weekdayPattern(hist){
  const by=[[],[],[],[],[],[],[]];hist.days.filter(d=>!d.paused).slice(-70).forEach(d=>by[d.dow].push(d.sec/H));
  if(by.some(a=>a.length<4))return null;
  const avg=by.map(mean),order=avg.map((v,i)=>i).sort((a,b)=>avg[b]-avg[a]),best=order[0],worst=order[6];
  if(avg[best]<0.5||avg[best]-avg[worst]<0.5||avg[best]<1.3*avg[worst])return{steady:true,n:by.reduce((s,a)=>s+a.length,0)};
  return{steady:false,best:{dow:best,name:DOW[best],h:avg[best]},worst:{dow:worst,name:DOW[worst],h:avg[worst]},n:by.reduce((s,a)=>s+a.length,0)};
}
/* "after a day of X, the next day tends to be more/less": same-pair days only (both days ordinary), 4+ weeks, and a clear effect.
   Six areas are compared, so the bar is high (|r| >= .45) to keep chance findings out. Wording stays "tends to", never "causes". */
export function nextDayEffects(hist,names){
  const out=[],MIN_N=28,MIN_R=.45;
  const dd=hist.days;
  hist.areas.forEach(a=>{
    const xs=[],ys=[];
    for(let i=0;i+1<dd.length;i++){const p=dd[i],q=dd[i+1];if(p.paused||q.paused)continue;
      let other=0;hist.areas.forEach(b=>{if(b!==a)other+=q.by[b]||0});xs.push((p.by[a]||0)/H);ys.push(other/H)}
    if(xs.length<MIN_N)return;const r=pearson(xs,ys);if(r==null||Math.abs(r)<MIN_R)return;
    /* the size of the difference in plain hours: next-day average after an above-average day minus after a below-average day */
    const mx=mean(xs),hi=[],lo=[];xs.forEach((x,i)=>(x>mx?hi:lo).push(ys[i]));
    if(!hi.length||!lo.length)return;const diff=mean(hi)-mean(lo);if(Math.abs(diff)<0.5)return;
    out.push({area:a,name:names[a]||a,r,n:xs.length,diffH:diff});
  });
  return out.sort((u,v)=>Math.abs(v.r)-Math.abs(u.r));
}
/* days since each goal's area was last used (ordinary days only count, so a rest day never makes a gap) */
export function quiet(hist,today,now){
  const res=[];const cfg=hist.cfg;
  cfg.goals.forEach(g=>{
    let gap=0,seen=false;
    const todaySec=(hist.sba[today]||{})[g.area]||0;if(todaySec>0)return;
    for(let i=hist.days.length-1;i>=0;i--){const d=hist.days[i];if(d.paused)continue;if((d.by[g.area]||0)>0){seen=true;break}gap++}
    if(seen&&gap>=4&&g.weekly>0)res.push({goal:g.id,name:g.n,days:gap});
  });
  return res.sort((a,b)=>b.days-a.days);
}
/* the review of the last full week (Monday to Sunday) */
export function weeklyReview(log,today,now=Date.now()){
  const thisMon=weekDays(today)[0],lastSun=addk(thisMon,-1),prevSun=addk(thisMon,-8);
  const hist=history(log,addk(today,0),now);
  const first=hist.days.length?hist.days[0].day:null;
  const wk=weekDays(lastSun);if(!first||wk[6]<first)return null;
  const plan=planFor(log,lastSun,now);
  const rows=hist.days.filter(d=>d.day>=wk[0]&&d.day<=wk[6]);
  const total=rows.reduce((s,d)=>s+d.sec,0)/H,pw=weekDays(prevSun),prevTotal=hist.days.filter(d=>d.day>=pw[0]&&d.day<=pw[6]).reduce((s,d)=>s+d.sec,0)/H;
  const active=rows.filter(d=>!d.paused),kept=active.filter(d=>d.sec>=dayMode(log,d.day,hist.cfg).floorH*H-1e-6).length;
  const goals=plan.goals.filter(g=>g.state!=='off').map(g=>({id:g.id,name:g.n,kind:g.kind,done:g.done,target:g.target,hit:g.done>=g.target-1e-9}));
  const best=rows.slice().sort((a,b)=>b.sec-a.sec)[0];
  const special=rows.filter(d=>d.mode!=='normal').map(d=>d.mode);
  const hit=goals.filter(g=>g.hit).length;
  let line='Last week: '+dur(total)+' logged. Goals met: '+hit+' of '+goals.length+'. Days kept: '+kept+' of '+active.length+'.';
  if(best&&best.sec>0)line+=' Best day: '+DOW[best.dow]+' ('+dur(best.sec/H)+').';
  if(prevTotal>0&&total>0){const pct=Math.round((total-prevTotal)/prevTotal*100);if(Math.abs(pct)>=10)line+=' That is '+Math.abs(pct)+'% '+(pct>0?'more':'less')+' than the week before.'}
  if(special.length)line+=' Some days were not normal ('+[...new Set(special)].join(', ')+'), so the targets were adjusted.';
  return{from:wk[0],to:wk[6],totalH:total,prevH:prevTotal,kept,activeDays:active.length,goals,hit,best:best&&best.sec>0?{day:best.day,h:best.sec/H}:null,line};
}
/* the few things worth saying right now, most useful first, at most 3 */
/* logged seconds inside [a,b) from finished blocks and the running timer */
function loggedBetween(log,a,b){
  let sec=0;const add=(s,e)=>{const lo=Math.max(a,s),hi=Math.min(b,e);if(hi>lo)sec+=(hi-lo)/1000};
  log.live('span').forEach(x=>{if(typeof x.start==='number'&&typeof x.end==='number')add(x.start,x.end)});
  log.live('timer').forEach(t=>(t.segs||[]).forEach(g=>{if(Array.isArray(g)&&typeof g[0]==='number')add(g[0],g[1]==null?Math.min(b,g[0]+12*36e5):g[1])}));
  return sec;
}
/* this week so far vs the same moment last week (kind, factual; only when the difference is real) */
export function weekSoFar(log,today,now=Date.now()){
  const mon=fk(weekDays(today)[0]).getTime(),wk=7*864e5;
  const cur=loggedBetween(log,mon,now)/H,prev=loggedBetween(log,mon-wk,now-wk)/H;
  if(prev<=0||Math.abs(cur-prev)<0.5)return null;
  return{cur,prev,diff:cur-prev};
}
/* yesterday compared with the same weekday in earlier weeks (ordinary days only: rest/sick days do not count) */
export function yesterdayVsUsual(hist){
  const restIds=new Set(hist.cfg.modes.filter(m=>m.paused).map(m=>m.id)),days=hist.days;if(!days.length)return null;
  const y=days[days.length-1];if(restIds.has(y.mode)||y.sec<=0)return null;
  const same=days.slice(0,-1).filter(d=>d.dow===y.dow&&!restIds.has(d.mode)).slice(-8);
  if(same.length<3)return null;
  const best=Math.max(...same.map(d=>d.sec));
  return y.sec>best?{name:DOW[y.dow],h:y.sec/H,weeks:same.length}:null;
}
export function noticed(log,today,now=Date.now()){
  const hist=history(log,today,now),names={};hist.cfg.goals.forEach(g=>{names[g.area]=g.n});
  const items=[];
  let plan;try{plan=planFor(log,today,now)}catch(e){return[]}
  plan.goals.forEach(g=>{
    if(g.kind==='time'&&g.state!=='done'&&g.state!=='off'&&g.state!=='missed'&&g.leftDays>0&&g.target>0&&g.forecast<0.85*g.target&&g.done>0)
      items.push({id:'pace:'+g.id,w:3,text:g.n+': at this pace the week ends near '+dur(g.forecast)+' of '+dur(g.target)+'.'});
  });
  const y=yesterdayVsUsual(hist);
  if(y)items.push({id:'best-yday',w:2.5,good:true,text:'Yesterday ('+dur(y.h)+') was your best '+y.name+' in '+y.weeks+' weeks.'});
  const ws=weekSoFar(log,today,now);
  if(ws)items.push({id:'week-so-far',w:ws.diff>0?2.4:2.2,good:ws.diff>0,text:'This week so far: '+dur(ws.cur)+', '+dur(Math.abs(ws.diff))+(ws.diff>0?' ahead of':' behind')+' the same point last week.'});
  quiet(hist,today,now).slice(0,2).forEach(q=>items.push({id:'quiet:'+q.goal,w:2,text:'No '+q.name+' for '+q.days+' ordinary days.'}));
  const wp=weekdayPattern(hist);
  if(wp&&!wp.steady)items.push({id:'weekday',w:1,text:wp.best.name+'s are your strongest day (about '+dur(wp.best.h)+'); '+wp.worst.name+'s about '+dur(wp.worst.h)+'. Based on '+wp.n+' ordinary days.'});
  const ne=nextDayEffects(hist,names)[0];
  if(ne)items.push({id:'next:'+ne.area,w:1,text:'After a stronger '+ne.name+' day, the next day tends to have about '+dur(Math.abs(ne.diffH))+(ne.diffH>0?' more':' less')+' of everything else. Based on '+ne.n+' days. A pattern, not a cause.'});
  return items.sort((a,b)=>b.w-a.w).slice(0,3);
}
