/* "What was this?": which day and time in words, which websites, learning, a mix, and keeping website names private. */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {execFileSync} from 'node:child_process';
import {pw,REPO,serve} from './helpers.mjs';import {Log,ev} from '../core/events.js';import {ensureCats} from '../core/cats.js';import {makeBackup} from '../core/backup.js';
import {importICS,pending,askSites,askParts,accept,acceptSplit,learn,usual,guess,mainSites} from '../core/ingest.js';import {say,dayWords} from '../core/format.js';
const H=path.join(REPO,'daily','helper'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'dts-')),CONF=path.join(tmp,'apps.conf'),M=60e3,MIN=60;fs.writeFileSync(CONF,'Claude=dev\nGoogle Chrome=support\nChatGPT=support\n');
const T0=new Date(2026,11,22,0,9).getTime()/1000;
/* segs: [app, minutes, website] */
function exp(segs,after=40){const s=[],w=[];let m=0;segs.forEach(([a,n,site])=>{for(let i=0;i<n;i++){s.push([T0+(m+i)*MIN,a,5].join('|'));if(site)w.push(T0+(m+i)*MIN+'|'+site)}m+=n});
  const f=path.join(tmp,'s.log'),g=path.join(tmp,'w.log');fs.writeFileSync(f,s.join('\n')+'\n');fs.writeFileSync(g,w.join('\n')+'\n');const now=T0+(m+after)*MIN;return{now:now*1e3,text:execFileSync('sh',[path.join(H,'dt-export.sh'),f,CONF,String(now),g],{encoding:'utf8'})}}
