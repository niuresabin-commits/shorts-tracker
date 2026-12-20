/* Log tab: grouped by day, tap a row to change category or times (with undo); smart default category; notes never contradict. */
import test from 'node:test';import assert from 'node:assert/strict';
import {pw,REPO,serve} from './helpers.mjs';
const NOW=Date.parse('2026-12-16T15:30:00Z');
const txt=p=>p.textContent('#app');
const spans=p=>p.evaluate(()=>window.__dt.log.live('span').map(s=>({cat:s.cat,start:s.start,end:s.end})).sort((a,b)=>a.start-b.start));
test('log: change a block, undo it, guard bad times, past midnight',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:390,height:844}});const p=await ctx.newPage();
    const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
    await p.clock.install({time:new Date(NOW)});await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    /* smart default: the category used most lately is preselected */
    await p.fill('input[aria-label="Quick add"]','study 1-3pm');await p.press('input[aria-label="Quick add"]','Enter');
    await p.fill('input[aria-label="Quick add"]','gym 1h yesterday');await p.press('input[aria-label="Quick add"]','Enter');
    await p.reload();await p.waitForSelector('.status');
    assert.equal(await p.textContent('.chip[aria-pressed="true"]'),'Study');
    await p.click('nav >> text=Log');await p.click('summary:has-text("Edit blocks")');const t=await txt(p);assert.match(t,/Today/);assert.match(t,/Yesterday/);assert.doesNotMatch(t,/2026-12/);
    /* change category + times */
    await p.click('button.logrow.tap:has-text("Study")');
    await p.selectOption('.logrow.edit select','a:dev');await p.fill('input[aria-label="Start time"]','13:30');await p.fill('input[aria-label="End time"]','15:00');
    await p.click('.logrow.edit >> button:has-text("Save")');await p.waitForSelector('.toast');
    let s=await spans(p);const today=s.find(x=>x.start>=Date.parse('2026-12-16T00:00:00Z'));
    assert.equal(today.cat,'a:dev');assert.equal(today.start,Date.parse('2026-12-16T13:30:00Z'));assert.equal(today.end,Date.parse('2026-12-16T15:00:00Z'));
    await p.click('.toast button');s=await spans(p);const back=s.find(x=>x.start>=Date.parse('2026-12-16T00:00:00Z'));
    assert.equal(back.cat,'a:study');assert.equal(back.start,Date.parse('2026-12-16T13:00:00Z'));
    /* an end in the future is refused */
    await p.click('button.logrow.tap:has-text("Study")');await p.fill('input[aria-label="End time"]','17:00');await p.click('.logrow.edit >> button:has-text("Save")');
    assert.match(await p.textContent('.toast'),/future/);await p.click('.logrow.edit >> button:has-text("Cancel")');
    /* yesterday's block can run past midnight */
    await p.click('button.logrow.tap:has-text("Gym")');const st=await p.inputValue('input[aria-label="Start time"]');
    await p.fill('input[aria-label="Start time"]','23:00');await p.fill('input[aria-label="End time"]','00:30');await p.click('.logrow.edit >> button:has-text("Save")');
    s=await spans(p);const g=s.find(x=>x.cat==='a:gym');assert.equal(g.end-g.start,90*60000,st);
    /* goal notes: never "on pace" and "behind" at once */
    await p.click('nav >> text=Today');assert.doesNotMatch(await txt(p),/On pace for today · behind/);
    assert.deepEqual(errs,[]);await ctx.close();
  }finally{await b.close();srv.close&&srv.close()}
});
test('timer: started / stopped earlier with one tap, no pop-ups',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:390,height:844}});const p=await ctx.newPage();
    const errs=[],dialogs=[];p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>{dialogs.push(d.message());d.dismiss()});
    await p.clock.install({time:new Date(NOW)});await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    await p.click('button:has-text("Started earlier")');await p.click('.ago >> button:has-text("45 min")');await p.waitForSelector('#clock');
    assert.match(await p.textContent('#clock'),/^0:45:/);
    await p.click('button:has-text("I stopped earlier")');
    const chips=await p.locator('.ago .chip').allTextContents();assert.deepEqual(chips,['5 min','10 min','15 min','30 min'],'only times inside the session');
    await p.click('.ago >> button:has-text("15 min")');await p.waitForSelector('.toast');assert.match(await p.textContent('.toast'),/Saved 30m/);
    /* typed minutes, with a guard */
    await p.click('button:has-text("Started earlier")');await p.fill('input[aria-label="Minutes ago"]','9999');await p.click('.ago >> button:has-text("OK")');
    assert.match(await p.textContent('.toast'),/between 0 and 720/);
    await p.fill('input[aria-label="Minutes ago"]','20');await p.press('input[aria-label="Minutes ago"]','Enter');assert.match(await p.textContent('#clock'),/^0:20:/);
    assert.deepEqual(dialogs,[]);assert.deepEqual(errs,[]);await ctx.close();
  }finally{await b.close();srv.close&&srv.close()}
});
test('regression: timer twice in a row and gym visit toggled twice both work in the app',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:390,height:844}});const p=await ctx.newPage();
    const errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.clock.install({time:new Date(NOW)});await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    for(let i=0;i<2;i++){await p.click('button:has-text("Started earlier")');await p.click('.ago >> button:has-text("30 min")');await p.waitForSelector('#clock');await p.click('button:has-text("Finish")');await p.waitForSelector('.toast');assert.match(await p.textContent('.toast'),/Saved 30m/,'round '+i)}
    for(let i=0;i<2;i++){await p.click('button:has-text("I went today")');assert.match(await txt(p),/Done today/);await p.click('button:has-text("Undo today")');assert.doesNotMatch(await txt(p),/Done today/)}
    await p.click('button:has-text("I went today")');await p.reload();await p.waitForSelector('.status');assert.match(await txt(p),/Done today/);
    assert.deepEqual(errs,[]);await ctx.close();
  }finally{await b.close();srv.close&&srv.close()}
});
test('end-of-day check: shown once for time the Mac added, one tap to confirm, undoable; Change opens the Log',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:390,height:844}});const p=await ctx.newPage();
    const errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.clock.install({time:new Date('2026-12-16T18:00:00Z')});await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    assert.doesNotMatch(await txt(p),/Check what your Mac added/,'nothing to check yet');
    await p.evaluate(()=>{const L=window.__dt.log,d=Date.parse('2026-12-16T00:00:00Z');
      L.add({id:'h1',kind:'span',ts:1,rev:1,cat:'a:dev',start:d+9*36e5,end:d+10.5*36e5,src:'helper'});L.add({id:'h2',kind:'span',ts:1,rev:1,cat:'a:dev',start:d+13*36e5,end:d+14*36e5,src:'helper'});window.__dt.flush();window.__dt.draw()});
    let t=await txt(p);assert.match(t,/Check what your Mac added/);assert.match(t,/Today · 2h 30m/);assert.match(t,/2 blocks/);
    await p.click('button:has-text("Looks right")');assert.doesNotMatch(await txt(p),/Check what your Mac added/);
    await p.click('.toast button');assert.match(await txt(p),/Check what your Mac added/,'undo brings it back');
    await p.click('button:has-text("Change something")');assert.equal(await p.textContent('h1'),'Log');assert.match(await txt(p),/from your Mac/);
    await p.click('nav >> text=Today');await p.click('button:has-text("Looks right")');await p.reload();await p.waitForSelector('.status');
    assert.doesNotMatch(await txt(p),/Check what your Mac added/,'stays confirmed after reload');
    assert.deepEqual(errs,[]);await ctx.close();
  }finally{await b.close();srv.close&&srv.close()}
});
test('Log dashboard: charts for the week, tap a day for details, colours stay with their category, nothing external',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:390,height:844}});const p=await ctx.newPage();
    const errs=[],out=[];p.on('pageerror',e=>errs.push(e.message));p.on('request',r=>{if(!r.url().startsWith(srv.url))out.push(r.url())});
    await p.clock.install({time:new Date(NOW)});await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    await p.click('nav >> text=Log');assert.match(await txt(p),/Nothing yet/,'friendly empty state, no empty charts');assert.equal(await p.locator('.stack').count(),0);
    await p.evaluate(()=>{const L=window.__dt.log,d=n=>Date.parse('2026-12-16T00:00:00Z')+n*864e5,h=3600e3;
      const add=(i,cat,day,a,b)=>L.add({id:'d'+i,kind:'span',ts:1,rev:1,cat,start:d(day)+a*h,end:d(day)+b*h,src:'manual'});
      add(1,'a:dev',0,9,12);add(2,'a:gym',0,13,14);add(3,'a:dev',-1,10,12);add(4,'a:study',-2,15,17);add(5,'a:dev',-9,9,10);
      for(let i=0;i<20;i++)add(10+i,'a:dev',-3-i,9,10);window.__dt.flush();window.__dt.draw()});
    await p.click("nav >> text=Log");
    const t=await txt(p);assert.match(t,/Last 7 days/);assert.match(t,/Where it went/);assert.match(t,/Last 4 weeks/);assert.match(t,/When you work/);
    assert.equal(await p.locator('.dcol').count(),7);assert.equal(await p.locator('h1').count(),1);
    const colorOf=async cat=>p.evaluate(c=>window.getComputedStyle(document.querySelector('.wrow .dot[style*="background"]')).backgroundColor,cat);
    /* today is selected: 3h dev + 1h gym */
    assert.match(await p.textContent('.pick'),/Today.*4h/);
    await p.click('.dcol >> nth=4');assert.match(await p.textContent('.pick'),/2h/);assert.equal(await p.getAttribute('.dcol >> nth=4','aria-pressed'),'true');
    /* the same category keeps its colour in the stack, the list and the day detail */
    const cols=await p.evaluate(()=>[...document.querySelectorAll('.wrow')].map(r=>[r.querySelector('.wn').textContent,getComputedStyle(r.querySelector('.dot')).backgroundColor]));
    const dev=cols.find(c=>/Development/.test(c[0]))[1],gym=cols.find(c=>/Gym/.test(c[0]))[1];assert.notEqual(dev,gym);
    await p.click('.dcol >> nth=6');const pickDot=await p.evaluate(()=>[...document.querySelectorAll('.pr')].map(r=>[r.textContent,getComputedStyle(r.querySelector('.dot')).backgroundColor]));
    assert.equal(pickDot.find(x=>/Development/.test(x[0]))[1],dev);
    /* editing is still one tap away */
    assert.equal(await p.locator('button.logrow.tap').first().isVisible(),false,'blocks are tucked away until opened');
    await p.click('summary:has-text("Edit blocks")');assert.equal(await p.locator('button.logrow.tap').first().isVisible(),true);
    assert.deepEqual(errs,[]);assert.deepEqual(out,[]);await ctx.close();
  }finally{await b.close();srv.close&&srv.close()}
});
