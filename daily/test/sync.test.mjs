import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';
import {Log,ev,fingerprint} from '../core/events.js';
import {deriveKey,seal,open,newSalt,b64,unb64} from '../core/crypto.js';
import {connect,syncOnce,restTransport,signIn,SHARDS} from '../core/sync.js';
const IT=1000;
/* an in-memory server with the same rules as the real table: insert-if-absent, update-only-if-version-matches */
function fakeServer(){const rows=new Map();const s={rows,reads:0,writes:0,hook:null,
  tr:{async get(id){s.reads++;const r=rows.get(id);return r?{u:r.u,blob:r.blob}:null},
      async put(id,blob,exp){if(s.hook)s.hook(id);const r=rows.get(id);s.writes++;if(exp==null){if(r)return false;rows.set(id,{u:1,blob});return true}if(!r||r.u!==exp)return false;rows.set(id,{u:exp+1,blob});return true}}};return s}
const dev=()=>new Log();
test('crypto: round trip, wrong key, tampering, row swapping, fresh IVs, no plaintext',async()=>{
  const salt=newSalt(),k=await deriveKey('correct horse battery',salt,IT),bad=await deriveKey('correct horse batterz',salt,IT);
  const v={secret:'gym 3h ünï 🚀',n:[1,2,3]},e1=await seal(k,'row-a',v),e2=await seal(k,'row-a',v);
  assert.deepEqual(await open(k,'row-a',e1),v);assert.notEqual(e1,e2,'new IV every time');assert.ok(!e1.includes('gym'));
  await assert.rejects(open(bad,'row-a',e1),/bad key/);await assert.rejects(open(k,'row-b',e1),/bad key/,'cannot be moved to another row');
  const o=JSON.parse(e1),ct=unb64(o.ct);ct[3]^=1;o.ct=b64(ct);await assert.rejects(open(k,'row-a',JSON.stringify(o)),/bad key/,'one flipped bit is caught');
  for(const junk of ['','{}','null','not json','{"v":2}','{"v":1,"iv":"AA","ct":"AA"}'])await assert.rejects(open(k,'row-a',junk),/bad key/);
  await assert.rejects(deriveKey('short',salt,IT),/at least 8/);await assert.rejects(deriveKey(null,salt,IT));
  const k2=await deriveKey('ｃorrect horse battery',salt,IT);   /* different Unicode form of the same characters still works? NFKC folds the full-width C */
  assert.deepEqual(await open(k2,'row-a',e1),v);
});
test('crypto: real strength setting derives in a sane time',async()=>{const t=Date.now();await deriveKey('a long enough phrase',newSalt());assert.ok(Date.now()-t<5000,'took '+(Date.now()-t)+'ms')});
test('sync: two devices converge, deletes and edits travel, server sees only noise',async()=>{
  const srv=fakeServer(),A=dev(),B=dev();
  A.add(ev('span',{cat:'a:gym',start:1e12,end:1e12+36e5}));A.add(ev('config',{id:'cfg:v1',goals:[{id:'private-goal-name'}]}));
  const a=await connect(srv.tr,'phrase number one',{iter:IT});assert.equal(a.fresh,true);
  await syncOnce(A,srv.tr,a.key);
  const b=await connect(srv.tr,'phrase number one',{iter:IT});assert.equal(b.fresh,false);await syncOnce(B,srv.tr,b.key);
  assert.equal(fingerprint(A),fingerprint(B));
  const sid=A.live('span')[0].id;B.remove(sid);B.edit('cfg:v1',{x:1});await syncOnce(B,srv.tr,b.key);await syncOnce(A,srv.tr,a.key);
  assert.equal(fingerprint(A),fingerprint(B));assert.equal(A.live('span').length,0);assert.equal(A.get('cfg:v1').x,1);
  const all=[...srv.rows.values()].map(r=>r.blob).join('');['gym','private-goal','a:gym','cfg:v1','1000000'].forEach(w=>assert.ok(!all.includes(w),'server can see '+w));
  const w=srv.writes;const r=await syncOnce(A,srv.tr,a.key);assert.equal(r.pushed,0);assert.equal(srv.writes,w,'nothing to say, nothing written');
});
test('sync: wrong passphrase is refused and writes nothing new',async()=>{
  const srv=fakeServer();await connect(srv.tr,'right passphrase',{iter:IT});const w=srv.writes;
  await assert.rejects(connect(srv.tr,'wrong passphrase',{iter:IT}),/Wrong passphrase/);assert.equal(srv.writes,w);
});
test('sync: two devices writing at the same moment lose nothing',async()=>{
  const srv=fakeServer(),A=dev(),B=dev();const a=await connect(srv.tr,'phrase number one',{iter:IT}),b=await connect(srv.tr,'phrase number one',{iter:IT});
  for(let i=0;i<40;i++)A.add(ev('span',{id:'a'+i,cat:'x',start:i,end:i+1}));for(let i=0;i<40;i++)B.add(ev('span',{id:'b'+i,cat:'x',start:i,end:i+1}));
  await Promise.all([syncOnce(A,srv.tr,a.key),syncOnce(B,srv.tr,b.key)]);
  await syncOnce(A,srv.tr,a.key);await syncOnce(B,srv.tr,b.key);await syncOnce(A,srv.tr,a.key);
  assert.equal(A.live('span').length,80);assert.equal(fingerprint(A),fingerprint(B));
});
test('sync: forced conflicts are retried, and give up politely',async()=>{
  const srv=fakeServer(),A=dev();const a=await connect(srv.tr,'phrase number one',{iter:IT});A.add(ev('span',{id:'s1',cat:'x',start:1,end:2}));
  const real=srv.tr.put;let n=0;srv.tr.put=async(id,blob,exp)=>{if(id.startsWith('shard-')&&n++<2)return false;return real(id,blob,exp)};
  const r=await syncOnce(A,srv.tr,a.key);assert.ok(r.pushed>=1);
  srv.tr.put=async(id,blob,exp)=>id.startsWith('shard-')?false:real(id,blob,exp);
  const B=dev();B.add(ev('span',{id:'s2',cat:'x',start:1,end:2}));await assert.rejects(syncOnce(B,srv.tr,a.key),/busy/);
});
test('sync: a tampered or foreign row is rejected and your data is not changed',async()=>{
  const srv=fakeServer(),A=dev();const a=await connect(srv.tr,'phrase number one',{iter:IT});A.add(ev('span',{id:'s1',cat:'x',start:1,end:2}));await syncOnce(A,srv.tr,a.key);
  const name=[...srv.rows.keys()].find(k=>k.startsWith('shard-'));const o=JSON.parse(srv.rows.get(name).blob);const ct=unb64(o.ct);ct[0]^=255;o.ct=b64(ct);srv.rows.get(name).blob=JSON.stringify(o);
  const B=dev();B.add(ev('span',{id:'mine',cat:'x',start:5,end:6}));const before=fingerprint(B);
  await assert.rejects(syncOnce(B,srv.tr,a.key),/bad key/);assert.equal(B.live('span').length,1);assert.ok(B.get('mine'));
  /* a row swapped into another shard's place */
  const srv2=fakeServer(),C=dev();const c=await connect(srv2.tr,'phrase number one',{iter:IT});for(let i=0;i<60;i++)C.add(ev('span',{id:'k'+i,cat:'x',start:i,end:i+1}));await syncOnce(C,srv2.tr,c.key);
  const [n1,n2]=[...srv2.rows.keys()].filter(k=>k.startsWith('shard-'));const t=srv2.rows.get(n1).blob;srv2.rows.get(n1).blob=srv2.rows.get(n2).blob;srv2.rows.get(n2).blob=t;
  await assert.rejects(syncOnce(dev(),srv2.tr,c.key),/bad key/);
});
test('sync: junk events inside a valid blob cannot poison the log',async()=>{
  const srv=fakeServer(),A=dev();const a=await connect(srv.tr,'phrase number one',{iter:IT});
  const junk=[null,5,'x',{},{id:7,kind:'span'},{id:'ok',kind:'span',ts:1,rev:1,cat:'x',start:1,end:2}];
  const key=a.key;for(let n=0;n<SHARDS;n++){srv.rows.set('shard-'+n,{u:1,blob:await seal(key,'shard-'+n,junk)})}
  await syncOnce(A,srv.tr,key);assert.ok(A.size<=1);assert.ok(!A.all().some(e=>typeof e.id!=='string'));
});
test('sync: three devices, 300 random changes, everyone ends identical',async()=>{
  const srv=fakeServer(),D=[dev(),dev(),dev()],K=[];for(let i=0;i<3;i++)K.push((await connect(srv.tr,'phrase number one',{iter:IT})).key);
  let seed=5;const R=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;let id=0;
  for(let step=0;step<300;step++){const d=Math.floor(R()*3),L=D[d],x=R();
    if(x<.6)L.add(ev('span',{id:'e'+(id++),cat:'x',start:step,end:step+1},step));
    else if(x<.8){const l=L.live('span');if(l.length)L.remove(l[Math.floor(R()*l.length)].id,step)}
    else{const l=L.live('span');if(l.length)L.edit(l[Math.floor(R()*l.length)].id,{end:step+9},step)}
    if(R()<.15)await syncOnce(L,srv.tr,K[d]);}
  for(let r=0;r<2;r++)for(let d=0;d<3;d++)await syncOnce(D[d],srv.tr,K[d]);
  assert.equal(fingerprint(D[0]),fingerprint(D[1]));assert.equal(fingerprint(D[1]),fingerprint(D[2]));
});
/* the real transport, against a tiny stand-in for the Supabase REST API */
function mockRest(){const rows=new Map(),seen=[];const s=http.createServer((req,res)=>{let body='';req.on('data',c=>body+=c);req.on('end',()=>{
  const u=new URL(req.url,'http://x');seen.push({m:req.method,p:u.pathname,auth:req.headers.authorization,key:req.headers.apikey});
  const send=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
  if(u.pathname==='/auth/v1/token'){const j=JSON.parse(body);return j.password==='pw'?send(200,{access_token:'TOK'}):send(400,{})}
  if(req.headers.authorization!=='Bearer TOK')return send(401,{});
  const id=(u.searchParams.get('id')||'').replace(/^eq\./,''),uu=u.searchParams.get('u');
  if(req.method==='GET'){const idp=u.searchParams.get('id')||'',sel=(u.searchParams.get('select')||'').split(',');let list=[...rows.entries()].map(([i,r])=>({id:i,u:r.u,blob:r.blob}));
    if(idp.startsWith('eq.'))list=list.filter(r=>r.id===idp.slice(3));else if(idp.startsWith('in.(')){const set=idp.slice(4,-1).split(',');list=list.filter(r=>set.includes(r.id))}
    return send(200,list.map(r=>Object.fromEntries(sel.map(k=>[k,r[k]]))))}
  if(req.method==='POST'){const j=JSON.parse(body);if(rows.has(j.id))return send(201,[]);rows.set(j.id,{u:j.u,blob:j.blob});return send(201,[j])}
  if(req.method==='PATCH'){const r=rows.get(id),exp=+(uu||'').replace(/^eq\./,''),j=JSON.parse(body);if(!r||r.u!==exp)return send(200,[]);r.u=j.u;r.blob=j.blob;return send(200,[j])}
  send(405,{})})});
  return new Promise(r=>s.listen(0,'127.0.0.1',()=>r({url:'http://127.0.0.1:'+s.address().port,rows,seen,close:()=>new Promise(x=>s.close(x))})))}
