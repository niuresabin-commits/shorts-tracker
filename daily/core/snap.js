/* Automatic copies: one a day, the newest 14, kept in this browser only (IndexedDB "dt1-snap"). They protect against mistakes and damaged data.
   Losing the whole device is covered by sync and by the backup file you download. */
import {overlapFraction} from './ingest.js';
const DB='dt1-snap',ST='s',KEEP=14;
const idb=()=>new Promise((res,rej)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(ST);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const tx=async(mode,f)=>{const d=await idb();try{return await new Promise((res,rej)=>{const t=d.transaction(ST,mode),q=f(t.objectStore(ST));t.oncomplete=()=>res(q&&q.result);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)})}finally{d.close()}};
export async function snapList(){try{return((await tx('readonly',s=>s.getAll()))||[]).map(({day,at,n})=>({day,at,n})).sort((a,b)=>a.day<b.day?1:-1)}catch(e){return[]}}
export async function snapGet(day){try{const r=await tx('readonly',s=>s.get(day));const a=r&&JSON.parse(r.data);return Array.isArray(a)?a:null}catch(e){return null}}
/* save today's copy. A log that suddenly lost more than half its records never replaces today's good copy. */
export async function snapSave(log,day,now=Date.now()){
  try{
    const n=log.live('span').length,list=await snapList(),same=list.find(x=>x.day===day);
    if(!n||(same&&n<same.n/2))return null;
    const data=JSON.stringify(log.toJSON());await tx('readwrite',s=>s.put({day,at:now,n,data},day));
    const extra=[...list.map(x=>x.day).filter(d=>d!==day),day].sort().reverse().slice(KEEP);
    for(const d of extra)await tx('readwrite',s=>s.delete(d));
    return now;
  }catch(e){return null}
}
/* bring back what a copy has and the log has lost. Never changes anything that is still there, and skips time that is logged another way now. */
export function bringBack(log,events,now=Date.now()){
  const back=[];
  (events||[]).forEach(e=>{
    if(!e||e.del||!['span','done','plan'].includes(e.kind)||log.get(e.id))return;
    if(e.kind==='span'&&(!(e.end>e.start)||overlapFraction(log,e.start,e.end)>=.5))return;
    if(log.m.has(e.id)?log.restore(e,now):log.add(e))back.push(e);
  });
  return back;
}
