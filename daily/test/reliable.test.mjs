/* Nothing gets lost, nothing is counted twice, and the app says so when something stops. */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {execFileSync} from 'node:child_process';
import {pw,REPO,serve,rng} from './helpers.mjs';
import {Log,ev} from '../core/events.js';import {ensureCats} from '../core/cats.js';import * as T from '../core/timer.js';
import {importICS,pending,accept,askParts,noteSkip,helperSeen,recordSignal,pairSignals} from '../core/ingest.js';
import {health} from '../core/health.js';import {bringBack} from '../core/snap.js';import {restTransport} from '../core/sync.js';
const H=path.join(REPO,'daily','helper'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-')),CONF=path.join(tmp,'apps.conf');
fs.writeFileSync(CONF,'Claude=dev\nGoogle Chrome=support\nChatGPT=support\n');
const T0=Date.UTC(2026,11,16,9)/1000,M=60e3;
const exp=(s,now)=>{const f=path.join(tmp,'s.log');fs.writeFileSync(f,s.map(x=>x.join('|')).join('\n')+'\n');return execFileSync('sh',[path.join(H,'dt-export.sh'),f,CONF,String(now)],{encoding:'utf8'})};
const day=segs=>{const s=[];let m=0;segs.forEach(([a,n])=>{for(let i=0;i<n;i++)s.push([T0+(m+i)*60,a,5]);m+=n});return s};
const rel=x=>[(x.start/1000-T0)/60,(x.end/1000-T0)/60];
/* live the day: the file is refreshed every 10 minutes and read each time, like on the real Mac */
function live(segs,{step=10}={}){const s=day(segs),log=new Log(),end=s.length+30;ensureCats(log,T0*1000);
  for(let t=5;t<=end;t+=step){const now=T0+t*60;importICS(log,exp(s.filter(x=>x[0]<=now),now),now*1000,{auto:true})}return{log,now:(T0+end*60)*1000,s}}
test('switching apps every few minutes: every working minute counts, breaks never do',()=>{
  const {log}=live(Array.from({length:18},(_,i)=>[['Claude','Google Chrome','X'][i%3],4]));
  const sp=log.live('span').map(rel);assert.equal(sp.reduce((a,[x,y])=>a+y-x,0),48);assert.equal(sp.length,6);
});
test('research in short bursts: one question for all of it, showing only the real minutes',()=>{
  const {log,now}=live(Array.from({length:12},(_,i)=>i%2?['X',5]:['Google Chrome',8]));
  const p=pending(log,now);assert.equal(p.length,1);assert.equal(askParts(log,p[0],now).reduce((a,[x,y])=>a+y-x,0),48*M);
  assert.equal(accept(log,p[0].id,{cat:'a:study'},now).spans.length,6);assert.equal(pending(log,now).length,0);
});
test('the same research is never asked about twice, and none is lost where coding starts',()=>{
  const {log,now}=live([['Google Chrome',30],['X',4],['Google Chrome',3],['Claude',30]]);
  const p=pending(log,now);assert.equal(p.length,1);
  const total=log.live('span').reduce((a,s)=>a+s.end-s.start,0)+askParts(log,p[0],now).reduce((a,[x,y])=>a+y-x,0);assert.equal(total,63*M);
});
test('random days: logged + asked never exceeds the real minutes, never overlaps, and misses almost nothing',()=>{
  for(let seed=1;seed<=25;seed++){const R=rng(seed),apps=['Claude','Google Chrome','ChatGPT','X','Roblox'];
    const segs=Array.from({length:14},()=>[apps[Math.floor(R()*5)],2+Math.floor(R()*22)]),{log,now,s}=live(segs,{step:7+seed%6});
    const real=s.filter(x=>['Claude','Google Chrome','ChatGPT'].includes(x[1])).length;
    const iv=[...log.live('span').map(x=>[x.start,x.end]),...pending(log,now).flatMap(q=>askParts(log,q,now))].sort((a,b)=>a[0]-b[0]);
    for(let i=1;i<iv.length;i++)assert.ok(iv[i][0]>=iv[i-1][1],'overlap, seed '+seed);
    const got=iv.reduce((a,[x,y])=>a+(y-x)/M,0),brk=segs.filter(x=>x[1]<=2).length*2;
    assert.ok(got<=real+brk,'too much, seed '+seed+': '+got+' of '+real);assert.ok(got>=real-24,'lost too much, seed '+seed+': '+got+' of '+real);}
});
test('your corrections win: time you deleted or edited never comes back, even when the block grew',()=>{
  const now=(T0+300*60)*1000,A=exp(day([['Claude',30]]),T0+40*60),B=exp(day([['Claude',30],['Google Chrome',8]]),T0+300*60);
  let l=new Log();ensureCats(l,1);let r=importICS(l,A,now,{auto:true});noteSkip(l,r.added[0]);l.remove(r.added[0].id);
  assert.deepEqual(importICS(l,B,now,{auto:true}).added.map(rel),[[30,38]],'only the new minutes');
  l=new Log();ensureCats(l,1);r=importICS(l,A,now,{auto:true});l.edit(r.added[0].id,{end:r.added[0].start+10*M});
  assert.equal(importICS(l,B,now,{auto:true}).added.length,0);
});
test('time under a running timer is not added twice',()=>{
  const now=(T0+60*60)*1000,l=new Log();ensureCats(l,1);T.start(l,'a:study',(T0+20*60)*1000);
  assert.deepEqual(importICS(l,exp(day([['Claude',40]]),T0+60*60),now,{auto:true}).added.map(rel),[[0,20]]);
});
test('helper says when it last recorded; a blank app name does not count as alive',()=>{
  assert.equal(helperSeen(exp([[T0,'Claude',1],[T0+60,'',1]],T0+600)),T0*1000);assert.equal(helperSeen('junk'),null);
});
test('health: quiet when fine or asleep, clear when the helper or sync really stopped',()=>{
  const now=1e12,m=60e3,h=60*m,w=o=>health({now,...o}).warn.map(x=>x.id);
  assert.deepEqual(w({mac:{seen:now-5*m,here:true,awake:5*h}}),[]);
  assert.deepEqual(w({mac:{seen:now-9*h,here:true,awake:3*m}}),[],'just woke up');
  assert.deepEqual(w({mac:{seen:now-2*h,here:true,awake:h}}),['mac']);
  assert.deepEqual(w({mac:{seen:now-20*h}}),[],'phone: the Mac may simply be off');assert.deepEqual(w({mac:{seen:now-100*h}}),['mac']);
  assert.deepEqual(w({sync:{on:true,last:now-h,err:'x'}}),[]);assert.deepEqual(w({sync:{on:true,last:now-8*h,err:'x'}}),['sync']);
  assert.deepEqual(w({online:false,sync:{on:true,last:now-8*h,err:'x'}}),[]);assert.deepEqual(w({sync:{on:true,last:now-m,err:'Signed out. Turn'}}),['sync']);
  assert.deepEqual(health({now}),{line:[],warn:[]});
});
test('bring back: only what is missing; edits and replacements stay',()=>{
  const l=new Log(),mk=(id,a,b)=>({...ev('span',{id,cat:'a:dev',start:a*M,end:b*M},1)});['a','b','c'].forEach((x,i)=>l.add(mk(x,i*100,i*100+50)));
  const copy=JSON.parse(JSON.stringify(l.toJSON()));l.remove('a');l.edit('b',{cat:'a:study'});l.remove('c');l.add(mk('z',200,250));
  assert.deepEqual(bringBack(l,copy).map(x=>x.id),['a']);assert.equal(l.get('b').cat,'a:study');assert.equal(bringBack(l,copy).length,0);
});
test('the same gym visit seen by two devices is one visit',()=>{
  const n=Date.now(),mk=()=>{const l=new Log();ensureCats(l,1);recordSignal(l,{type:'arrive',place:'gym'},n-90*M);recordSignal(l,{type:'leave',place:'gym'},n-20*M);pairSignals(l,n,{auto:true});return l};
  const a=mk(),b=mk();a.merge(b);assert.equal(a.live('span').length,1);
});
test('a server that never answers does not block sync for ever',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});const f=globalThis.fetch;
  globalThis.fetch=(u,o)=>new Promise((_,rej)=>o.signal.addEventListener('abort',()=>rej(new Error('abort'))));
  try{const p=restTransport({url:'http://x',apikey:'k',token:'t'}).heads();t.mock.timers.tick(20001);await assert.rejects(p,/did not answer/)}finally{globalThis.fetch=f}
});
test('in the browser: a daily copy is made, lost data comes back by itself, a deleted block can be brought back, warnings show',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'Europe/London',serviceWorkers:'block',viewport:{width:390,height:844}}),p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.clock.install({time:new Date('2026-12-16T15:00:00Z')});await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    const n=()=>p.evaluate(()=>window.__dt.log.live('span').length);
    await p.evaluate(async()=>{window.__dt.quickAdd('dev 2h');window.__dt.quickAdd('study 1h yesterday');await window.__dt.autoCopy();window.__dt.flush();window.__dt.draw()});assert.equal(await n(),2);
    assert.match(await p.textContent('.health'),/Backed up/);
    await p.evaluate(()=>{const l=window.__dt.log;l.remove(l.live('span')[0].id);window.__dt.flush()});
    await p.click('nav >> text=Settings');await p.click('summary:has-text("copy")');await p.click('button:has-text("Bring back")');await p.waitForSelector('.toast');assert.equal(await n(),2);
    /* storage wiped or damaged */
    await p.evaluate(()=>{window.__dt.flush=()=>{}});
    await p.addInitScript(()=>{if(!sessionStorage.getItem('w')){sessionStorage.setItem('w','1');localStorage.setItem('dt1-events','{broken')}});
    await p.reload();await p.waitForSelector('.toast');assert.match(await p.textContent('.toast'),/Restored it from the copy/);assert.equal(await n(),2);
    await p.evaluate(()=>{const l=window.__dt.log;l.put({id:'health:mac',kind:'metric',name:'seen',at:Date.now()-4*864e5,ts:Date.now(),rev:1});window.__dt.draw()});
    assert.match(await p.textContent('.warnbox'),/Nothing from your Mac for 4 days/);assert.deepEqual(errs,[]);
  }finally{await b.close();await srv.close()}
});
