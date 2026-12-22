/* The Mac helper's exporter, tested here with made-up samples (the sampler itself only runs on a Mac). */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {execFileSync} from 'node:child_process';
import {REPO} from './helpers.mjs';
import {Log} from '../core/events.js';import {ensureCats} from '../core/cats.js';import {parseICS,importICS,pending,noteSkip} from '../core/ingest.js';
const H=path.join(REPO,'daily','helper');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'dth-'));
const CONF=path.join(tmp,'apps.conf');fs.writeFileSync(CONF,'# c\r\nTerminal=dev\r\nVisual Studio Code = dev\r\nNotion=study\r\nGoogle Chrome=bogus\r\nweird=line=here\r\nGym App=gym\r\n');
const T0=Date.UTC(2026,11,16,9,0,0)/1000;
function run(samples,now){const f=path.join(tmp,'s'+Math.random()+'.log');fs.writeFileSync(f,samples.map(s=>s.join('|')).join('\n')+'\n');return execFileSync('sh',[path.join(H,'dt-export.sh'),f,CONF,String(now)],{encoding:'utf8'})}
const mins=(app,from,n,idle=5)=>Array.from({length:n},(_,i)=>[T0+(from+i)*60,app,idle]);
const LATER=T0+10*3600;
test('one continuous session becomes one block',()=>{
  const r=parseICS(run(mins('Terminal',0,30),LATER));assert.equal(r.events.length,1);
  assert.equal(r.events[0].start,T0*1000);assert.equal(r.events[0].end,(T0+30*60)*1000);assert.equal(r.events[0].title,'Coding');
});
test('short gaps are bridged, long gaps split, idle and unmapped apps are ignored, tiny blocks dropped',()=>{
  const s=[...mins('Terminal',0,10),...mins('Terminal',12,10),                     /* 2 min gap -> still one block */
           ...mins('Terminal',30,15),                                           /* 8 min gap -> new block */
           ...mins('Google Chrome',50,30),                                      /* not counted */
           ...mins('Terminal',90,20,500),                                       /* idle: not counted */
           ...mins('Notion',120,5)];                                            /* 5 min: too short */
  const r=parseICS(run(s,LATER));assert.equal(r.events.length,2);
  assert.equal(r.events[0].end-r.events[0].start,22*60e3);assert.equal(r.events[1].end-r.events[1].start,15*60e3);
});
test('a block that may still be growing is held back until it is closed',()=>{
  const s=mins('Terminal',0,30),lastT=T0+29*60;
  assert.equal(parseICS(run(s,lastT+60)).events.length,0,'one minute after the last sample');
  assert.equal(parseICS(run(s,lastT+300)).events.length,1,'five minutes after');
});
test('app names with spaces, spacing around = and Windows line ends in the settings work; junk lines are ignored',()=>{
  const s=[...mins('Visual Studio Code',0,12),['','',''],['abc','x','y'],['-5','Terminal','1'],...mins('Gym App',20,15)];
  const r=parseICS(run(s,LATER));assert.deepEqual(r.events.map(e=>e.title),['Coding','Gym']);
});
test('timestamps are exact for awkward dates (leap day, year end, midnight)',()=>{
  for(const d of [Date.UTC(2028,1,29,23,50),Date.UTC(2026,11,31,23,30),Date.UTC(2027,0,1,0,0),Date.UTC(2100,2,1,12,0),Date.UTC(2000,1,29,0,5),Date.UTC(2026,2,29,1,0),Date.UTC(1999,11,31,23,0)]){
    const t=d/1000,r=parseICS(run(mins('Terminal',0,0).concat(Array.from({length:15},(_,i)=>[t+i*60,'Terminal',1])),t+99999));
    assert.equal(r.events.length,1,new Date(d).toISOString());assert.equal(r.events[0].start,d,new Date(d).toISOString());assert.equal(r.events[0].end-r.events[0].start,15*60e3);
  }
});
test('output is stable (same input, same file) and feeds the app: suggestions appear once, never as time by themselves',()=>{
  const s=[...mins('Terminal',0,45),...mins('Notion',100,30)];const a=run(s,LATER),b=run(s,LATER);assert.equal(a,b);
  const log=new Log();ensureCats(log,1);const now=LATER*1000;
  const r=importICS(log,a,now);assert.equal(r.made,2,JSON.stringify(r));assert.equal(importICS(log,a,now).made,0);
  const p=pending(log,now);assert.deepEqual(p.map(x=>x.cat).sort(),['a:dev','a:study']);assert.ok(p.every(x=>x.src==='helper'));
});
test('dt-apps lists active minutes per app, hides the lock screen and idle time',()=>{
  const f=path.join(tmp,'apps.log');fs.writeFileSync(f,[...mins('Claude',0,20),...mins('Google Chrome',30,5),...mins('loginwindow',40,500),...mins('Terminal',50,9,900),...mins('Old',-9999,50)].map(s=>s.join('|')).join('\n')+'\n');
  const out=execFileSync('sh',[path.join(H,'dt-apps.sh'),f,String(LATER)],{encoding:'utf8'}).trim().split('\n');
  assert.equal(out.length,2);assert.match(out[0],/20 min  Claude/);assert.match(out[1],/5 min  Google Chrome/);
});
test('missing files give a clear message and no output file content',()=>{
  assert.throws(()=>execFileSync('sh',[path.join(H,'dt-export.sh'),path.join(tmp,'nope.log'),CONF,'1'],{stdio:'pipe'}));
});
test('the helper scripts record only what they say, and talk to nothing',()=>{
  const all=['dt-sample.sh','dt-export.sh','dt-check.sh','dt-apps.sh','install.sh','uninstall.sh','dt-site.sh'].map(f=>[f,fs.readFileSync(path.join(H,f),'utf8')]);
  all.forEach(([f,t])=>{t=f==='dt-site.sh'?t.replace('/usr/bin/osascript','').replace("'s,^https?://",''):t;assert.doesNotMatch(t,/\b(curl|wget|nc|ssh|scp|rsync|osascript|screencapture|sudo|security|keychain|pbpaste|sqlite3|defaults)\b/,f+' uses something it should not');assert.doesNotMatch(t,/https?:\/\//,f)});
  const s=all[0][1];assert.match(s,/echo "\$NOW\|\$APP\|\$IDLE"/);assert.doesNotMatch(s.replace(/#.*$/gm,''),/window|title|url|AXTitle|osascript/i);
  const w=fs.readFileSync(path.join(H,'dt-site.sh'),'utf8');assert.match(w,/mode of front window is not "normal" then return ""/,'never Incognito');assert.doesNotMatch(w,/title|execute|javascript|source|>>/i);
  assert.match(s,/-f "\$DIR\/sites\.on"/,'website names only when turned on');
  assert.match(fs.readFileSync(path.join(H,'install.sh'),'utf8'),/gui\/\$\(id -u\)/,'per-user agent, no admin');
});
test('helper file: adds exactly the minutes nothing covers; other calendars stay suggestions',()=>{
  const s=[...mins('Terminal',0,30),...mins('Terminal',60,30),...mins('Terminal',200,20)];
  const text=run(s,LATER),now=LATER*1000;
  const log=new Log();ensureCats(log,1);
  /* the second block (60-90) overlaps time already logged by hand (80-100): only 60-80 is added */
  log.add({id:'x1',kind:'span',ts:1,rev:1,cat:'a:dev',start:(T0+80*60)*1000,end:(T0+100*60)*1000});
  const r=importICS(log,text,now,{auto:true});
  assert.equal(r.helper,true);assert.ok(r.added.every(x=>x.src==='helper'&&x.cat==='a:dev'));
  assert.deepEqual(r.added.map(x=>[(x.start/1000-T0)/60,(x.end/1000-T0)/60]),[[0,30],[60,80],[200,220]]);
  assert.equal(pending(log,now).length,0);
  assert.equal(importICS(log,text,now,{auto:true}).added.length,0,'running it again never adds twice');
  /* deleted automatic time never comes back */
  noteSkip(log,r.added[0]);log.remove(r.added[0].id,now);assert.equal(importICS(log,text,now,{auto:true}).added.length,0);
  /* a plain calendar file (not the helper's) is never added automatically, even with auto on */
  const plain='BEGIN:VCALENDAR\r\nPRODID:-//someone else//EN\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART:20261216T090000Z\r\nDTEND:20261216T100000Z\r\nSUMMARY:Coding\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
  const l2=new Log();ensureCats(l2,1);const r2=importICS(l2,plain,now,{auto:true});assert.equal(r2.helper,false);assert.equal(r2.added.length,0);assert.equal(r2.made,1);
  /* auto off: everything waits */
  const l3=new Log();ensureCats(l3,1);assert.equal(importICS(l3,text,now,{auto:false}).added.length,0);
  /* blocks older than 14 days are only suggested */
  const l4=new Log();ensureCats(l4,1);assert.equal(importICS(l4,text,now+16*864e5,{auto:true}).added.length,0);
});
test('blocks that were suggested earlier (picked by hand) are added once auto is on, and only once',()=>{
  const text=run(mins('Terminal',0,30),LATER),now=LATER*1000,log=new Log();ensureCats(log,1);
  assert.equal(importICS(log,text,now,{auto:false}).made,1);assert.equal(pending(log,now).length,1);
  const r=importICS(log,text,now,{auto:true});assert.equal(r.added.length,1);assert.equal(pending(log,now).length,0);
  assert.equal(importICS(log,text,now,{auto:true}).added.length,0);
  assert.equal(log.live('span').filter(x=>x.src==='helper').length,1);
});
test('thinking and reading time counts: a pause up to 5 minutes without touching anything stays in the block; 5+ minutes does not',()=>{
  /* 10 active minutes, then 4 minutes of reading (idle 60..240 s), then 10 active: one block of 24 min */
  const read=Array.from({length:4},(_,i)=>[T0+(10+i)*60,'Terminal',60*(i+1)]);
  const a=parseICS(run([...mins('Terminal',0,10),...read,...mins('Terminal',14,10)],LATER));assert.equal(a.events.length,1);assert.equal(a.events[0].end-a.events[0].start,24*60e3);
  /* 7 minutes away (idle climbs past 300 s) splits the block and the away time is not counted */
  const away=Array.from({length:7},(_,i)=>[T0+(10+i)*60,'Terminal',60*(i+1)+240]);
  const b=parseICS(run([...mins('Terminal',0,10),...away,...mins('Terminal',17,12)],LATER));assert.equal(b.events.length,2);assert.equal(b.events[0].end-b.events[0].start,10*60e3);
});
