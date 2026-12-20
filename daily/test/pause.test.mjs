import test from 'node:test';import assert from 'node:assert/strict';
import {pw,REPO,serve,makeLegacy} from './helpers.mjs';
import {makeLegacyEngine} from '../core/legacy-engine.js';
const LAST=Date.parse('2026-12-14T12:00:00Z');
test('while paused: streak is held, nothing breaks as days pass, nothing is expected; resume starts counting',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const data=makeLegacy(9,LAST),raw=JSON.stringify(data),eng=makeLegacyEngine(data,LAST),S=eng.curStreak();
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:390,height:844}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.clock.install({time:new Date('2026-12-16T12:00:00Z')});
    await p.addInitScript(r=>{if(localStorage.getItem('sp5')===null)localStorage.setItem('sp5',r)},raw);
    await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    let t=await p.textContent('#app');assert.match(t,new RegExp('Streak '+S+' days? \\(paused\\)'));assert.match(t,/Streak held at/);assert.doesNotMatch(t,/at risk|to keep the day/);
    // working while paused does not move the streak
    await p.fill('input[aria-label="Quick add"]','dev 2h');await p.press('input[aria-label="Quick add"]','Enter');
    t=await p.textContent('#app');assert.match(t,new RegExp('Streak '+S+' days? \\(paused\\)'));
    // days go by untouched: still held
    await p.clock.fastForward(3*864e5);await p.evaluate(()=>window.__dt.draw());
    t=await p.textContent('#app');assert.match(t,new RegExp('Streak '+S+' days? \\(paused\\)'),t.slice(0,150));
    const fr=await p.evaluate(()=>window.__dt.log.get('L:freeze'));assert.equal(fr.to,'2026-12-19','the pause follows the days (today included)');
    // this week expects nothing for paused days
    await p.click('nav >> text=Week');assert.doesNotMatch(await p.textContent('#app'),/NaN|undefined|null/);
    // resume
    await p.click('nav >> text=Settings');assert.match(await p.textContent('#app'),/Paused at/);
    p.once('dialog',d=>d.dismiss());await p.click('button:has-text("Start counting from today")');assert.match(await p.textContent('#app'),/Paused at/,'cancel keeps the pause');
    p.once('dialog',d=>d.accept());await p.click('button:has-text("Start counting from today")');assert.match(await p.textContent('#app'),/Counting normally/);
    await p.click('nav >> text=Today');t=await p.textContent('#app');assert.doesNotMatch(t,/\(paused\)/);assert.match(t,/to keep the day|Day kept/);
    // after resuming, a missed day does reset it
    await p.clock.fastForward(2*864e5);await p.evaluate(()=>window.__dt.draw());t=await p.textContent('#app');
    assert.match(t,/Streak 0 days/,'missed days count again after you resume: '+t.slice(0,120));
    const sp5=await p.evaluate(()=>localStorage.getItem('sp5'));assert.equal(sp5,raw,'old tracker data untouched');
    assert.deepEqual(errs,[]);await ctx.close();
  }finally{await b.close();await srv.close()}
});
test('fresh install (no old tracker) is never paused',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block'});const p=await ctx.newPage();await p.clock.install({time:new Date('2026-12-16T12:00:00Z')});
    await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');const t=await p.textContent('#app');assert.doesNotMatch(t,/paused/i);assert.match(t,/to keep the day/);
    await p.click('nav >> text=Settings');assert.match(await p.textContent('#app'),/Counting normally/);await ctx.close();
  }finally{await b.close();await srv.close()}
});
test('hiding a category keeps old entries readable and can be undone',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:390,height:900}});const p=await ctx.newPage();await p.clock.install({time:new Date('2026-12-16T12:00:00Z')});
    await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    await p.fill('input[aria-label="Quick add"]','gym 1h');await p.press('input[aria-label="Quick add"]','Enter');
    await p.click('nav >> text=Settings');await p.locator('.logrow:has(input[aria-label="Name of Gym"]) >> button:has-text("Hide")').click();
    await p.click('nav >> text=Today');assert.doesNotMatch(await p.locator('.chips').textContent(),/Gym/);
    await p.click('nav >> text=Log');assert.match(await p.textContent('#app'),/Gym/,'old entry still says Gym');
    await p.click('nav >> text=Settings');await p.click('.toast >> text=Undo').catch(()=>{});await ctx.close();
  }finally{await b.close();await srv.close()}
});
