/* The event log. Everything that happens is an event; nothing is ever overwritten in place.
   Merging two copies (two devices) is a union by id. If the same id exists twice, the higher revision wins, then the later
   timestamp, then a fixed tie-break, so the result is the same whatever order copies are merged in (commutative,
   associative, idempotent). Deleting = a newer revision with del:true (a tombstone), so a delete also syncs. */
export const KINDS=['span','timer','done','metric','mode','freeze','config','legacy','legacyday','signal','suggestion','plan'];
const cryptoRnd=()=>{try{const a=new Uint32Array(2);globalThis.crypto.getRandomValues(a);return a[0].toString(36)+a[1].toString(36)}catch(e){return Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2)}};
export const newId=(now=Date.now())=>'e'+now.toString(36)+cryptoRnd();
/* build an event; payload fields are plain JSON values */
export function ev(kind,fields,now=Date.now()){
  if(KINDS.indexOf(kind)<0)throw new Error('unknown event kind '+kind);
  const e=Object.assign({id:newId(now)},fields,{kind,ts:now,rev:1});
  if(fields&&fields.id)e.id=fields.id;
  return e;
}
const cmp=(a,b)=>{ /* positive when a should win over b */
  if((a.rev||0)!==(b.rev||0))return(a.rev||0)-(b.rev||0);
  if((a.ts||0)!==(b.ts||0))return(a.ts||0)-(b.ts||0);
  const x=JSON.stringify(a),y=JSON.stringify(b);return x<y?-1:x>y?1:0;
};
export function mergeInto(map,e){
  if(!e||typeof e!=='object'||typeof e.id!=='string'||typeof e.kind!=='string')return false;
  const cur=map.get(e.id);if(!cur||cmp(e,cur)>0){map.set(e.id,e);return true}return false;
}
export class Log{
  constructor(events=[]){this.m=new Map();events.forEach(e=>mergeInto(this.m,e))}
  add(e){return mergeInto(this.m,e)}
  /* a NEW local record under a fixed id (the timer, a gym visit, settings): it must win over an earlier delete of the same id */
  put(e){const cur=this.m.get(e.id);if(cur)e=Object.assign({},e,{rev:(cur.rev||1)+1,ts:Math.max(e.ts||0,cur.ts||0)});this.m.set(e.id,e);return e}
  merge(other){let n=0;(other instanceof Log?other.all():other).forEach(e=>{if(mergeInto(this.m,e))n++});return n}
  /* edit = same id, higher revision */
  edit(id,patch,now=Date.now()){const cur=this.m.get(id);if(!cur||cur.del)return null;const e=Object.assign({},cur,patch,{id,kind:cur.kind,rev:(cur.rev||1)+1,ts:Math.max(now,cur.ts||0)});this.m.set(id,e);return e}
  remove(id,now=Date.now()){const cur=this.m.get(id);if(!cur||cur.del)return null;const e={id,kind:cur.kind,del:true,rev:(cur.rev||1)+1,ts:Math.max(now,cur.ts||0)};this.m.set(id,e);return e}
  /* undo a delete: put the original back as a newer revision, so the undo syncs too */
  restore(orig,now=Date.now()){const cur=this.m.get(orig.id);if(!cur||!cur.del)return null;const e=Object.assign({},orig,{rev:(cur.rev||1)+1,ts:Math.max(now,cur.ts||0)});delete e.del;this.m.set(orig.id,e);return e}
  get(id){const e=this.m.get(id);return e&&!e.del?e:null}
  all(){return[...this.m.values()]}                       /* including tombstones, for syncing */
  live(kind){const out=[];this.m.forEach(e=>{if(!e.del&&(!kind||e.kind===kind))out.push(e)});return out}
  get size(){return this.live().length}
  toJSON(){return this.all().sort((a,b)=>a.id<b.id?-1:1)}
}
/* a state fingerprint to compare two logs in tests and during sync */
export const fingerprint=log=>JSON.stringify(log.toJSON());
