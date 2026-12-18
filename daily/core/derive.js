/* Everything on screen is computed from the events, never stored. */
import {} from './events.js';
const p2=n=>n<10?'0'+n:''+n;
export const key=d=>d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
export const fk=k=>{const a=k.split('-');return new Date(+a[0],a[1]-1,+a[2])};
export const ad=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
export const addk=(k,n)=>key(ad(fk(k),n));
export const validKey=k=>typeof k==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(k)&&key(fk(k))===k;
export const mondayOf=d=>ad(d,-((d.getDay()+6)%7));
export const weekDays=day=>{const m=mondayOf(fk(day));return[0,1,2,3,4,5,6].map(i=>key(ad(m,i)))};
/* seconds per local day, per category. A span that crosses midnight is split between the days. An open span (no end) runs until `now`. */
/* every logged interval as {cat,start,end} (ms), clamped to now; an unfinished timer counts at most 12 hours */
export function intervals(log,now=Date.now()){
  const out=[],push=(cat,start,e0)=>{const end=Math.min(e0==null?now:e0,now);if(!(end>start)||!isFinite(start)||!isFinite(end))return;out.push({cat,start,end})};   /* time that has not happened yet never counts */
  log.live('span').forEach(e=>push(e.cat,e.start,e.end));
  log.live('timer').forEach(t=>(Array.isArray(t.segs)?t.segs:[]).forEach(g=>{if(Array.isArray(g))push(t.cat,g[0],g[1]==null?(+g[0]||0)+12*3600e3:g[1])}));
  return out;
}
export function secondsByDay(log,now=Date.now()){
  const out={};
  intervals(log,now).forEach(({cat,start,end})=>{
    let x=new Date(start);x.setHours(0,0,0,0);
    for(let guard=0;x.getTime()<end&&guard<400;x=ad(x,1),guard++){
      const lo=Math.max(start,x.getTime()),hi=Math.min(end,ad(x,1).getTime());
      if(hi>lo){const k=key(x),sec=(hi-lo)/1000,o=out[k]||(out[k]={});o[cat]=(o[cat]||0)+sec}}
  });
  return out;
}
export const totalSeconds=(byCat)=>Object.keys(byCat||{}).reduce((s,c)=>s+byCat[c],0);
/* map category -> area using the latest config event */
export function areaMap(log){const m={};log.live('config').sort((a,b)=>a.ts-b.ts).forEach(c=>(c.cats||[]).forEach(x=>{m[x.id]=x.area}));return m}
export function secondsByDayArea(log,now){
  const am=areaMap(log),byDay=secondsByDay(log,now),out={};
  Object.keys(byDay).forEach(k=>{const o=out[k]={};Object.keys(byDay[k]).forEach(c=>{const a=am[c]||'other';o[a]=(o[a]||0)+byDay[k][c]})});
  return out;
}
