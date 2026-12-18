import test from 'node:test';import assert from 'node:assert/strict';
import {pw,REPO,serve} from './helpers.mjs';
const NOW=Date.parse('2026-12-16T15:30:00Z');
async function open(b,srv,{ctx0,init}={}){
  const ctx=ctx0||await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:390,height:844}});const p=await ctx.newPage();
  const errs=[],reqs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});p.on('request',r=>reqs.push(r.url()));
  await p.clock.install({time:new Date(NOW)});if(init)await p.addInitScript(init);
  await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');return{ctx,p,errs,reqs};
}
const txt=p=>p.textContent('#app');
test('fresh install: timer, quick add, undo, mode, delete, tabs',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const {ctx,p,errs,reqs}=await open(b,srv);
    assert.match(await txt(p),/Wednesday 16 Dec/);assert.match(await txt(p),/1h to keep the day/);
    // timer
    await p.click('text=Gym');await p.click('button:has-text("Start")');await p.waitForSelector('#clock');
    await p.clock.runFor(65000);assert.match(await p.textContent('#clock'),/^0:01:0\d$/);
    await p.reload();await p.waitForSelector('#clock');assert.match(await p.textContent('#clock'),/^0:01:/,'timer survives reload');
    await p.clock.runFor(60*60e3);
    await p.click('button:has-text("Finish")');await p.waitForSelector('.toast');assert.match(await p.textContent('.toast'),/Saved 1h/);assert.match(await txt(p),/Day kept/);
    await p.click('.toast button');assert.match(await txt(p),/to keep the day/,'undo removes the saved time');
    // quick add
    await p.fill('input[aria-label="Quick add"]','dev 2h');await p.press('input[aria-label="Quick add"]','Enter');
    assert.match(await txt(p),/Day kept/);assert.match(await p.textContent('.toast'),/Added 2h/);
    await p.fill('input[aria-label="Quick add"]','blah 2h');await p.press('input[aria-label="Quick add"]','Enter');assert.match(await p.textContent('.err'),/know/);
    await p.fill('input[aria-label="Quick add"]','study 1h yesterday');await p.press('input[aria-label="Quick add"]','Enter');assert.match(await p.textContent('.toast'),/guessed/);
    // gym visit toggle
    await p.click('button:has-text("I went today")');assert.match(await txt(p),/Done today/);
    // mode
    await p.selectOption('select[aria-label="Kind of day"]','rest');assert.match(await txt(p),/Rest|Day kept/);
    // log tab and delete
    await p.click('nav >> text=Log');assert.match(await txt(p),/Development/);await p.click('summary:has-text("Edit blocks")');
    await p.click('button.logrow.tap >> nth=0');await p.click('.logrow.edit >> button:has-text("Delete")');await p.waitForSelector('.toast');
    await p.click('nav >> text=Week');assert.match(await txt(p),/Kinds of day/);
    await p.click('nav >> text=Today');
    // persisted
    const n=await p.evaluate(()=>{window.__dt.flush();return JSON.parse(localStorage.getItem('dt1-events')).length});assert.ok(n>3);
    assert.deepEqual(errs,[]);assert.ok(reqs.every(u=>u.startsWith(srv.url)),'no outside requests');
    const keys=await p.evaluate(()=>Object.keys(localStorage));assert.ok(keys.every(k=>k.startsWith('dt1-')),keys.join());
    await ctx.close();
  }finally{await b.close();await srv.close()}
});
test('hostile category names are shown as plain text, never run',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const evil='<img src=x onerror="window.__pwn=1">';
    const init=`if(!localStorage.getItem('dt1-events'))localStorage.setItem('dt1-events',JSON.stringify([{id:'evil',kind:'config',ts:1,rev:1,cats:[{id:'x',n:${JSON.stringify(evil)},area:'dev'}]}]))`;
    const {ctx,p,errs}=await open(b,srv,{init});
    assert.match(await txt(p),/<img src=x/);assert.equal(await p.evaluate(()=>window.__pwn),undefined);assert.equal(await p.locator('#app img').count(),0);
    await p.fill('input[aria-label="Quick add"]','<script>alert(1)</script> 2h');await p.press('input[aria-label="Quick add"]','Enter');
    assert.deepEqual(errs,[]);await ctx.close();
  }finally{await b.close();await srv.close()}
});
test('two tabs add different things: both survive (merge, not overwrite)',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const a=await open(b,srv),c=await open(b,srv,{ctx0:a.ctx});
    await a.p.fill('input[aria-label="Quick add"]','dev 1h');await a.p.press('input[aria-label="Quick add"]','Enter');
    await c.p.fill('input[aria-label="Quick add"]','study 30m');await c.p.press('input[aria-label="Quick add"]','Enter');
    await a.p.evaluate(()=>window.__dt.flush());await c.p.evaluate(()=>window.__dt.flush());
    await a.p.waitForTimeout(200);
    for(const p of [a.p,c.p]){const spans=await p.evaluate(()=>{window.dispatchEvent(new Event('storage'));return window.__dt.log.live('span').map(s=>s.src)});}
    const stored=await a.p.evaluate(()=>JSON.parse(localStorage.getItem('dt1-events')).filter(e=>e.kind==='span'&&!e.del).length);
    assert.equal(stored,2,'both additions are in storage');
    await a.ctx.close();
  }finally{await b.close();await srv.close()}
});
test('layouts 320 to 1100: no sideways scrolling, nothing overlapping the tab bar',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    for(const w of [320,360,390,768,1100]){
      const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:w,height:700}});
      const {p}=await open(b,srv,{ctx0:ctx});
      await p.fill('input[aria-label="Quick add"]','dev 2h');await p.press('input[aria-label="Quick add"]','Enter');
      for(const t of ['Today','Week','Log','Settings']){await p.click('nav >> text='+t);
        const r=await p.evaluate(()=>({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth}));assert.ok(r.sw<=r.cw,w+' '+t+' scrolls sideways '+JSON.stringify(r));}
      await p.click('nav >> text=Today');
      if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/today-'+w+'.png',fullPage:true});
      await ctx.close();
    }
  }finally{await b.close();await srv.close()}
});
test('week tab shows Noticed and Last week from real history, without errors',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const init=`if(!localStorage.getItem('dt1-events')){const ev=[{id:'c',kind:'config',ts:1,rev:1,cats:[{id:'a:dev',n:'Development',area:'dev'},{id:'a:gym',n:'Gym',area:'gym'}]}];
      const base=Date.parse('2026-12-16T00:00:00Z');for(let i=1;i<=30;i++){const s=base-i*864e5+9*3600e3;ev.push({id:'d'+i,kind:'span',ts:1,rev:1,cat:'a:dev',start:s,end:s+5400e3});if(i>8&&i%2)ev.push({id:'g'+i,kind:'span',ts:1,rev:1,cat:'a:gym',start:s+7200e3,end:s+10800e3})}
      localStorage.setItem('dt1-events',JSON.stringify(ev));localStorage.setItem('dt1-meta','{"version":1,"imported":0,"source":"empty","summary":null}')}`;
    const {ctx,p,errs}=await open(b,srv,{init});await p.click('nav >> text=Week');
    const t=await txt(p);assert.match(t,/Noticed/);assert.match(t,/No Gym for/);assert.match(t,/Last week/);assert.match(t,/Goals met/);assert.deepEqual(errs,[]);await ctx.close();
  }finally{await b.close();await srv.close()}
});
test('found-for-you: phone link + calendar file become suggestions you accept, change or dismiss',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:390,height:844}});const p=await ctx.newPage();const errs=[],reqs=[];
    p.on('pageerror',e=>errs.push(e.message));p.on('request',r=>reqs.push(r.url()));
    await p.clock.install({time:new Date('2026-12-16T09:00:00Z')});
    await p.goto(srv.url+'daily/index.html?s=arrive.gym');await p.waitForSelector('.status');
    assert.equal(new URL(p.url()).search,'','the link is cleaned from the address bar');
    await p.clock.runFor(70*60e3);await p.goto(srv.url+'daily/index.html?s=leave.gym');await p.waitForSelector('.status');
    assert.match(await txt(p),/Found for you/);assert.match(await txt(p),/From your phone/);
    const ics='BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:1\nDTSTART:20261216T050000Z\nDTEND:20261216T063000Z\nSUMMARY:Study lecture\nEND:VEVENT\nEND:VCALENDAR\n';
    await p.click('nav >> text=Log');await p.setInputFiles('input[type=file]',{name:'c.ics',mimeType:'text/calendar',buffer:Buffer.from(ics)});
    await p.waitForSelector('.toast');await p.click('nav >> text=Today');assert.match(await txt(p),/From your calendar/);
    const before=await p.evaluate(()=>window.__dt.log.live('span').length);
    await p.locator('.goal:has-text("From your phone") >> button:has-text("Change")').click();
    assert.equal(await p.inputValue('.logrow.edit input[aria-label="Start time"]'),'09:00');
    await p.fill('.logrow.edit input[aria-label="End time"]','09:30');await p.click('.logrow.edit >> button:has-text("Add")');
    const spans=await p.evaluate(()=>window.__dt.log.live('span').filter(s=>s.src==='suggested').map(s=>(s.end-s.start)/60000));assert.deepEqual(spans,[30]);
    await p.locator('.goal:has-text("From your calendar") >> button:has-text("Dismiss")').click();
    assert.doesNotMatch(await txt(p),/Found for you/);
    assert.deepEqual(errs,[]);assert.ok(reqs.every(u=>u.startsWith(srv.url)));await ctx.close();
  }finally{await b.close();await srv.close()}
});
test('a timer running over 2 hours shows the long-run hint and no stray text',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const {ctx,p,errs}=await open(b,srv);await p.click('button:has-text("Start")');await p.waitForSelector('#clock');
    assert.doesNotMatch(await txt(p),/null|undefined/);
    await p.clock.fastForward(3*3600e3);await p.evaluate(()=>window.__dt.draw());
    assert.match(await txt(p),/Running a long time/);assert.doesNotMatch(await txt(p),/null|undefined/);assert.deepEqual(errs,[]);await ctx.close();
  }finally{await b.close();await srv.close()}
});
