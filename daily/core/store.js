/* Storage for the new tracker. Own keys (dt1-*). The old tracker's data (sp5*) is only ever READ, once, to import history. */
import {Log} from './events.js';
import {importLegacy} from './legacy-import.js';
import {ev} from './events.js';
import {addk,key} from './derive.js';
export const K={events:'dt1-events',meta:'dt1-meta',legacy:'sp5'};   /* sp5 is the old tracker: read-only here */
const get=(ls,k)=>{try{return ls.getItem(k)}catch(e){return null}};
const parse=s=>{try{return JSON.parse(s)}catch(e){return null}};
export function loadLog(ls){
  const raw=get(ls,K.events),a=parse(raw);
  /* unreadable data is never silently overwritten: keep a copy first (once) */
  if(raw&&!Array.isArray(a)){try{if(get(ls,K.events+'-unreadable')===null)ls.setItem(K.events+'-unreadable',raw)}catch(e){}}
  return new Log(Array.isArray(a)?a:[]);
}
export function saveLog(ls,log){try{ls.setItem(K.events,JSON.stringify(log.toJSON()));return true}catch(e){return false}}
export const loadMeta=ls=>{const m=parse(get(ls,K.meta));return m&&typeof m==='object'?m:null};
/* the first time the new tracker opens: bring the old history over, then pause the streak for the days nobody used either tracker */
export function firstRun(ls,now=Date.now()){
  let meta=loadMeta(ls);const log=loadLog(ls);
  if(meta&&meta.imported!==undefined)return{log,meta,fresh:false,report:null};
  const raw=parse(get(ls,K.legacy));let report={spans:0,days:0,skipped:[],warnings:[]},summary=null;
  if(raw&&typeof raw==='object'){
    const r=importLegacy(raw,now);r.events.forEach(e=>log.add(e));report=r.report;summary=r.summary;
    const today=key(new Date(now)),gapFrom=addk(summary.lastDay,1),gapTo=addk(today,-1);
    if(gapFrom<=gapTo)log.add(ev('freeze',{id:'L:freeze',from:gapFrom,to:gapTo,reason:'The old tracker was retired and the new one was being built. The streak is paused, not broken.'},now));
  }
  meta={version:1,imported:summary?now:0,source:summary?'legacy':'empty',summary};
  const ok=saveLog(ls,log);try{ls.setItem(K.meta,JSON.stringify(meta))}catch(e){}
  return{log,meta,fresh:true,report,saved:ok};
}

/* While you are trying the new tracker the streak stays paused, including today. The pause follows the calendar until you press
   "Start counting" in Settings (which ends it at yesterday, so today counts). Only imported histories are paused this way; a fresh install never is. */
/* With sync, the pause travels as events: the freeze says "hold" while paused, and a separate RESUMED record ends it on every device
   (a separate record, so a device that has not heard yet cannot undo it by stretching the freeze). */
export const RESUMED_ID='pause:resumed';
export const isPaused=(meta,log)=>{
  if(meta&&meta.resumed)return false;if(log&&log.get(RESUMED_ID))return false;
  if(meta&&meta.source==='legacy')return true;
  const f=log&&log.get('L:freeze');return !!(f&&f.hold);
};
export function holdPause(log,meta,now=Date.now()){
  if(!isPaused(meta,log))return false;
  const today=key(new Date(now)),cur=log.get('L:freeze'),from=meta&&meta.summary?addk(meta.summary.lastDay,1):cur&&cur.from;
  if(!from||from>today)return false;
  if(!cur){log.add(ev('freeze',{id:'L:freeze',from,to:today,hold:true,reason:'Paused while the new tracker is being tried.'},now));return true}
  if(cur.to<today||!cur.hold){log.edit('L:freeze',{to:cur.to<today?today:cur.to,hold:true},now);return true}
  return false;
}
export function resumeStreak(ls,log,meta,now=Date.now()){
  const today=key(new Date(now)),m=Object.assign({},meta,{resumed:now}),yesterday=addk(today,-1);
  try{ls.setItem(K.meta,JSON.stringify(m))}catch(e){return null}
  log.put(ev('config',{id:RESUMED_ID,day:today},now));
  const cur=log.get('L:freeze');if(cur&&(cur.to>yesterday||cur.hold))log.edit('L:freeze',{to:cur.to>yesterday?yesterday:cur.to,hold:false},now);
  return m;
}
