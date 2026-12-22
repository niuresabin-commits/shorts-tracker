/* Research apps (Chrome, ChatGPT): they join a coding session when next to one, otherwise the tracker ASKS what it was. */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {execFileSync} from 'node:child_process';
import {pw,REPO,serve} from './helpers.mjs';
import {Log,ev} from '../core/events.js';import {ensureCats} from '../core/cats.js';import {parseICS,importICS,pending,accept,uncovered,askParts} from '../core/ingest.js';
const H=path.join(REPO,'daily','helper'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'dtr-'));
const CONF=path.join(tmp,'apps.conf');fs.writeFileSync(CONF,'Terminal=dev\nGoogle Chrome=support\nChatGPT=support\n');
const T0=Date.UTC(2026,11,16,9,0,0)/1000,LATER=T0+12*3600;
const mins=(app,from,n,idle=5)=>Array.from({length:n},(_,i)=>[T0+(from+i)*60,app,idle]);
const run=(samples,now=LATER)=>{const f=path.join(tmp,'s'+Math.random()+'.log');fs.writeFileSync(f,samples.map(s=>s.join('|')).join('\n')+'\n');return execFileSync('sh',[path.join(H,'dt-export.sh'),f,CONF,String(now)],{encoding:'utf8'})};
const ev2=t=>parseICS(t).events.map(e=>({m:(e.start/1000-T0)/60,len:(e.end-e.start)/60000,t:e.title,d:e.desc}));
test('research next to coding joins the session: one Coding block, nothing to ask',()=>{
  const r=ev2(run([...mins('Terminal',0,30),...mins('Google Chrome',30,8),...mins('ChatGPT',38,7),...mins('Terminal',45,15)]));
  assert.deepEqual(r,[{m:0,len:60,t:'Coding',d:''}]);
});
test('research with no coding near it becomes one "Unsorted" block that names the apps',()=>{
  const r=ev2(run([...mins('Google Chrome',120,20),...mins('ChatGPT',140,25)]));
  assert.equal(r.length,1);assert.equal(r[0].t,'Unsorted');assert.equal(r[0].len,45);assert.match(r[0].d,/Google Chrome/);assert.match(r[0].d,/ChatGPT/);
});
test('only the 10 minutes next to coding join it; the rest is asked about',()=>{
  const r=ev2(run([...mins('Terminal',0,15),...mins('Google Chrome',15,30)]));
  assert.deepEqual(r.map(x=>[x.m,x.len,x.t]),[[0,25,'Coding'],[25,20,'Unsorted']]);
});
test('research just BEFORE coding joins it too; far before does not; idle and tiny stretches are ignored',()=>{
  const r=ev2(run([...mins('Google Chrome',0,8),...mins('Terminal',8,20),...mins('Google Chrome',100,30),...mins('Terminal',140,20),...mins('Google Chrome',200,60,600),...mins('Google Chrome',300,5)]));
  assert.deepEqual(r.map(x=>[x.m,x.len,x.t]),[[0,28,'Coding'],[100,30,'Unsorted'],[140,20,'Coding']]);   /* Chrome ends 11 minutes before the next coding: too far to join */
});
test('games between coding are not counted and split the session',()=>{
  const r=ev2(run([...mins('Terminal',0,15),...mins('Steam',15,40),...mins('Terminal',55,15)]));assert.deepEqual(r.map(x=>x.t),['Coding','Coding']);
});
/* ---- in the app ---- */
const NOW=Date.parse('2026-12-16T18:00:00Z');
const ics=(blocks)=>'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//daily-tracker-helper//EN\r\n'+blocks.map(([s,e,t,d])=>`BEGIN:VEVENT\r\nUID:x${s}\r\nDTSTART:${new Date(s).toISOString().replace(/[-:]|\.\d+/g,'')}\r\nDTEND:${new Date(e).toISOString().replace(/[-:]|\.\d+/g,'')}\r\nSUMMARY:${t}\r\n${d?'DESCRIPTION:'+d+'\r\n':''}END:VEVENT\r\n`).join('')+'END:VCALENDAR\r\n';
const H1=3600e3;
test('an Unsorted block becomes a question, never time; auto-add leaves it alone; only the uncovered part is asked about',()=>{
  const log=new Log();ensureCats(log,NOW);
  log.add(ev('span',{cat:'a:study',start:NOW-5*H1,end:NOW-4*H1,src:'timer'},NOW));                       /* 13:00-14:00 already logged */
  const r=importICS(log,ics([[NOW-6*H1,NOW-3*H1,'Unsorted','ChatGPT + Google Chrome']]),NOW,{auto:true});
  assert.equal(r.added.length,0);const p=pending(log,NOW);assert.equal(p.length,1,'one question');assert.ok(p.every(x=>x.ask&&x.cat===''));
  assert.deepEqual(askParts(log,p[0],NOW).sort(),[[NOW-6*H1,NOW-5*H1],[NOW-4*H1,NOW-3*H1]].sort());
  assert.equal(log.live('span').length,1,'nothing was added by itself');
  assert.equal(accept(log,p[0].id).ok,false,'needs an answer');
  const ok=accept(log,p[0].id,{cat:'a:study'},NOW);assert.equal(ok.ok,true);assert.equal(ok.span.cat,'a:study');assert.equal(ok.spans.length,2,'both free hours, not the logged one between them');
  assert.equal(importICS(log,ics([[NOW-6*H1,NOW-3*H1,'Unsorted','x']]),NOW,{auto:true}).made,0,'asking twice never repeats');
});
test('old unsorted time (over 3 days) and tiny gaps are not asked about; uncovered() splits around logged time',()=>{
  const log=new Log();ensureCats(log,NOW);
  assert.equal(importICS(log,ics([[NOW-5*864e5,NOW-5*864e5+H1,'Unsorted','Google Chrome']]),NOW).made,0);
  log.add(ev('span',{cat:'a:dev',start:NOW-3*H1,end:NOW-2*H1-300e3,src:'timer'},NOW));
  assert.deepEqual(uncovered(log,NOW-3*H1,NOW-2*H1,NOW),[]);
});
test('Today shows the question with category buttons; one tap adds the time',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:390,height:844}});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.clock.install({time:new Date(NOW)});await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    await p.evaluate(n=>{window.__dt.log.add({id:'S:ask:t',kind:'suggestion',ts:n,rev:1,src:'helper',ask:true,cat:'',start:n-3*36e5,end:n-2*36e5,note:'ChatGPT + Google Chrome'});window.__dt.draw()},NOW);
    const t=await p.textContent('#app');assert.match(t,/What was this\?/);assert.match(t,/1h in ChatGPT and Chrome/);
    await p.click('[aria-label="What it was"] >> text=Study');
    const sp=await p.evaluate(()=>window.__dt.log.live('span').map(s=>({cat:s.cat,len:(s.end-s.start)/6e4,src:s.src})));
    assert.deepEqual(sp,[{cat:'a:study',len:60,src:'helper'}]);assert.doesNotMatch(await p.textContent('#app'),/What was this\?/);assert.deepEqual(errs,[]);
  }finally{await b.close();await srv.close()}
});
import {recordSignal,pairSignals} from '../core/ingest.js';
test('phone: arrive + leave at the gym is added by itself (with Undo), only when auto is on; old visits wait',()=>{
  const mk=()=>{const l=new Log();ensureCats(l,NOW);recordSignal(l,{type:'arrive',place:'gym'},NOW-4*H1);recordSignal(l,{type:'leave',place:'gym'},NOW-3*H1);return l};
  const a=mk(),got=[];assert.equal(pairSignals(a,NOW,{auto:true,added:got}),1);assert.equal(got.length,1);assert.equal(got[0].src,'phone');assert.equal(a.live('span').length,1);assert.equal(pending(a,NOW).length,0);
  const b=mk();pairSignals(b,NOW);assert.equal(b.live('span').length,0);assert.equal(pending(b,NOW).length,1,'auto off: still a suggestion');
  const old=new Log();ensureCats(old,NOW);recordSignal(old,{type:'arrive',place:'gym'},NOW-3*864e5);recordSignal(old,{type:'leave',place:'gym'},NOW-3*864e5+H1);
  pairSignals(old,NOW,{auto:true});assert.equal(old.live('span').length,0,'a visit from 3 days ago is not added silently');
  const again=[];pairSignals(a,NOW,{auto:true,added:again});assert.equal(again.length,0,'never twice');
});
