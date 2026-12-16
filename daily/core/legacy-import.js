/* Turns the OLD tracker's data (read-only) into events for the new tracker.
   Ids are deterministic ("L:..."), so importing twice, or on two devices, merges to the same thing. */
import {makeLegacyEngine} from './legacy-engine.js';
import {ev} from './events.js';
import {guessArea} from './areas.js';
/* The last day anything was recorded in the old tracker. The old tracker's numbers are worked out AS OF that day (the way the
   owner last saw them), not as of the day the new tracker is opened, or the days nobody used would wrongly zero the streak. */
export function lastLegacyDay(raw){
  const ok=k=>typeof k==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(k);let m='';
  if(raw&&typeof raw==='object'){
    Object.keys(raw.days||{}).forEach(k=>{if(ok(k)&&k>m)m=k});
    (Array.isArray(raw.ses)?raw.ses:[]).forEach(x=>{if(x&&ok(x.d)&&x.d>m)m=x.d});
    (Array.isArray(raw.logs)?raw.logs:[]).forEach(l=>{if(l){const k=l.pd||l.d;if(ok(k)&&k>m)m=k}});
  }
  return m;
}
const endOfDay=k=>{const a=k.split('-');return new Date(+a[0],a[1]-1,+a[2],23,59,59,999).getTime()};
export function importLegacy(raw,nowMs){
  const last=lastLegacyDay(raw),asOf=last?Math.min(endOfDay(last),nowMs):nowMs;
  const eng=makeLegacyEngine(raw,asOf),D=eng.D,out=[],report={spans:0,days:0,skipped:[],warnings:[]};
  const T0=Math.min(nowMs,Date.now());
  /* categories the owner already uses, with a first guess for the bucket (editable later) */
  out.push(ev('config',{id:'L:cats',cats:D.cats.map(c=>({id:String(c.id),n:String(c.n||c.id),area:guessArea(c.n,c.id)}))},T0));
  /* every finished work segment becomes one span (the running timer is not imported: it was never finished) */
  D.ses.forEach(s=>{s.segs.forEach((g,i)=>{
    if(!Array.isArray(g)||!(g[1]>g[0])||!isFinite(g[0])||!isFinite(g[1])){report.skipped.push('session '+s.id+' part '+i);return}
    out.push(ev('span',{id:'L:s:'+s.id+':'+i,cat:String(s.cat),start:g[0],end:g[1],src:s.src==='manual'?'manual':'timer',note:s.note?String(s.note).slice(0,200):''},T0));report.spans++})});
  if(D.tm)report.warnings.push('A timer was still running in the old tracker. It was not imported; finish it there first if it should count.');
  /* what the old tracker said about every day, computed with its own rules */
  const keys=eng.dayKeysAll();
  keys.forEach(k=>{
    out.push(ev('legacyday',{id:'L:d:'+k,day:k,kept:eng.kept(k),rest:eng.isRest(k),em:eng.emDay(k),full:eng.isFull(k),cnt:eng.cnt(k),total:eng.total(k),xp:eng.xpOf(k)},T0));report.days++;
    const n=D.logs.filter(l=>(l.pd||l.d)===k).length;
    if(n)out.push(ev('metric',{id:'L:m:shorts:'+k,name:'shorts_posted',day:k,value:n,src:'legacy'},T0));
  });
  const xp=eng.allXp();
  out.push(ev('legacy',{id:'L:summary',start:D.start,lastDay:eng.T,streak:eng.curStreak(),best:eng.bestStreak().n,xp,level:eng.levelOf(xp),keptToday:eng.kept(eng.T)},T0));
  return {events:out,report,summary:{streak:eng.curStreak(),best:eng.bestStreak().n,xp,level:eng.levelOf(xp),lastDay:eng.T}};
}
