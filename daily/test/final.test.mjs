/* Final hunt (18 Dec): random use on top of 2 years of imported history, sync at real size, every screen at every width. */
import test from 'node:test';import assert from 'node:assert/strict';
import {pw,REPO,serve,rng,makeLegacy} from './helpers.mjs';
import {importLegacy} from '../core/legacy-import.js';import {Log,ev,fingerprint} from '../core/events.js';
import {connect,syncOnce} from '../core/sync.js';import {deriveKey,newSalt} from '../core/crypto.js';
const NOW=Date.parse('2026-12-18T15:00:00Z');
const bigLegacy=()=>makeLegacy(21,NOW-864e5,{start:'2025-01-01'});
test('sync at real size: 2 years of history, fast, small rows, two devices identical',async()=>{
  const log=new Log(importLegacy(bigLegacy(),NOW).events);assert.ok(log.all().length>2500,'size '+log.all().length);
  const rows=new Map();let reqs=0;
  const tr={async heads(){reqs++;return [...rows].map(([id,r])=>({id,u:r.u}))},async getMany(ids){reqs++;return ids.filter(i=>rows.has(i)).map(i=>({id:i,...rows.get(i)}))},
    async get(id){reqs++;return rows.get(id)||null},async put(id,blob,exp){reqs++;const r=rows.get(id);if(exp==null){if(r)return false;rows.set(id,{u:1,blob});return true}if(!r||r.u!==exp)return false;rows.set(id,{u:exp+1,blob});return true}};
  const salt=newSalt();rows.set('salt',{u:1,blob:salt});const key=await deriveKey('a long passphrase',salt,1000);
  let t=Date.now();const a=await syncOnce(log,tr,key);const first=Date.now()-t;
  const sizes=[...rows].filter(([id])=>id.startsWith('shard-')).map(([,r])=>r.blob.length);
  assert.ok(Math.max(...sizes)<400000,'largest row '+Math.max(...sizes)+' bytes (limit 4,000,000)');
  const B=new Log();t=Date.now();await syncOnce(B,tr,key);const pull=Date.now()-t;assert.equal(fingerprint(B),fingerprint(log));
  reqs=0;await syncOnce(log,tr,key,{cache:a.cache});assert.equal(reqs,1,'idle check is one request');
  assert.ok(first<8000&&pull<8000,'first push '+first+'ms, full pull '+pull+'ms');
});
async function open(b,srv,{width=390,legacy}={}){
  const ctx=await b.newContext({timezoneId:'Europe/London',serviceWorkers:'block',viewport:{width,height:820}});const p=await ctx.newPage(),errs=[],reqs=[];
  p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});p.on('request',r=>reqs.push(r.url()));
  await p.clock.install({time:new Date(NOW)});if(legacy)await p.addInitScript(r=>{if(localStorage.getItem('sp5')===null)localStorage.setItem('sp5',r)},legacy);
  await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');return{ctx,p,errs,reqs};
}
const check=async(p,label)=>{const r=await p.evaluate(()=>{window.__dt.flush();const t=document.getElementById('app').textContent;
  return{sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,bad:(t.match(/.{0,25}(NaN|undefined|Infinity|\bnull\b|\[object).{0,25}/)||[false])[0],keys:Object.keys(localStorage).filter(k=>!k.startsWith('dt1-')&&k!=='sp5'),h1:document.querySelectorAll('h1').length}});
  assert.ok(r.sw<=r.cw,label+' sideways scroll');assert.equal(r.bad,false,label+' shows '+r.bad);assert.deepEqual(r.keys,[],label);assert.equal(r.h1,1,label+' h1')};
test('every screen at 320, 390, 768 and 1280 wide on 2 years of real-shaped data: no overflow, no NaN, one heading',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch(),raw=JSON.stringify(bigLegacy());
  try{for(const w of [320,390,768,1280]){const {ctx,p,errs,reqs}=await open(b,srv,{width:w,legacy:raw});
    for(const t of ['Today','Week','Plan','Log','Settings']){await p.click('nav >> text='+t);await check(p,w+' '+t)}
    await p.click('nav >> text=Log');await p.click('summary:has-text("Edit blocks")');await check(p,w+' Log open');
    for(let i=0;i<7;i++){await p.click('.dcol >> nth='+i);await check(p,w+' day '+i)}
    assert.equal(await p.evaluate(()=>localStorage.getItem('sp5')),raw,'old tracker untouched');
    assert.deepEqual(errs,[]);assert.ok(reqs.every(u=>u.startsWith(srv.url)));await ctx.close()}}
  finally{await b.close();srv.close&&srv.close()}
});
test('monkey on imported history: 4 seeds x 200 random actions incl. Log taps, edits and days passing',{timeout:300000},async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch(),raw=JSON.stringify(bigLegacy());
  const JUNK=['dev 2h','gym 1h yesterday','study 1-3pm','x'.repeat(120),'<img src=x onerror=alert(1)> 1h','dev 99h','','😀 2h','dev 11pm-1am'];
  try{for(const seed of [11,12,13,14]){
    const R=rng(seed*104729),{ctx,p,errs,reqs}=await open(b,srv,{legacy:raw});p.on('dialog',d=>d.accept().catch(()=>{}));
    for(let step=0;step<200;step++){const x=R();
      try{
        if(x<.45){const els=p.locator('#app button:visible, #app select:visible, #app summary:visible');const n=await els.count();if(n){const el=els.nth(Math.floor(R()*n)),tag=await el.evaluate(e=>e.tagName);
          if(tag==='SELECT'){const o=await el.locator('option').evaluateAll(a=>a.map(x=>x.value));await el.selectOption(o[Math.floor(R()*o.length)],{timeout:800})}else await el.click({timeout:800,force:true})}}
        else if(x<.6){const i=p.locator('#app input[type=time]:visible');const n=await i.count();if(n)await i.nth(Math.floor(R()*n)).fill(['00:00','23:59','12:30','07:05'][Math.floor(R()*4)],{timeout:800})}
        else if(x<.72){const inp=p.locator('input[aria-label="Quick add"]');if(await inp.count()){await inp.fill(JUNK[Math.floor(R()*JUNK.length)],{timeout:800});await inp.press('Enter',{timeout:800})}}
        else if(x<.82)await p.clock.fastForward(Math.floor(R()*5*3600e3));
        else if(x<.88){await p.reload();await p.waitForSelector('#app *')}
        else await p.locator('nav >> text='+['Today','Week','Plan','Log','Settings'][Math.floor(R()*5)]).click({timeout:800});
      }catch(e){if(!/Timeout|detached|Execution context|closed|not attached|not visible|not an <input>|Malformed value/.test(e.message))throw e}
      if(step%20===19)await check(p,'seed '+seed+' step '+step);
    }
    const ev=await p.evaluate(()=>JSON.parse(localStorage.getItem('dt1-events')));
    assert.equal(ev.filter(e=>e.kind==='span'&&!e.del&&!(e.end>e.start)).length,0,'no zero-length blocks');assert.ok(ev.filter(e=>e.kind==='timer'&&!e.del).length<=1);
    assert.equal(await p.evaluate(()=>localStorage.getItem('sp5')),raw,'old tracker untouched');
    assert.deepEqual(errs,[],'seed '+seed+': '+errs.join(' | '));assert.ok(reqs.every(u=>u.startsWith(srv.url)));await ctx.close();
  }}finally{await b.close();srv.close&&srv.close()}
});
