/* Bug hunt: random clicking and typing, storage that fails, damaged data, midnight, a page left open all night. */
import test from 'node:test';import assert from 'node:assert/strict';
import {pw,REPO,serve,rng} from './helpers.mjs';
const KINDS=['span','timer','done','metric','mode','freeze','config','legacy','legacyday','signal','suggestion'];
async function page(b,srv,{init,width=360,time='2026-12-16T09:00:00Z'}={}){
  const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width,height:800}});const p=await ctx.newPage();const errs=[],reqs=[];
  p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});p.on('request',r=>reqs.push(r.url()));
  await p.clock.install({time:new Date(time)});if(init)await p.addInitScript(init);
  await p.goto(srv.url+'daily/index.html');await p.waitForSelector('#app *');return{ctx,p,errs,reqs};
}
async function invariants(p,label){
  const r=await p.evaluate(()=>{window.__dt&&window.__dt.flush();const ev=JSON.parse(localStorage.getItem('dt1-events')||'[]');
    return{keys:Object.keys(localStorage),sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,empty:!document.getElementById('app').textContent.trim(),
      bad:ev.filter(e=>!e||typeof e.id!=='string'||typeof e.kind!=='string'||typeof e.rev!=='number').length,
      spans:ev.filter(e=>e.kind==='span'&&!e.del&&!(e.end>e.start)).length,timers:ev.filter(e=>e.kind==='timer'&&!e.del).length,
      nan:(document.getElementById('app').textContent.match(/.{0,30}(NaN|undefined|Infinity|null).{0,30}/)||[false])[0]}});
  assert.ok(r.keys.every(k=>k.startsWith('dt1-')),label+' keys '+r.keys);assert.ok(r.sw<=r.cw,label+' sideways scroll');assert.equal(r.empty,false,label+' blank page');
  assert.equal(r.bad,0,label+' malformed events');assert.equal(r.spans,0,label+' span with no length');assert.ok(r.timers<=1,label+' more than one timer');assert.equal(r.nan,false,label+' shows NaN/undefined');
}
const JUNK=['','   ','dev','dev 2h','gym 1h30','study 2-4pm','x'.repeat(200),'<b>dev</b> 1h','dev 999h','dev -1h','😀😀','dev 1h yesterday','shorts 20m monday','0','1e9','  dev   45m  ','dev 11pm-1am','dev 99:99-100:00'];
test('monkey: 3 seeds x 250 random actions, invariants checked every 10 steps',{timeout:240000},async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    for(const seed of (process.env.SEEDS||'1,2,3').split(',').map(Number)){
      const R=rng(seed*7919),{ctx,p,errs,reqs}=await page(b,srv);
      p.on('dialog',d=>{const x=R();d.accept(x<.3?String(Math.floor(R()*100)):x<.5?'-5':x<.6?'abc':x<.7?'99999':'20').catch(()=>{})});
      for(let step=0;step<250;step++){
        const x=R();
        try{
          if(x<.40){const btns=p.locator('#app button:visible, #app select:visible');const n=await btns.count();if(n){const i=Math.floor(R()*n),el=btns.nth(i),tag=await el.evaluate(e=>e.tagName);
            if(tag==='SELECT'){const opts=await el.locator('option').evaluateAll(o=>o.map(x=>x.value));await el.selectOption(opts[Math.floor(R()*opts.length)],{timeout:800})}else await el.click({timeout:800,force:true})}}
          else if(x<.65){const inp=p.locator('input[aria-label="Quick add"]');if(await inp.count()){await inp.fill(JUNK[Math.floor(R()*JUNK.length)],{timeout:800});await inp.press('Enter',{timeout:800})}}
          else if(x<.80){await p.clock.fastForward(Math.floor(R()*3*3600e3))}
          else if(x<.87){await p.reload();await p.waitForSelector('#app *')}
          else if(x<.93){const t=['Today','Week','Plan','Log','Settings'][Math.floor(R()*5)];await p.locator('nav >> text='+t).click({timeout:800})}
          else await p.keyboard.press(['Tab','Enter','Escape','Space'][Math.floor(R()*4)]);
        }catch(e){if(!/Timeout|detached|Execution context|closed|not attached/.test(e.message))throw e}
        if(step%10===9)await invariants(p,'seed '+seed+' step '+step);
      }
      await invariants(p,'seed '+seed+' end');assert.deepEqual(errs,[],'seed '+seed+': '+errs.join(' | '));assert.ok(reqs.every(u=>u.startsWith(srv.url)));await ctx.close();
    }
  }finally{await b.close();await srv.close()}
});
test('saving fails (storage full): the app keeps working and tells you',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const init=`window.__fail=false;const so=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(window.__fail&&k==='dt1-events')throw new DOMException('full','QuotaExceededError');return so.call(this,k,v)}`;
    const {ctx,p,errs}=await page(b,srv,{init});
    await p.evaluate(()=>{window.__fail=true});await p.fill('input[aria-label="Quick add"]','dev 2h');await p.press('input[aria-label="Quick add"]','Enter');await p.evaluate(()=>window.__dt.flush());
    assert.match(await p.textContent('#app'),/cannot save/);assert.match(await p.textContent('#app'),/Day kept/,'still works in memory');
    await p.evaluate(()=>{window.__fail=false;window.__dt.flush()});assert.doesNotMatch(await p.textContent('#app'),/cannot save/);
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('dt1-events')).filter(e=>e.kind==='span').length),1,'saved once storage works again');
    assert.deepEqual(errs,[]);await ctx.close();
  }finally{await b.close();await srv.close()}
});
test('storage blocked entirely (private mode): opens, works for the session, no crash',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const init=`Object.defineProperty(window,'localStorage',{get(){throw new DOMException('blocked','SecurityError')}})`;
    const ctx=await b.newContext({serviceWorkers:'block'});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));await p.addInitScript(init);
    await p.clock.install({time:new Date('2026-12-16T15:00:00Z')});await p.goto(srv.url+'daily/index.html');await p.waitForTimeout(500);
    const t=await p.textContent('#app');assert.match(t,/will not let the app save/);assert.doesNotMatch(t,/went wrong/);
    await p.fill('input[aria-label="Quick add"]','dev 2h');await p.press('input[aria-label="Quick add"]','Enter');assert.match(await p.textContent('#app'),/Day kept/);assert.deepEqual(errs,[]);
    await ctx.close();
  }finally{await b.close();await srv.close()}
});
test('damaged saved data is kept aside, never overwritten, and the app still opens',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    for(const bad of ['{oops','"string"','{"a":1}','[1,null,"x",{"id":1},{"id":"ok","kind":"span","ts":1,"rev":1,"cat":"x","start":1,"end":2}]']){
      const init=`if(!sessionStorage.getItem('seeded')){localStorage.setItem('dt1-events',${JSON.stringify(bad)});sessionStorage.setItem('seeded','1')}`;
      const {ctx,p,errs}=await page(b,srv,{init});
      await p.fill('input[aria-label="Quick add"]','dev 1h');await p.press('input[aria-label="Quick add"]','Enter');await p.evaluate(()=>window.__dt.flush());
      const r=await p.evaluate(()=>({kept:localStorage.getItem('dt1-events-unreadable'),n:JSON.parse(localStorage.getItem('dt1-events')).length}));
      if(!bad.startsWith('[')){assert.equal(r.kept,bad,'original kept: '+bad)}
      assert.deepEqual(errs,[],bad);await invariants(p,bad);await ctx.close();
    }
  }finally{await b.close();await srv.close()}
});
test('midnight: a page left open rolls over to the new day, a running timer is split across it',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const {ctx,p,errs}=await page(b,srv,{time:'2026-12-16T23:30:00Z'});
    assert.match(await p.textContent('#app'),/Wednesday 16 Dec/);
    await p.click('button:has-text("Development")');await p.click('button:has-text("Start")');
    await p.clock.fastForward(90*60e3);   /* now 01:00 on the 17th */
    await p.waitForTimeout(100);assert.match(await p.textContent('#app'),/Thursday 17 Dec/,'the date rolled over by itself');
    await p.click('button:has-text("Finish")');
    const by=await p.evaluate(()=>{const s=window.__dt.log.live('span').map(x=>[new Date(x.start).toISOString().slice(0,10),new Date(x.end).toISOString().slice(0,10),(x.end-x.start)/60000]);return s});
    assert.equal(by.length,1);assert.equal(Math.round(by[0][2]),90);
    await p.click('nav >> text=Week');assert.deepEqual(errs,[]);await ctx.close();
  }finally{await b.close();await srv.close()}
});
