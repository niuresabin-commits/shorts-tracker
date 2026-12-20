/* Numbers for the Log dashboard. Pure functions over the log; the screen only draws them. */
import {secondsByDay,intervals,key,fk,addk,ad} from './derive.js';
const H=3600;
export const lastDays=(today,n)=>Array.from({length:n},(_,i)=>addk(today,i-(n-1)));
/* one column per day: hours in total and per category */
export function dayStack(log,today,now,n=7){
  const by=secondsByDay(log,now);
  return lastDays(today,n).map(day=>{const o=by[day]||{},cats={};let t=0;Object.keys(o).forEach(c=>{cats[c]=o[c]/H;t+=o[c]/H});return{day,total:t,cats}});
}
/* hours per category over the given columns, biggest first */
export function catTotals(stack){
  const m={};stack.forEach(d=>Object.keys(d.cats).forEach(c=>{m[c]=(m[c]||0)+d.cats[c]}));
  return Object.keys(m).map(cat=>({cat,h:m[cat]})).filter(x=>x.h>1e-6).sort((a,b)=>b.h-a.h);
}
/* daily hours for n days plus a 7-day trailing average (days before the first logged day are left out of the average's window) */
export function trend(log,today,now,n=28){
  const by=secondsByDay(log,now),days=lastDays(today,n+6),h=days.map(d=>Object.values(by[d]||{}).reduce((a,b)=>a+b,0)/H);
  const first=days.findIndex(d=>by[d]),out=[];
  for(let i=6;i<days.length;i++){const lo=Math.max(i-6,first<0?i:first),w=h.slice(lo,i+1);out.push({day:days[i],h:h[i],avg:w.length?w.reduce((a,b)=>a+b,0)/w.length:0,has:first>=0&&i>=first})}
  return out;
}
/* minutes logged in each clock hour (0-23, device-local) for each of the last n days */
export function hourGrid(log,today,now,n=7){
  const days=lastDays(today,n),rows=days.map(day=>({day,min:Array(24).fill(0)})),at={};rows.forEach(r=>{at[r.day]=r});
  intervals(log,now).forEach(({start,end})=>{
    let x=new Date(start);x.setMinutes(0,0,0);
    for(let guard=0;x.getTime()<end&&guard<800;guard++){
      const nx=new Date(x.getTime());nx.setHours(nx.getHours()+1);                 /* DST-safe: step by the clock, not by 3600 s */
      const lo=Math.max(start,x.getTime()),hi=Math.min(end,nx.getTime()),r=at[key(x)];
      if(r&&hi>lo)r.min[x.getHours()]+=(hi-lo)/60000;
      x=nx;
    }
  });
  return rows;
}
/* When you work, from the last n days: the busiest clock hour, how many of those days you worked in it, and the window that holds the middle 80% of your time */
export function rhythm(log,today,now,n=28){
  const rows=hourGrid(log,today,now,n),tot=Array(24).fill(0),act=Array(24).fill(0);
  rows.forEach(r=>r.min.forEach((m,i)=>{tot[i]+=m;if(m>=5)act[i]++}));
  const all=tot.reduce((a,b)=>a+b,0);if(all<120)return null;
  let pk=0;for(let i=1;i<24;i++)if(tot[i]>tot[pk]||(tot[i]===tot[pk]&&act[i]>act[pk]))pk=i;
  let c=0,lo=0,hi=23;for(let i=0;i<24;i++){c+=tot[i];if(c>=all*0.1){lo=i;break}}c=0;for(let i=0;i<24;i++){c+=tot[i];if(c>=all*0.9){hi=i;break}}
  return{pk,daysActive:act[pk],days:rows.filter(r=>r.min.some(m=>m>=5)).length,n,lo,hi:hi+1,all};
}
/* colours follow the category, never its rank: the nth category in the user's list always gets the nth colour (8 validated slots; the rest share a neutral) */
export const SLOTS=['#257de0','#f47230','#00b894','#f2a600','#ee7fac','#008a17','#6a4ce2','#ec4647'],NEUTRAL='#9aa0a6';
export function colorMap(catList,extraIds=[]){
  const m={};catList.forEach((c,i)=>{m[c.id]=i<SLOTS.length?SLOTS[i]:NEUTRAL});extraIds.forEach(id=>{if(!(id in m))m[id]=NEUTRAL});return m;
}
