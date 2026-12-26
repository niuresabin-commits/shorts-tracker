/* A forgotten timer or a wrong entry is easy to cancel, fix or remove. */
import test from 'node:test';import assert from 'node:assert/strict';import {pw,REPO,serve} from './helpers.mjs';
import {Log,ev} from '../core/events.js';import {ensureCats} from '../core/cats.js';import {importICS} from '../core/ingest.js';
test('removing a forgotten timer lets the real Mac time under it come back',()=>{
  const at=(h,m=0)=>Date.UTC(2026,11,26,h,m),z=t=>new Date(t).toISOString().replace(/[-:]|\.\d+/g,''),now=at(16),l=new Log();ensureCats(l,1);
  const text='BEGIN:VCALENDAR\r\nPRODID:-//daily-tracker-helper//EN\r\n'+[[9,0,10,30],[11,0,12,0]].map(([a,b,c,d])=>`BEGIN:VEVENT\r\nUID:${a}\r\nDTSTART:${z(at(a,b))}\r\nDTEND:${z(at(c,d))}\r\nSUMMARY:Coding\r\nEND:VEVENT\r\n`).join('')+'END:VCALENDAR\r\n';
  l.add(ev('span',{id:'oops',cat:'a:study',start:at(10),end:at(14),src:'timer'},1));const mins=()=>l.live('span').filter(s=>s.src==='helper').reduce((a,s)=>a+(s.end-s.start)/6e4,0);
  importICS(l,text,now,{auto:true});assert.equal(mins(),60);importICS(l,text,now,{auto:true});assert.equal(mins(),60);
  l.remove('oops');importICS(l,text,now,{auto:true});assert.equal(mins(),150);importICS(l,text,now,{auto:true});assert.equal(mins(),150);
});
test('in the browser: long timer asks, cancel, stopped earlier, remove and change the last one, undo',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();try{
    const ctx=await b.newContext({timezoneId:'Europe/London',serviceWorkers:'block',viewport:{width:320,height:800}}),p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.clock.install({time:new Date('2026-12-26T14:00:00Z')});await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    const n=()=>p.evaluate(()=>window.__dt.log.live('span').length),go=m=>p.evaluate(m=>window.__dt.startTimer(m),m),btn=x=>p.click('button:text-is("'+x+'")');
    await go(20);await btn('Finish');assert.equal(await n(),1,'a normal timer saves at once');
    await go(240);await btn('Finish');assert.equal(await n(),1,'not saved yet');assert.match(await p.textContent('.timer'),/4h of .*Is that right\?/);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await btn('Keep running');assert.ok(await p.isVisible('#clock'));await btn('Finish');await p.locator('.timer button:text-is("Cancel timer")').click();assert.equal(await n(),1);assert.match(await p.textContent('.toast'),/Nothing was saved/);
    await p.click('.toast button');assert.ok(await p.isVisible('#clock'),'undo brings the timer back');
    await btn('Finish');await btn('I stopped earlier');await p.click('.ago >> button:text-is("2h")');assert.equal(await n(),2);
    await go(240);await btn('Finish');await btn('Yes, save it');assert.equal(await n(),3);assert.match(await p.textContent('.last'),/4h.*This morning, 10 am – 2 pm/);
    await p.click('.last >> text=Remove');assert.equal(await n(),2);await p.click('.toast button');assert.equal(await n(),3);
    await p.click('.last >> text=Change');await p.fill('.last input[aria-label="End time"]','11:00');await btn('Save');assert.ok(await p.evaluate(()=>window.__dt.log.live('span').some(s=>s.end-s.start===36e5&&s.rev>1)));
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errs,[]);
  }finally{await b.close();await srv.close()}
});
