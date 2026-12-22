/* Plans: one typed line -> the right day and time; free time; days off protect the streak. */
import test from 'node:test';import assert from 'node:assert/strict';import {pw,REPO,serve,rng} from './helpers.mjs';
import {Log,ev} from '../core/events.js';import {ensureCats} from '../core/cats.js';import {addk,key} from '../core/derive.js';import {setMode,getConfig,dayMode} from '../core/config.js';import {streak} from '../core/streak.js';import {planFor} from '../core/plan.js';
import {parsePlan,addPlan,upcoming,outlook,keepPast,clashes,piecesOn} from '../core/plans.js';import {makeBackup,restoreBackup} from '../core/backup.js';
const NOW=new Date(2026,11,22,14,0).getTime(),TODAY='2026-12-22';   /* a Tuesday */
const P=(t,now=NOW)=>{const r=parsePlan(t,now);if(!r.ok)return r.error;const p=r.plan,f=x=>x==null?'-':String(Math.floor(x/60)).padStart(2,'0')+':'+String(x%60).padStart(2,'0');return[p.n,p.day,p.to===p.day?'':p.to,f(p.from)+(p.from==null||p.open?'':'>'+f(p.till)),p.off?'off':''].join('|')};
test('what people type',()=>{
  for(const [t,w] of [
    ['party sat 8pm','Party|2026-12-26||20:00|'],['Party on Saturday at 8','Party|2026-12-26||20:00|'],['holiday 27 dec to 2 jan','Holiday|2026-12-27|2027-01-02|-|off'],
    ['exam 14 jan 10am-12','Exam|2027-01-14||10:00>12:00|'],['Exam 14 January 10am','Exam|2027-01-14||10:00|'],['going out tonight','Going out|2026-12-22||19:00|'],
    ['dinner with Sam tomorrow 7:30pm','Dinner with Sam|2026-12-23||19:30|'],['dentist 5/1 9:15','Dentist|2027-01-05||09:15|'],['football 2-4 fri','Football|2026-12-25||14:00>16:00|'],
    ['club fri 10pm-3am','Club|2026-12-25||22:00>27:00|'],['trip fri to sun','Trip|2026-12-25|2026-12-27|-|off'],['holiday 27-30 dec','Holiday|2026-12-27|2026-12-30|-|off'],
    ['holiday 28th dec for 5 days','Holiday|2026-12-28|2027-01-01|-|off'],['Party 3rd','Party|2027-01-03||-|'],['meeting next monday 9am','Meeting|2026-12-28||09:00|'],['meeting next friday 9am','Meeting|2027-01-01||09:00|'],
    ['lunch at 1','Lunch|2026-12-23||13:00|'],['call 5pm','Call|2026-12-22||17:00|'],['Formula 1 sun 2pm','Formula 1|2026-12-27||14:00|'],['cinema in 3 days 20:00','Cinema|2026-12-25||20:00|'],
    ['camping this weekend','Camping|2026-12-26|2026-12-27|-|'],['exam Jan 14 10am','Exam|2027-01-14||10:00|'],['shift sat 9 to 5','Shift|2026-12-26||09:00>17:00|'],['mum birthday 1 feb','Mum birthday|2027-02-01||-|'],
    ['gym tue 9am','Gym|2026-12-29||09:00|'],['walk tomorrow morning','Walk|2026-12-23||09:00>12:00|'],['party new year 31 dec 9pm to 2am','Party new year|2026-12-31||21:00>26:00|'],['study day 2027-01-10','Study day|2027-01-10||-|'],['work sat 07:00','Work|2026-12-26||07:00|']
  ])assert.equal(P(t),w,t);
});
test('unclear or impossible input explains itself and never throws',()=>{
  assert.match(P('party'),/When is it/);assert.match(P('sat 8pm'),/What is it/);assert.match(P('party 31 feb'),/does not exist/);assert.match(P('lunch today 9am'),/already over/);assert.match(P('x 2020-01-01'),/already over/);
  assert.match(P('exam sat 25:00'),/time/);assert.match(P(''),/Type/);assert.match(P('trip 1 feb to 1 jun'),/two months/);
  const R=rng(5),w=['party','sat','8pm','-','to','27','dec','jan','for','3','days','at','99','10:99','next','the','weekend','/','31','5/13','tonight','for 2h','😀',"'",'~'];
  for(let i=0;i<4000;i++){const t=Array.from({length:1+Math.floor(R()*7)},()=>w[Math.floor(R()*w.length)]).join(' '),r=parsePlan(t,NOW);if(r.ok){const p=r.plan;assert.ok(p.n&&p.day<=p.to&&p.to>=TODAY&&(p.from==null||p.till>p.from)&&/^\d{4}-\d\d-\d\d$/.test(p.day),t+JSON.stringify(p))}else assert.ok(r.error,t)}
});
const work=(l,back,h,len=2)=>{const d=new Date(2026,11,22-back,h);l.add(ev('span',{cat:'a:dev',start:d.getTime(),end:d.getTime()+len*36e5},1))};
const mk=()=>{const l=new Log();ensureCats(l,1);for(let i=1;i<=21;i++)work(l,i,17,3);return l};
const put=(l,t)=>addPlan(l,parsePlan(t,NOW).plan,NOW);
test('free time: usual work hours and plans are busy, the rest is free',()=>{
  const l=mk();put(l,'party sat 8pm-11pm');put(l,'brunch sat 10am-12');const o=outlook(l,TODAY,NOW);
  assert.equal(o.known,true);assert.equal(o.part,'Mornings');assert.deepEqual(o.days[0].free,[[14,17],[20,23]],'today only from now on');assert.deepEqual(o.days[1].free,[[8,17],[20,23]]);
  assert.deepEqual(o.days[4].free,[[8,10],[12,17]]);assert.equal(o.days[4].plan[21],60);
  assert.equal(outlook(new Log(),TODAY,NOW).known,false);
});
test('a night out runs into the next day; clashes are noticed',()=>{
  const l=mk(),p=put(l,'club fri 10pm-3am');assert.deepEqual(piecesOn(p,'2026-12-26'),[[0,180]]);assert.equal(outlook(l,TODAY,NOW).days[4].plan[2],60);
  assert.equal(clashes(l,parsePlan('dinner fri 11pm',NOW).plan).length,1);assert.equal(clashes(l,parsePlan('dinner fri 6pm-8pm',NOW).plan).length,0);
  assert.equal(upcoming(l,new Date(2026,11,26,2).getTime()).length,1);assert.equal(upcoming(l,new Date(2026,11,26,4).getTime()).length,0);
});
test('a holiday protects the streak by itself; your own choice for a day wins; other plans change nothing',()=>{
  const l=mk(),base=streak(l,'2026-12-21',NOW).current,later=new Date(2026,11,30,12).getTime(),h=put(l,'holiday today to 29 dec');put(l,'exam 30 dec 9am');
  assert.equal(streak(l,'2026-12-30',later).current,base);assert.equal(planFor(l,TODAY,NOW).floor.paused,true);assert.equal(dayMode(l,'2026-12-30',getConfig(l)).id,'normal');
  setMode(l,'2026-12-24','normal');assert.equal(dayMode(l,'2026-12-24',getConfig(l)).id,'normal');assert.equal(streak(l,'2026-12-30',later).current,0);l.remove('mode:2026-12-24');
  /* coming home early: the days already taken stay protected */
  keepPast(l,h,'2026-12-25');l.remove(h.id);assert.equal(streak(l,'2026-12-25',new Date(2026,11,25,12).getTime()).current,base);assert.equal(dayMode(l,'2026-12-26',getConfig(l)).id,'normal');
});
test('plans survive a backup and a merge',()=>{const l=mk();put(l,'party sat 8pm');const b=new Log();assert.equal(restoreBackup(b,makeBackup(l)).ok,true);assert.equal(upcoming(b,NOW).length,1)});
test('in the browser: add, Today line, change, day off, remove, undo; typing survives a redraw',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();try{
    const ctx=await b.newContext({timezoneId:'Europe/London',serviceWorkers:'block',viewport:{width:320,height:700}}),p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.clock.install({time:new Date('2026-12-22T14:00:00Z')});await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');await p.click('nav >> text=Plan');
    const box='input[aria-label="Add a plan"]';await p.fill(box,'party');await p.click('button:text-is("Add")');assert.match(await p.textContent('.err'),/When is it/);
    await p.fill(box,'party sat 8pm');await p.press(box,'Enter');await p.waitForSelector('.toast');assert.equal(await p.inputValue(box),'');assert.match(await p.textContent('#app'),/Sat 26 Dec · 20:00/);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.click('nav >> text=Today');assert.match(await p.textContent('.soon'),/Party · Sat 26 Dec · 20:00/);await p.click('.soon');
    await p.click('button[aria-label="Change Party"]');await p.fill('input[aria-label="Name"]','Big party');await p.focus('input[aria-label="Ends"]');await p.fill('input[aria-label="Ends"]','01:00');await p.evaluate(()=>window.__dt.draw());
    assert.equal(await p.inputValue('input[aria-label="Name"]'),'Big party');assert.equal(await p.inputValue('input[aria-label="Ends"]'),'01:00');assert.equal(await p.inputValue(box),'');
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.click('button:text-is("Save")');assert.match(await p.textContent('#app'),/Big party.*20:00–01:00/);
    await p.click('button[aria-label="Change Big party"]');await p.click('button:text-is("Remove")');assert.match(await p.textContent('#app'),/Nothing planned/);await p.click('.toast button');assert.match(await p.textContent('#app'),/Big party/);
    await p.fill(box,'holiday today to fri');await p.press(box,'Enter');await p.click('nav >> text=Today');assert.match(await p.textContent('.status'),/Rest day/);assert.deepEqual(errs,[]);
  }finally{await b.close();await srv.close()}
});
