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
