/* Optional sync. OFF unless you turn it on. What is sent: scrambled blobs (see crypto.js) in rows named shard-0 ... shard-15,
   plus a plain random salt and one scrambled check row. The server cannot read, count or search your events.
   Each device merges what it pulls into its own log (union by id, same rules as everywhere), then pushes the merged shard back.
   A write only succeeds if nobody else wrote in between (compare-and-set on a version number); otherwise we pull and merge again. */
import {mergeInto} from './events.js';
import {deriveKey,newSalt,seal,open} from './crypto.js';
export const SHARDS=16,SALT_ROW='salt',CHECK_ROW='check';
const shardOf=id=>{let h=2166136261;for(let i=0;i<id.length;i++){h^=id.charCodeAt(i);h=Math.imul(h,16777619)>>>0}return h%SHARDS};
export const shardName=n=>'shard-'+n;
/* transport: {get(id)->{u,blob}|null, put(id,blob,expectedU|null)->boolean (true = written)} */
export async function connect(tr,passphrase,{iter}={}){
  let row=await tr.get(SALT_ROW),first=false;
  if(!row){const salt=newSalt();first=await tr.put(SALT_ROW,salt,null);row=await tr.get(SALT_ROW);if(!row)throw new Error('Could not set up sync.')}
  const key=await deriveKey(passphrase,row.blob,iter);
  const chk=await tr.get(CHECK_ROW);
  if(chk){try{await open(key,CHECK_ROW,chk.blob)}catch(e){throw new Error('Wrong passphrase.')}}
  else{await tr.put(CHECK_ROW,await seal(key,CHECK_ROW,'dt1'),null)}
  return{key,fresh:!chk};
}
export async function syncOnce(log,tr,key,{maxTries=4}={}){
  const buckets=Array.from({length:SHARDS},()=>[]);log.all().forEach(e=>buckets[shardOf(e.id)].push(e));
  let pulled=0,pushed=0;
  for(let n=0;n<SHARDS;n++){
    const name=shardName(n);
    for(let t=0;;t++){
      if(t>=maxTries)throw new Error('Sync is busy, try again in a moment.');
      const remote=await tr.get(name);let theirs=[];
      if(remote){theirs=await open(key,name,remote.blob);if(!Array.isArray(theirs))throw new Error('bad key or damaged data')}
      const m=new Map();theirs.forEach(e=>mergeInto(m,e));let gained=0;
      theirs.forEach(e=>{if(e&&typeof e.id==='string'&&shardOf(e.id)===n&&log.add(e))gained++});
      /* merged view of this shard */
      const mine=new Map();log.all().forEach(e=>{if(shardOf(e.id)===n)mergeInto(mine,e)});
      const same=remote&&mine.size===m.size&&[...mine.values()].every(e=>JSON.stringify(m.get(e.id))===JSON.stringify(e));
      if(same){pulled+=gained;break}
      const ok=await tr.put(name,await seal(key,name,[...mine.values()]),remote?remote.u:null);
      if(ok){pulled+=gained;pushed++;break}
    }
  }
  return{pulled,pushed};
}
/* ---------- the real server (Supabase REST), only used after you turn sync on ---------- */
export function restTransport({url,apikey,token,table='dt_sync',fetchFn=globalThis.fetch.bind(globalThis)}){
  const base=url.replace(/\/+$/,'')+'/rest/v1/'+table,H={apikey,Authorization:'Bearer '+token,'Content-Type':'application/json'};
  const enc=encodeURIComponent;
  return{
    async get(id){const r=await fetchFn(base+'?select=u,blob&id=eq.'+enc(id),{headers:H});if(!r.ok)throw new Error('Server said '+r.status);const a=await r.json();return a.length?{u:a[0].u,blob:a[0].blob}:null},
    async put(id,blob,expectedU){
      if(expectedU==null){const r=await fetchFn(base,{method:'POST',headers:Object.assign({Prefer:'resolution=ignore-duplicates,return=representation'},H),body:JSON.stringify({id,blob,u:1})});if(!r.ok)throw new Error('Server said '+r.status);const a=await r.json();return a.length>0}
      const r=await fetchFn(base+'?id=eq.'+enc(id)+'&u=eq.'+expectedU,{method:'PATCH',headers:Object.assign({Prefer:'return=representation'},H),body:JSON.stringify({blob,u:expectedU+1})});
      if(!r.ok)throw new Error('Server said '+r.status);const a=await r.json();return a.length>0}
  };
}
export async function signIn({url,apikey,email,password,fetchFn=globalThis.fetch.bind(globalThis)}){
  const r=await fetchFn(url.replace(/\/+$/,'')+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey,'Content-Type':'application/json'},body:JSON.stringify({email,password})});
  if(!r.ok)throw new Error(r.status===400?'Email or password not accepted.':'Server said '+r.status);const j=await r.json();if(!j.access_token)throw new Error('No session returned.');return j.access_token;
}
