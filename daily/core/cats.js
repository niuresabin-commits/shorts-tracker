/* Categories: the owner's own words. A fresh install gets one per area; imported history brings its own (L:cats). */
import {ev} from './events.js';
import {AREAS} from './areas.js';
export const DEFAULT_CATS_ID='cats:v1';
export function ensureCats(log,now=Date.now()){
  const has=log.live('config').some(c=>Array.isArray(c.cats)&&c.cats.length);
  if(has)return false;
  const cats=AREAS.filter(a=>a.id!=='other').map(a=>({id:'a:'+a.id,n:a.n,area:a.id}));
  log.add(ev('config',{id:DEFAULT_CATS_ID,cats},now));return true;
}
export function catForArea(log,area){
  const cs=log.live('config').filter(c=>Array.isArray(c.cats)).sort((a,b)=>a.ts-b.ts).flatMap(c=>c.cats);
  return cs.find(c=>c.area===area)||null;
}
/* the owner's own category list (rename, add, change area). It is a full list stored as one event that wins over older lists;
   old spans keep their category ids, so history never changes. */
export const USER_CATS_ID='cats:user';
const AREA_IDS=AREAS.map(a=>a.id);
export function cleanCats(list){
  const seen=new Set(),out=[];
  (Array.isArray(list)?list:[]).forEach(c=>{
    if(!c||typeof c.id!=='string'||!c.id||c.id.length>60||seen.has(c.id))return;
    const n=String(c.n==null?'':c.n).replace(/\s+/g,' ').trim().slice(0,30);if(!n)return;
    seen.add(c.id);out.push({id:c.id,n,area:AREA_IDS.includes(c.area)?c.area:'other'});
  });
  return out;
}
export function setCats(log,list,now=Date.now()){
  const cats=cleanCats(list);if(!cats.length)return{ok:false,error:'Keep at least one category.'};
  const cur=log.get(USER_CATS_ID);
  if(cur)log.edit(USER_CATS_ID,{cats},now);else log.add(ev('config',{id:USER_CATS_ID,cats},now));
  return{ok:true,cats};
}
export function newCatId(log,now=Date.now()){return 'u:'+now.toString(36)+Math.random().toString(36).slice(2,6)}

/* every name ever given to a category id (newest wins), so hidden or renamed categories still read properly in old entries */
export function catNames(log){const m={};log.live('config').filter(c=>Array.isArray(c.cats)).sort((a,b)=>a.ts-b.ts).forEach(c=>c.cats.forEach(x=>{if(x&&x.id)m[x.id]=x.n}));return m}
