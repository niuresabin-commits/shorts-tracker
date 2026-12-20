/* Sync from the screens, end to end: two browsers (phone + Mac) against a stand-in for the owner's Supabase (intercepted, nothing leaves this machine).
   Checks: off = no requests at all; sign in + passphrase; data crosses over; server sees only noise; wrong passphrase refused; pause travels; turn off keeps data. */
import test from 'node:test';import assert from 'node:assert/strict';
import {pw,REPO,serve,makeLegacy} from './helpers.mjs';
const NOW=Date.parse('2026-12-17T16:00:00Z'),HOST='https://jokqpfnopuqnudgvnybh.supabase.co';
function fakeSupabase({table=true}={}){
  const rows=new Map(),seen=[];let n=0;
  const handler=async route=>{
    const req=route.request(),u=new URL(req.url()),body=req.postData()||'';seen.push(req.method()+' '+u.pathname);
    const send=(status,o)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(o),headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
    if(req.method()==='OPTIONS')return send(200,{});
    if(u.pathname==='/auth/v1/token'){const j=JSON.parse(body);
      if(u.searchParams.get('grant_type')==='password')return j.email==='me@x.io'&&j.password==='pw123456'?send(200,{access_token:'T'+(++n),refresh_token:'R',expires_in:3600}):send(400,{error:'invalid_grant'});
      return j.refresh_token==='R'?send(200,{access_token:'T'+(++n),refresh_token:'R',expires_in:3600}):send(400,{})}
    if(!/^Bearer T\d+$/.test(req.headers()['authorization']||''))return send(401,{});
    if(!table)return send(404,{code:'PGRST205',message:"Could not find the table 'public.dt_sync' in the schema cache"});
    const id=(u.searchParams.get('id')||'').replace(/^eq\./,''),uu=u.searchParams.get('u');
    if(req.method()==='GET'){fake.gets++;const idp=u.searchParams.get('id')||'',sel=(u.searchParams.get('select')||'').split(',');let list=[...rows.entries()].map(([i,r])=>({id:i,u:r.u,blob:r.blob}));
      if(idp.startsWith('eq.'))list=list.filter(r=>r.id===idp.slice(3));else if(idp.startsWith('in.(')){const set=idp.slice(4,-1).split(',');list=list.filter(r=>set.includes(r.id))}
      return send(200,list.map(r=>Object.fromEntries(sel.map(k=>[k,r[k]]))))}
    if(req.method()==='POST'){const j=JSON.parse(body);if(rows.has(j.id))return send(201,[]);rows.set(j.id,{u:j.u,blob:j.blob});return send(201,[j])}
    if(req.method()==='PATCH'){const r=rows.get(id),exp=+(uu||'').replace(/^eq\./,''),j=JSON.parse(body);if(!r||r.u!==exp)return send(200,[]);r.u=j.u;r.blob=j.blob;return send(200,[j])}
    send(405,{});
  };
  const fake={rows,seen,handler,gets:0};return fake;
}
async function device(b,srv,fake,{legacy=null}={}){
  const ctx=await b.newContext({timezoneId:'Europe/London',serviceWorkers:'block',viewport:{width:390,height:844}});
  await ctx.route(HOST+'/**',fake.handler);
  const p=await ctx.newPage(),errs=[],out=[];p.on('pageerror',e=>errs.push(e.message));p.on('request',r=>{if(!r.url().startsWith(srv.url))out.push(r.url())});
  await p.clock.install({time:new Date(NOW)});if(legacy)await p.addInitScript(r=>{if(localStorage.getItem('sp5')===null)localStorage.setItem('sp5',r)},legacy);
  await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');return{ctx,p,errs,out};
}
async function turnOn(p,{pass='correct horse battery',again=pass,password='pw123456'}={}){
  await p.click('nav >> text=Settings');
  await p.fill('input[aria-label="Email"]','me@x.io');await p.fill('input[aria-label="Password"]',password);
  await p.fill('input[aria-label^="Sync passphrase"]',pass);await p.fill('input[aria-label="Passphrase again"]',again);
  await p.click('button:has-text("Turn on sync")');
}
const sp=(p,src)=>p.evaluate(s=>window.__dt.log.live('span').filter(x=>!s||x.src===s).length,src);
test('sync: off sends nothing; on carries data both ways, encrypted; mistakes are caught',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch(),fake=fakeSupabase();
  try{
    const mac=await device(b,srv,fake,{legacy:JSON.stringify(makeLegacy(9,NOW-864e5))}),phone=await device(b,srv,fake);
    /* off: nothing at all goes out, and the sync code is not even loaded */
    await mac.p.waitForTimeout(300);assert.deepEqual(mac.out,[]);assert.equal(fake.seen.length,0);
    assert.equal(await mac.p.evaluate(()=>performance.getEntriesByType('resource').some(e=>/sync\.js|crypto\.js/.test(e.name))),false);
    /* small mistakes stay local */
    await turnOn(mac.p,{again:'something else'});assert.match(await mac.p.textContent('.err'),/not the same/);assert.equal(fake.seen.length,0);
    await turnOn(mac.p,{password:'wrong-pass'});await mac.p.waitForFunction(()=>/not accepted/.test(document.querySelector('.err')?.textContent||''));
    /* Mac turns it on and uploads its history */
    await turnOn(mac.p);await mac.p.waitForFunction(()=>/On for me@x\.io/.test(document.getElementById('app').textContent),null,{timeout:20000});
    await mac.p.waitForFunction(()=>/Last synced/.test(document.getElementById('app').textContent),null,{timeout:20000});
    const macSpans=await sp(mac.p);assert.ok(macSpans>20);
    /* the server holds only noise */
    /* (searching the scrambled text for words would be wrong: random base64 can spell "span" by chance; check the decoded bytes instead) */
    for(const [id,r] of fake.rows){if(id==='salt')continue;const e=JSON.parse(r.blob);assert.deepEqual(Object.keys(e).sort(),['ct','iv','v'],id);
      const bytes=Buffer.from(e.ct,'base64');for(const w of ['Making Shorts','"kind"','"span"','legacy'])assert.ok(!bytes.includes(w),id+' leaks '+w)}
    assert.ok(fake.rows.has('salt')&&fake.rows.has('check'));
    /* phone: wrong passphrase is refused, right one brings everything over, including the paused streak */
    await turnOn(phone.p,{pass:'not the passphrase'});await phone.p.waitForFunction(()=>/Wrong passphrase/.test(document.querySelector('.err')?.textContent||''),null,{timeout:20000});
    await turnOn(phone.p);await phone.p.waitForFunction(()=>/Last synced/.test(document.getElementById('app').textContent),null,{timeout:20000});
    assert.equal(await sp(phone.p),macSpans);
    await phone.p.click('nav >> text=Today');assert.match(await phone.p.textContent('#app'),/\(paused\)/);assert.match(await phone.p.textContent('#app'),/Streak held at/);
    /* phone logs something, it reaches the Mac */
    await phone.p.fill('input[aria-label="Quick add"]','gym 1h');await phone.p.press('input[aria-label="Quick add"]','Enter');
    /* no buttons: the phone sends it ~2 s after the change, the Mac's 20 s check brings it in */
    await phone.p.clock.runFor(2500);await phone.p.waitForFunction(()=>!/"seen":\{\}/.test(localStorage.getItem('dt1-sync'))&&true);
    const g0=fake.gets;await mac.p.clock.runFor(20500);
    await mac.p.waitForFunction(()=>window.__dt.log.live('span').some(x=>x.src==='quick'),null,{timeout:15000});
    assert.ok(fake.gets-g0<=3,'a check is one small request plus the changed shard ('+(fake.gets-g0)+')');
    /* with nothing new, a check is ONE request */
    await mac.p.waitForTimeout(300);const g1=fake.gets;await mac.p.clock.runFor(20500);await mac.p.waitForTimeout(800);assert.equal(fake.gets-g1,1);
    /* a delete on the Mac reaches the phone */
    await mac.p.evaluate(()=>{const s=window.__dt.log.live('span').find(x=>x.src==='quick');window.__dt.log.remove(s.id);window.__dt.flush()});
    await mac.p.evaluate(()=>window.__dt.syncNow(true));await phone.p.evaluate(()=>window.__dt.syncNow(true));assert.equal(await sp(phone.p,'quick'),0);
    /* only the owner's server was contacted, and never with the password after sign-in */
    for(const d of [mac,phone])assert.ok(d.out.every(u=>u.startsWith(HOST)),d.out.join());
    assert.equal(await phone.p.evaluate(()=>Object.keys(localStorage).filter(k=>!k.startsWith('dt1-')).join()),'');
    assert.doesNotMatch(await phone.p.evaluate(()=>JSON.stringify(localStorage)),/pw123456|correct horse/);
    /* turn off keeps the data */
    await phone.p.click('nav >> text=Settings');phone.p.once('dialog',d=>d.accept());await phone.p.click('button:has-text("Turn off on this device")');
    await phone.p.waitForFunction(()=>/Turn on sync/.test(document.getElementById('app').textContent));assert.equal(await sp(phone.p),macSpans);
    assert.deepEqual(mac.errs,[]);assert.deepEqual(phone.errs,[]);
    await mac.ctx.close();await phone.ctx.close();
  }finally{await b.close();srv.close&&srv.close()}
});
test('sync: a missing table gives a clear instruction',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch(),fake=fakeSupabase({table:false});
  try{
    const d=await device(b,srv,fake);await turnOn(d.p);
    await d.p.waitForFunction(()=>/sync table is not set up/.test(document.querySelector('.err')?.textContent||''),null,{timeout:20000});
    assert.equal(await d.p.evaluate(()=>localStorage.getItem('dt1-sync')),null,'nothing half-on');
    await d.ctx.close();
  }finally{await b.close();srv.close&&srv.close()}
});
