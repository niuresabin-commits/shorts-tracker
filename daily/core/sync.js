/* Optional sync. OFF unless you turn it on. What is sent: scrambled blobs (see crypto.js) in rows named shard-0 ... shard-15,
   plus a plain random salt and one scrambled check row. The server cannot read, count or search your events.
   Each device merges what it pulls into its own log (union by id, same rules as everywhere), then pushes the merged shard back.
   A write only succeeds if nobody else wrote in between (compare-and-set on a version number); otherwise we pull and merge again. */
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
/* One sync round, built to be quick:
   1. ask the server for the VERSION of every shard (one tiny request: ids and numbers only),
   2. download only the shards that changed since we last saw them (one request for all of them),
   3. upload, in parallel, only the shards where this device has something the server lacks.
   With nothing new on either side that is a single small request. `cache` remembers {version, fingerprint} per shard;
   pass {full:true} to ignore it (a manual "Sync now" does, as a safety net). */
const fpOf=list=>{const a=list.map(e=>JSON.stringify(e)).sort();let h=2166136261;for(const x of a)for(let i=0;i<x.length;i++){h^=x.charCodeAt(i);h=Math.imul(h,16777619)>>>0}return a.length+':'+h};
const okEvent=(e,n)=>e&&typeof e==='object'&&typeof e.id==='string'&&typeof e.kind==='string'&&shardOf(e.id)===n;
async function fetchMany(tr,names){
  const out={};if(!names.length)return out;
  if(tr.getMany){(await tr.getMany(names)).forEach(r=>{if(r&&names.includes(r.id))out[r.id]={u:r.u,blob:r.blob}})}
  else await Promise.all(names.map(async n=>{const r=await tr.get(n);if(r)out[n]=r}));
  return out;
}
export async function syncOnce(log,tr,key,{maxTries=4,cache=null,full=false}={}){
  const seen=full||!cache?{}:cache;let pulled=0,pushed=0;
  let heads=null;
  if(tr.heads&&!full){heads={};(await tr.heads()).forEach(r=>{if(r&&typeof r.id==='string')heads[r.id]=r.u})}
  let todo=[...Array(SHARDS).keys()];
  for(let t=0;todo.length;t++){
    if(t>=maxTries)throw new Error('Sync is busy, try again in a moment.');
    const need=todo.filter(n=>{const nm=shardName(n);if(!heads)return true;if(!(nm in heads))return false;const c=seen[nm];return !(c&&c.u===heads[nm])});
    const got=await fetchMany(tr,need.map(shardName)),retry=[];
    /* first read and merge everything that changed (a damaged row stops the round before anything is written) */
    const remote={};
    for(const n of todo){
      const nm=shardName(n);
      if(need.includes(n)){
        const r=got[nm];
        if(r){const theirs=await open(key,nm,r.blob);if(!Array.isArray(theirs))throw new Error('bad key or damaged data');
          const good=theirs.filter(e=>okEvent(e,n));good.forEach(e=>{if(log.add(e))pulled++});remote[n]={u:r.u,fp:fpOf(good)}}
        else remote[n]={u:null,fp:fpOf([])};
      }else if(heads&&!(nm in heads))remote[n]={u:null,fp:fpOf([])};
      else remote[n]=seen[nm];
    }
    /* then write, in parallel, only what differs */
    const buckets=Array.from({length:SHARDS},()=>[]);log.all().forEach(e=>buckets[shardOf(e.id)].push(e));
    await Promise.all(todo.map(async n=>{
      const nm=shardName(n),mine=buckets[n],fp=fpOf(mine),rm=remote[n];
      if(fp===rm.fp){seen[nm]={u:rm.u,fp};return}
      const ok=await tr.put(nm,await seal(key,nm,mine),rm.u);
      if(ok){pushed++;seen[nm]={u:rm.u==null?1:rm.u+1,fp}}else{delete seen[nm];retry.push(n)}
    }));
    todo=retry;heads=null;           /* someone wrote in between: read those shards again and merge */
  }
  return{pulled,pushed,cache:seen};
}
/* ---------- the real server (Supabase REST), only used after you turn sync on ---------- */
/* The owner's own Supabase project (the same one the old tracker used). The key below is the project's PUBLIC key, made to be
   shipped in apps; access to rows is enforced by row level security (each signed-in owner sees only their own rows). */