test('real transport: sign in, sync two devices through a REST stand-in, nothing readable on the server',async()=>{
  const srv=await mockRest();
  try{
    await assert.rejects(signIn({url:srv.url,apikey:'k',email:'a@b.c',password:'nope'}),/not accepted/);
    const token=(await signIn({url:srv.url,apikey:'k',email:'a@b.c',password:'pw'})).access;assert.equal(token,'TOK');
    const tr=restTransport({url:srv.url,apikey:'k',token}),A=dev(),B=dev();A.add(ev('span',{id:'s1',cat:'a:gym',start:1,end:2}));
    const a=await connect(tr,'phrase number one',{iter:IT});await syncOnce(A,tr,a.key);const b=await connect(tr,'phrase number one',{iter:IT});await syncOnce(B,tr,b.key);
    assert.ok(B.get('s1'));assert.ok(![...srv.rows.values()].some(r=>r.blob.includes('gym')));
    assert.ok(srv.seen.every(x=>x.key==='k'));
    await assert.rejects(restTransport({url:srv.url,apikey:'k',token:'bad'}).get('salt'),/401/);
  }finally{await srv.close()}
});
/* the quick path: versions first, then only changed shards, uploads in parallel */
function fastServer(){const s=fakeServer();s.heads=0;s.many=0;s.fetched=0;
  s.tr.heads=async()=>{s.heads++;return [...s.rows.entries()].map(([id,r])=>({id,u:r.u}))};
  s.tr.getMany=async ids=>{s.many++;s.fetched+=ids.length;return ids.filter(i=>s.rows.has(i)).map(i=>({id:i,u:s.rows.get(i).u,blob:s.rows.get(i).blob}))};
  const g=s.tr.get;s.tr.get=async id=>{throw new Error('slow path used for '+id)};s.slowGet=g;return s}
