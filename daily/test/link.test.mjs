/* The remembered Mac-helper file: connect once, then coding time arrives by itself (undoable); wrong files refused; time under a timer is never counted twice.
   The browser's file picker cannot be driven here, so a file in the browser's own private storage stands in for the chosen file (same handle type). */
import test from 'node:test';import assert from 'node:assert/strict';
import {pw,REPO,serve} from './helpers.mjs';
const NOW=Date.parse('2026-12-16T15:30:00Z');
const ev=(i,a,b)=>`BEGIN:VEVENT\r\nUID:dt-${i}-dev\r\nDTSTART:2026121${a}Z\r\nDTEND:2026121${b}Z\r\nSUMMARY:Coding\r\nEND:VEVENT\r\n`;
const ics=(...e)=>`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//daily-tracker-helper//EN\r\n${e.join('')}END:VCALENDAR\r\n`;
const B1=ev(1,'6T120000','6T123000'),B2=ev(2,'6T130000','6T132000'),B3=ev(3,'6T140000','6T141500');
const txt=p=>p.textContent('#app');
async function put(p,name,text){await p.evaluate(async([n,t])=>{const r=await navigator.storage.getDirectory(),f=await r.getFileHandle(n,{create:true}),w=await f.createWritable();await w.write(t);await w.close();window.__fh=f;window.showOpenFilePicker=async()=>[f]},[name,text]);await new Promise(r=>setTimeout(r,30))}
test('connect once, automatic adds, undo, timer guard, toggle, disconnect',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:390,height:844}});const p=await ctx.newPage();
    const errs=[],reqs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});p.on('request',r=>reqs.push(r.url()));
    await p.clock.install({time:new Date(NOW)});await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    await p.click('nav >> text=Settings');assert.match(await txt(p),/Connect helper file/);
    /* a wrong file is refused and remembers nothing */
    await put(p,'other.ics','BEGIN:VCALENDAR\r\nPRODID:-//someone else//EN\r\nEND:VCALENDAR\r\n');
    await p.click('button:has-text("Connect helper file")');await p.waitForSelector('.toast');assert.match(await p.textContent('.toast'),/not the Mac helper file/);
    assert.equal(await p.evaluate(()=>localStorage.getItem('dt1-ui-link')),null);
    /* the right file: 2 blocks added by themselves */
    await put(p,'coding.ics',ics(B1,B2));
    await p.click('button:has-text("Connect helper file")');await p.waitForFunction(()=>/Added 2 blocks/.test(document.querySelector('.toast')?.textContent||''));
    assert.match(await txt(p),/Connected to one file/);
    let spans=await p.evaluate(()=>window.__dt.log.live('span').filter(s=>s.src==='helper').map(s=>(s.end-s.start)/60000).sort((a,b)=>a-b));assert.deepEqual(spans,[20,30]);
    assert.equal(await p.evaluate(()=>window.__dt.log.live('suggestion').length),0);
    await p.click('nav >> text=Log');assert.match(await txt(p),/from your Mac/);
    /* undo removes both and they do not come back */
    await p.click('.toast button');assert.equal(await p.evaluate(()=>window.__dt.log.live('span').filter(s=>s.src==='helper').length),0);
    await p.evaluate(()=>window.__dt.checkLink({force:true}));await p.waitForTimeout(100);
    assert.equal(await p.evaluate(()=>window.__dt.log.live('span').filter(s=>s.src==='helper').length),0,'undone time stays undone');
    /* a new block arrives later */
    await put(p,'coding.ics',ics(B1,B2,B3));await p.evaluate(()=>window.__dt.checkLink());await p.waitForTimeout(150);
    assert.deepEqual(await p.evaluate(()=>window.__dt.log.live('span').filter(s=>s.src==='helper').map(s=>(s.end-s.start)/60000)),[15]);
    /* a running timer no longer stops automatic adding: time before the timer is added, time under it never is */
    await p.click('nav >> text=Today');await p.click('button:has-text("Start")');await p.waitForSelector('#clock');
    await put(p,'coding.ics',ics(B1,B2,B3,ev(4,'6T143000','6T145000')));await p.evaluate(()=>window.__dt.checkLink());await p.waitForTimeout(150);
    assert.equal(await p.evaluate(()=>window.__dt.log.live('span').filter(s=>s.src==='helper').length),2);
    await p.click('button:has-text("Cancel timer")');await p.evaluate(()=>window.__dt.checkLink());await p.waitForTimeout(150);
    assert.equal(await p.evaluate(()=>window.__dt.log.live('span').filter(s=>s.src==='helper').length),2);
    /* survives a reload, nothing doubles */
    await p.reload();await p.waitForSelector('.status');await p.waitForTimeout(300);
    assert.equal(await p.evaluate(()=>window.__dt.log.live('span').filter(s=>s.src==='helper').length),2);
    /* off: new blocks wait on Today as suggestions */
    await p.click('nav >> text=Settings');await p.click('button[aria-pressed]');assert.equal(await p.getAttribute('button[aria-pressed]','aria-pressed'),'false');
    await put(p,'coding.ics',ics(B1,B2,B3,ev(4,'6T143000','6T145000'),ev(5,'6T150000','6T151500')));
    await p.click('button:has-text("Check now")');await p.waitForTimeout(150);
    assert.equal(await p.evaluate(()=>window.__dt.log.live('span').filter(s=>s.src==='helper').length),2);
    await p.click('nav >> text=Today');assert.match(await txt(p),/from your Mac/);
    /* disconnect forgets the file, keeps the time */
    await p.click('nav >> text=Settings');await p.click('button:has-text("Disconnect")');await p.waitForFunction(()=>/Connect helper file/.test(document.getElementById('app').textContent));
    assert.equal(await p.evaluate(()=>window.__dt.log.live('span').filter(s=>s.src==='helper').length),2);
    await p.evaluate(()=>window.__dt.checkLink());assert.equal(await p.evaluate(()=>window.__dt.log.live('span').filter(s=>s.src==='helper').length),2);
    assert.deepEqual(errs,[]);assert.ok(reqs.every(u=>u.startsWith(srv.url)),'no outside requests');
    await ctx.close();
  }finally{await b.close();srv.close&&srv.close()}
});
