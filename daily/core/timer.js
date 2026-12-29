/* The timer. One running timer lives in the log as a "timer" event (id timer:current) with its start/stop parts.
   Finishing turns the parts into ordinary spans. Forgot to start? Start it "N minutes ago". */
import {ev,newId} from './events.js';
export const TIMER_ID='timer:current';   /* the id old versions used; still understood */
const MAX_AGO_MIN=12*60;
/* Every timer gets its OWN id. (One shared id let a delete from another device, with a higher revision, silently wipe a new timer.) */
export const current=log=>{let best=null;log.live('timer').forEach(t=>{if(!best||(t.ts||0)>(best.ts||0))best=t});return best};
const isRunning=t=>!!t&&Array.isArray(t.segs)&&t.segs.length>0&&t.segs[t.segs.length-1][1]==null;
export const running=log=>isRunning(current(log));
export function elapsedSec(t,now){if(!t||!Array.isArray(t.segs))return 0;return t.segs.reduce((s,g)=>{if(!Array.isArray(g))return s;const e=g[1]==null?now:g[1];return e>g[0]?s+(e-g[0])/1000:s},0)}
export function start(log,cat,now=Date.now(),{agoMin=0}={}){
  if(typeof cat!=='string'||!cat)return{ok:false,error:'Pick a category first.'};
  if(current(log))return{ok:false,error:'A timer is already running.'};
  const ago=Math.min(MAX_AGO_MIN,Math.max(0,+agoMin||0));
  const t=log.put(ev('timer',{id:'timer:'+newId(now),cat,segs:[[now-ago*60000,null]]},now));return{ok:true,timer:t};
}
export function pause(log,now=Date.now()){
  const t=current(log);if(!isRunning(t))return{ok:false,error:'Nothing is running.'};
  const segs=t.segs.map(g=>g.slice());segs[segs.length-1][1]=Math.max(now,segs[segs.length-1][0]);return{ok:true,timer:log.edit(t.id,{segs},now)};
}
export function resume(log,now=Date.now()){
  const t=current(log);if(!t)return{ok:false,error:'No timer to resume.'};if(isRunning(t))return{ok:false,error:'Already running.'};
  const segs=t.segs.map(g=>g.slice());segs.push([now,null]);return{ok:true,timer:log.edit(t.id,{segs},now)};
}
/* finish: parts become spans. endMs lets you say "I actually stopped a while ago". */
export function finish(log,now=Date.now(),{endMs=null}={}){
  const t=current(log);if(!t)return{ok:false,error:'No timer to finish.'};
  const segs=t.segs.map(g=>g.slice());const last=segs[segs.length-1];
  if(last[1]==null){
    const end=endMs==null?now:Math.min(endMs,now);
    if(end<last[0])return{ok:false,error:'The stop time is before the start.'};
    last[1]=end;
  }else if(endMs!=null){
    if(endMs<last[0])return{ok:false,error:'The stop time is before the start.'};last[1]=Math.min(endMs,now);
  }
  /* time your phone already logged as the gym (while a forgotten timer ran) is left out, so it never counts twice */
  const gym=log.live('span').filter(s=>s.src==='phone'&&s.end>s.start).sort((a,b)=>a.start-b.start);
  const cut=segs.flatMap(([a,b])=>{const out=[];gym.forEach(g=>{if(g.end<=a||g.start>=b)return;if(g.start>a)out.push([a,g.start]);a=g.end});if(b>a)out.push([a,b]);return out});
  const spans=[];cut.forEach((g,i)=>{if(g[1]>g[0]&&g[1]-g[0]>=1000){const s=ev('span',{cat:t.cat,start:g[0],end:g[1],src:'timer',part:i},now);spans.push(s)}});
  spans.forEach(s=>log.add(s));log.remove(t.id,now);
  return{ok:true,spans,seconds:spans.reduce((a,s)=>a+(s.end-s.start)/1000,0)};
}
export function discard(log,now=Date.now()){const t=current(log);return t&&log.remove(t.id,now)?{ok:true}:{ok:false,error:'No timer.'}}