test('quick sync: nothing new = one tiny request; a change moves only its own shard',async()=>{
  const srv=fastServer(),A=dev(),B=dev();
  const salt=newSalt();srv.rows.set('salt',{u:1,blob:salt});const key=await deriveKey('phrase number one',salt,IT);
  for(let i=0;i<50;i++)A.add(ev('span',{id:'x'+i,cat:'x',start:i,end:i+1}));
  let ca=(await syncOnce(A,srv.tr,key)).cache,cb=(await syncOnce(B,srv.tr,key)).cache;assert.equal(fingerprint(A),fingerprint(B));
  const h=srv.heads,m=srv.many,w=srv.writes;
  ca=(await syncOnce(A,srv.tr,key,{cache:ca})).cache;
  assert.equal(srv.heads-h,1);assert.equal(srv.many-m,0,'no downloads');assert.equal(srv.writes-w,0,'no uploads');
  B.add(ev('span',{id:'new-one',cat:'x',start:1,end:2}));const r1=await syncOnce(B,srv.tr,key,{cache:cb});cb=r1.cache;assert.equal(r1.pushed,1,'one shard uploaded');
  const f=srv.fetched;const r2=await syncOnce(A,srv.tr,key,{cache:ca});ca=r2.cache;
  assert.equal(srv.fetched-f,1,'one shard downloaded');assert.equal(r2.pulled,1);assert.ok(A.get('new-one'));assert.equal(r2.pushed,0);
  /* deletes travel the same way */
  A.remove('x3');await syncOnce(A,srv.tr,key,{cache:ca});await syncOnce(B,srv.tr,key,{cache:cb});assert.equal(B.get('x3'),null);
  /* full=true ignores the cache and still agrees */
  const r3=await syncOnce(B,srv.tr,key,{cache:cb,full:true});assert.equal(r3.pushed,0);assert.equal(fingerprint(A),fingerprint(B));
});
test('quick sync: simultaneous writers with caches lose nothing; a wiped server is refilled',async()=>{
  const srv=fastServer(),D=[dev(),dev(),dev()],C=[null,null,null];
  const salt=newSalt();srv.rows.set('salt',{u:1,blob:salt});const key=await deriveKey('phrase number one',salt,IT);
  let seed=9;const R=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;let id=0;
  for(let step=0;step<240;step++){const d=Math.floor(R()*3),L=D[d],x=R();
    if(x<.6)L.add(ev('span',{id:'e'+(id++),cat:'x',start:step,end:step+1},step));
    else if(x<.8){const l=L.live('span');if(l.length)L.remove(l[Math.floor(R()*l.length)].id,step)}
    else{const l=L.live('span');if(l.length)L.edit(l[Math.floor(R()*l.length)].id,{end:step+9},step)}
    if(R()<.2){const res=await Promise.all([0,1,2].filter(i=>i===d||R()<.3).map(async i=>[i,(await syncOnce(D[i],srv.tr,key,{cache:C[i]})).cache]));res.forEach(([i,c])=>C[i]=c)}}
  for(let r=0;r<2;r++)for(let d=0;d<3;d++)C[d]=(await syncOnce(D[d],srv.tr,key,{cache:C[d]})).cache;
  assert.equal(fingerprint(D[0]),fingerprint(D[1]));assert.equal(fingerprint(D[1]),fingerprint(D[2]));
  /* the server loses its shards: the next device to sync puts everything back */
  [...srv.rows.keys()].filter(k=>k.startsWith('shard-')).forEach(k=>srv.rows.delete(k));
  await syncOnce(D[0],srv.tr,key,{cache:C[0]});const E=dev();await syncOnce(E,srv.tr,key);assert.equal(fingerprint(E),fingerprint(D[0]));
});