/* a request that never answers must not block sync for ever: give up after 20 s, the next round tries again */
const timedFetch=(u,o={})=>{const c=new AbortController(),t=setTimeout(()=>c.abort(),20000);return globalThis.fetch(u,Object.assign({},o,{signal:c.signal})).then(async r=>{const b=await r.text();return new Response(r.status===204||r.status===304?null:b,{status:r.status,headers:r.headers})}).catch(e=>{throw new Error(c.signal.aborted?'The server did not answer.':'No connection to the server.')}).finally(()=>clearTimeout(t))};
export const SERVER={url:'https://jokqpfnopuqnudgvnybh.supabase.co',apikey:'sb_publishable_7HOKz9LkGVAWKBVHyAE61g_0dofKdQE'};
const NO_TABLE='The sync table is not set up yet. Run the setup step in Supabase first (SQL Editor, the file daily-tracker-sync-setup.sql).';
async function fail(r){let t='';try{t=await r.text()}catch(e){}
  if(/dt_sync|PGRST205|42P01/.test(t))throw new Error(NO_TABLE);
  throw new Error(r.status===401?'Server said 401 (signed out, sign in again).':'Server said '+r.status)}
export function restTransport({url,apikey,token,table='dt_sync',fetchFn=timedFetch}){
  const base=url.replace(/\/+$/,'')+'/rest/v1/'+table,H={apikey,Authorization:'Bearer '+token,'Content-Type':'application/json'};
  const enc=encodeURIComponent;
  return{
    async heads(){const r=await fetchFn(base+'?select=id,u',{headers:H});if(!r.ok)await fail(r);return r.json()},
    async getMany(ids){const r=await fetchFn(base+'?select=id,u,blob&id=in.('+ids.map(enc).join(',')+')',{headers:H});if(!r.ok)await fail(r);return r.json()},
    async get(id){const r=await fetchFn(base+'?select=u,blob&id=eq.'+enc(id),{headers:H});if(!r.ok)await fail(r);const a=await r.json();return a.length?{u:a[0].u,blob:a[0].blob}:null},
    async put(id,blob,expectedU){
      if(expectedU==null){const r=await fetchFn(base,{method:'POST',headers:Object.assign({Prefer:'resolution=ignore-duplicates,return=representation'},H),body:JSON.stringify({id,blob,u:1})});if(!r.ok)await fail(r);const a=await r.json();return a.length>0}
      const r=await fetchFn(base+'?id=eq.'+enc(id)+'&u=eq.'+expectedU,{method:'PATCH',headers:Object.assign({Prefer:'return=representation'},H),body:JSON.stringify({blob,u:expectedU+1})});
      if(!r.ok)await fail(r);const a=await r.json();return a.length>0}
  };
}
const session=j=>({access:j.access_token,refresh:j.refresh_token||null,exp:Date.now()+(+j.expires_in||3600)*1000});
const authPost=(url,apikey,path,body,fetchFn)=>fetchFn(url.replace(/\/+$/,'')+'/auth/v1/'+path,{method:'POST',headers:{apikey,'Content-Type':'application/json'},body:JSON.stringify(body)});
/* sign in with email + password; returns a session {access, refresh, exp}. The password is not kept anywhere. */
export async function signIn({url,apikey,email,password,fetchFn=timedFetch}){
  const r=await authPost(url,apikey,'token?grant_type=password',{email,password},fetchFn);
  if(!r.ok)throw new Error(r.status===400?'Email or password not accepted.':'Server said '+r.status);const j=await r.json();if(!j.access_token)throw new Error('No session returned.');return session(j);
}
/* new account; returns {session} or {session:null} when the email must be confirmed first */
export async function signUp({url,apikey,email,password,fetchFn=timedFetch}){
  const r=await authPost(url,apikey,'signup',{email,password},fetchFn);
  if(!r.ok){let t='';try{t=await r.text()}catch(e){}throw new Error(/registered|exists/i.test(t)?'That email already has an account: sign in instead.':/password/i.test(t)?'Choose a longer password.':'Server said '+r.status)}
  const j=await r.json();return{session:j.access_token?session(j):null};
}
export async function refresh({url,apikey,refresh:rt,fetchFn=timedFetch}){
  if(!rt)throw new Error('Signed out. Turn sync off and on again.');
  const r=await authPost(url,apikey,'token?grant_type=refresh_token',{refresh_token:rt},fetchFn);
  if(!r.ok)throw new Error(r.status===400||r.status===401?'Signed out. Turn sync off and on again.':'Server said '+r.status);const j=await r.json();if(!j.access_token)throw new Error('No session returned.');return session(j);
}
