/* The new tracker opens, imports the old history ONCE, and never writes to, changes or deletes the old tracker's storage. Also: no outside network calls. */
import test from 'node:test';import assert from 'node:assert/strict';
import {pw,REPO,serve,makeLegacy} from './helpers.mjs';
import {makeLegacyEngine} from '../core/legacy-engine.js';
const NOW=Date.parse('2026-12-20T12:00:00Z');   /* launch day, 6 days after the last old day */
async function boot(b,srv,{legacy,extra}={}){
  const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block'});const p=await ctx.newPage();const errs=[],reqs=[];
  p.on('pageerror',e=>errs.push(e.message));p.on('request',r=>reqs.push(r.url()));
  await p.clock.install({time:new Date(NOW)});
  await p.addInitScript(([leg,ex])=>{
    window.__writes=[];const so=Storage.prototype.setItem,ro=Storage.prototype.removeItem,co=Storage.prototype.clear;
    Storage.prototype.setItem=function(k,v){window.__writes.push(['set',k]);return so.call(this,k,v)};Storage.prototype.removeItem=function(k){window.__writes.push(['remove',k]);return ro.call(this,k)};Storage.prototype.clear=function(){window.__writes.push(['clear']);return co.call(this)};
    if(leg!==null&&!so.call(localStorage,'x',''))0;
    if(leg!==null&&localStorage.getItem('sp5')===null){so.call(localStorage,'sp5',leg);so.call(localStorage,'sp5-ms','{"seen":[]}');so.call(localStorage,'sp5-inbox','{"q":[]}')}
    if(ex)so.call(localStorage,ex[0],ex[1]);
  },[legacy,extra||null]);
  return{ctx,p,errs,reqs};
}
test('first launch imports once, old data untouched, nothing leaves the device',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const data=makeLegacy(9,Date.parse('2026-12-14T12:00:00Z')),raw=JSON.stringify(data),eng=makeLegacyEngine(data,Date.parse('2026-12-14T12:00:00Z'));
    const {ctx,p,errs,reqs}=await boot(b,srv,{legacy:raw});
    await p.goto(srv.url+'daily/index.html');await p.waitForTimeout(400);
    const txt=await p.textContent('#out');assert.match(txt,/Imported \d+ work sessions and \d+ days/);assert.match(txt,new RegExp('streak: '+eng.curStreak()+' days'));
    const r=await p.evaluate(()=>({sp5:localStorage.getItem('sp5'),ms:localStorage.getItem('sp5-ms'),inb:localStorage.getItem('sp5-inbox'),writes:window.__writes.map(w=>w.join(':')),freeze:window.__dt.log.get('L:freeze'),n:window.__dt.log.size}));
    assert.equal(r.sp5,raw,'old tracker data is byte-for-byte identical');assert.equal(r.ms,'{"seen":[]}');assert.equal(r.inb,'{"q":[]}');
    assert.ok(r.writes.every(w=>w.startsWith('set:dt1-')),'only dt1-* keys were written: '+r.writes.join(','));
    assert.ok(r.freeze&&r.freeze.from==='2026-12-15'&&r.freeze.to==='2026-12-19','the unused days are paused: '+JSON.stringify(r.freeze));
    assert.deepEqual(errs,[]);assert.ok(reqs.every(u=>u.startsWith(srv.url)),'every request stayed on this site: '+reqs.filter(u=>!u.startsWith(srv.url)).join(','));
    // second launch: no re-import, no duplicates
    await p.reload();await p.waitForTimeout(300);
    const r2=await p.evaluate(()=>({n:window.__dt.log.size,w:window.__writes.length,txt:document.getElementById('out').textContent}));
    assert.equal(r2.n,r.n,'same number of events after reopening');
    await ctx.close();
  }finally{await b.close();await srv.close()}
});
test('no old tracker on this device, or damaged data: opens fine, still never touches sp5',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    for(const [name,legacy] of [['absent',null],['not json','{oops'],['wrong shape','[1,2,3]'],['empty object','{}']]){
      const {ctx,p,errs}=await boot(b,srv,{legacy});await p.goto(srv.url+'daily/index.html');await p.waitForTimeout(300);
      const r=await p.evaluate(()=>({txt:document.getElementById('out').textContent,w:window.__writes.map(x=>x.join(':')),sp5:localStorage.getItem('sp5')}));
      assert.deepEqual(errs,[],name);assert.ok(r.w.every(x=>x.startsWith('set:dt1-')),name+': '+r.w.join(','));
      if(legacy!==null)assert.equal(r.sp5,legacy,name+': left exactly as it was');
      assert.doesNotMatch(r.txt,/went wrong/,name);await ctx.close();
    }
  }finally{await b.close();await srv.close()}
});
