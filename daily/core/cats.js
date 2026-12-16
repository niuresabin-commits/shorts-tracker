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