const ask=segs=>{const {text,now}=exp(segs),log=new Log();ensureCats(log,1);importICS(log,text,now,{auto:true});return{log,now,text,q:pending(log,now)[0]}};
test('times and days in words',()=>{
  assert.deepEqual([9,98,0,720,1080,1439,1500].map(say),['12:09 am','1:38 am','midnight','noon','6 pm','11:59 pm','1 am']);
  const D=(d,h,n,nh)=>dayWords(new Date(2026,11,d,h,9).getTime(),new Date(2026,11,n,nh).getTime());
  assert.equal(D(22,0,22,14),'Last night');assert.equal(D(21,23,22,14),'Last night');assert.equal(D(22,1,22,2),'Tonight');assert.equal(D(22,9,22,14),'This morning');assert.equal(D(21,15,22,14),'Yesterday afternoon');assert.equal(D(21,1,22,14),'Sunday night');assert.equal(D(21,18,22,1),'This evening');assert.equal(D(20,10,22,14),'Sunday morning');
});
test('websites travel with the question, minutes add up, breaks stay out',()=>{
  const {log,now,q}=ask([['Google Chrome',12,'youtube.com'],['X',5],['Google Chrome',10,'docs.google.com'],['ChatGPT',4]]);
  assert.deepEqual(askSites(log,q,now).map(x=>[x.l,x.ms/M]),[['youtube.com',12],['docs.google.com',10],['ChatGPT',4]]);
  const r=acceptSplit(log,q.id,{'youtube.com':'none','docs.google.com':'a:study','ChatGPT':'a:study'},now);assert.equal(r.ok,true);
  assert.deepEqual(r.spans.map(s=>[s.cat,(s.end-s.start)/M]),[['a:study',14]]);assert.equal(pending(log,now).length,0);
});
test('a few minutes scattered over a long stretch (like 14 min between 12:09 and 1:38) are not asked about; a day later nothing is',()=>{
  assert.equal(ask([['Google Chrome',4],['X',9],['Google Chrome',4],['X',9],['Google Chrome',4],['X',9],['Google Chrome',2]]).q,undefined);
  const {log,now}=ask([['Google Chrome',30]]);assert.equal(pending(log,now).length,1);assert.equal(pending(log,now+864e5).length,0);
});
test('learning: two same answers make a guess, a mixed site never does, undo forgets; no website name is stored',()=>{
  const {log,now,q}=ask([['Google Chrome',20,'docs.google.com'],['Google Chrome',3,'mail.google.com']]);assert.deepEqual(mainSites(log,q,now),['docs.google.com']);
  assert.equal(guess(log,q,now),null);learn(log,['docs.google.com'],'a:study');assert.equal(guess(log,q,now),null);const undo=learn(log,['docs.google.com'],'a:study');assert.equal(guess(log,q,now),'a:study');
  undo();assert.equal(usual(log,'docs.google.com'),null);learn(log,['docs.google.com'],'a:study');learn(log,['docs.google.com'],'none');learn(log,['docs.google.com'],'none');assert.equal(usual(log,'docs.google.com'),null);
  assert.doesNotMatch(makeBackup(log),/google\.com/,'not in the backup file');accept(log,q.id,{cat:'a:study'},now);assert.doesNotMatch(JSON.stringify(log.toJSON()),/google\.com/,'gone once answered');
});
test('coding blocks never carry website names; odd names cannot break the file',()=>{
  const a=exp([['Claude',30],['Google Chrome',5,'youtube.com']]);assert.doesNotMatch(a.text,/youtube|X-DT-SITES/);
  const {log,now,q}=ask([['Google Chrome',20,'a;b@c+d']]);assert.equal(askSites(log,q,now)[0].l,'a b c d');
});
test('only the website name leaves the address',()=>{
  const sh=fs.readFileSync(path.join(H,'dt-site.sh'),'utf8').split('\n').find(l=>l.includes('osascript')&&l.includes('sed')).replace(/^.*?2>\/dev\/null \| /,'').replace(/\/usr\/bin\/(sed|tr|cut)/g,'$1');
  const f=u=>execFileSync('sh',['-c',sh],{input:u+'\n',encoding:'utf8'}).trim();
  assert.equal(f('https://www.YouTube.com/watch?v=secret#x'),'youtube.com');assert.equal(f('https://me:pass@bank.co.uk:8443/a@b'),'bank.co.uk');assert.equal(f('http://localhost:3000/x'),'localhost');for(const u of ['chrome://settings','file:///Users/me/a.html','','data:text/html,hi'])assert.equal(f(u),'');
});
test('in the browser: the card says when, what and around what; mix; learned answer first; Not sure',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();try{
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:320,height:800}}),p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));await p.clock.install({time:new Date(2026,11,22,14)});
    await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    const add=n=>p.evaluate(([t,n])=>{const l=window.__dt.log,M=6e4,s=t*1e3+n*36e5;if(!n)l.add({id:'sp',kind:'span',ts:1,rev:1,cat:'a:dev',start:s-120*M,end:s});l.add({id:'S:q:'+n,kind:'suggestion',src:'helper',ask:true,cat:'',ts:1,rev:1,start:s,end:s+40*M,parts:[[s,s+15*M],[s+25*M,s+40*M]],note:'Google Chrome',sites:[[s,s+15*M,'youtube.com'],[s+25*M,s+40*M,'docs.google.com']]});window.__dt.draw()},[T0,n]);
    await add(0);const t=()=>p.textContent('#app');assert.match(await t(),/Last night, 12:09 am – 12:49 am/);assert.match(await t(),/30m in Chrome, on and off\. Right after 2h of Development\./);assert.match(await t(),/YouTube 15 min/);
    await p.click('button:text-is("It was a mix")');await p.selectOption('select[aria-label="What Google Docs was"]','a:study');assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.click('button:text-is("Save")');
    assert.match(await p.textContent('.toast'),/Added 15m/);await p.click('.toast button');assert.match(await t(),/What was this/);
    await p.click('button:text-is("It was a mix")');await p.selectOption('select[aria-label="What Google Docs was"]','a:study');await p.click('button:text-is("Save")');
    await add(2);await p.click('button:text-is("It was a mix")');await p.selectOption('select[aria-label="What Google Docs was"]','a:study');await p.click('button:text-is("Save")');
    await add(4);await p.click('button:text-is("It was a mix")');assert.equal(await p.inputValue('select[aria-label="What Google Docs was"]'),'a:study','learned');await p.click('button:text-is("Cancel")');
    await p.click('button:text-is("Not sure")');assert.doesNotMatch(await t(),/What was this/);assert.deepEqual(errs,[]);
  }finally{await b.close();await srv.close()}
});
