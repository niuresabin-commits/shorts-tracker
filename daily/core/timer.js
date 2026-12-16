/* The timer. One running timer lives in the log as a "timer" event (id timer:current) with its start/stop parts.
   Finishing turns the parts into ordinary spans. Forgot to start? Start it "N minutes ago". */
import {ev} from './events.js';
export const TIMER_ID='timer:current';
const MAX_AGO_MIN=12*60;
export const current=log=>log.get(TIMER_ID);
const isRunning=t=>!!t&&Array.isArray(t.segs)&&t.segs.length>0&&t.segs[t.segs.length-1][1]==null;
export const running=log=>isRunning(current(log));
export function elapsedSec(t,now){if(!t||!Array.isArray(t.segs))return 0;return t.segs.reduce((s,g)=>{if(!Array.isArray(g))return s;const e=g[1]==null?now:g[1];return e>g[0]?s+(e-g[0])/1000:s},0)}
export function start(log,cat,now=Date.now(),{agoMin=0}={}){
  if(typeof cat!=='string'||!cat)return{ok:false,error:'Pick a category first.'};
  if(current(log))return{ok:false,error:'A timer is already running.'};
  const ago=Math.min(MAX_AGO_MIN,Math.max(0,+agoMin||0));
  const t=ev('timer',{id:TIMER_ID,cat,segs:[[now-ago*60000,null]]},now);log.add(t);return{ok:true,timer:t};
}
export function pause(log,now=Date.now()){
  const t=current(log);if(!isRunning(t))return{ok:false,error:'Nothing is running.'};
  const segs=t.segs.map(g=>g.slice());segs[segs.length-1][1]=Math.max(now,segs[segs.length-1][0]);return{ok:true,timer:log.edit(TIMER_ID,{segs},now)};
}
export function resume(log,now=Date.now()){
  const t=current(log);if(!t)return{ok:false,error:'No timer to resume.'};if(isRunning(t))return{ok:false,error:'Already running.'};
  const segs=t.segs.map(g=>g.slice());segs.push([now,null]);return{ok:true,timer:log.edit(TIMER_ID,{segs},now)};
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
  const spans=[];segs.forEach((g,i)=>{if(g[1]>g[0]&&g[1]-g[0]>=1000){const s=ev('span',{cat:t.cat,start:g[0],end:g[1],src:'timer',part:i},now);spans.push(s)}});
  spans.forEach(s=>log.add(s));log.remove(TIMER_ID,now);
  return{ok:true,spans,seconds:spans.reduce((a,s)=>a+(s.end-s.start)/1000,0)};
}
export function discard(log,now=Date.now()){return log.remove(TIMER_ID,now)?{ok:true}:{ok:false,error:'No timer.'}}
