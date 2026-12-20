import test from 'node:test';import assert from 'node:assert/strict';
import {Log} from '../core/events.js';
import * as T from '../core/timer.js';
import {secondsByDay} from '../core/derive.js';
import {parseQuick} from '../core/quickadd.js';
const at=(y,m,d,h=0,mi=0)=>new Date(y,m-1,d,h,mi,0,0).getTime();
const cats=[{id:'c1',n:'Coding',area:'dev'},{id:'c2',n:'Uni study',area:'study'},{id:'c3',n:'Gym',area:'gym'},{id:'c4',n:'Shorts editing',area:'content'}];

test('timer: start, pause, resume, finish makes spans and clears the timer',()=>{
  const log=new Log(),t0=at(2026,12,16,9);
  assert.ok(T.start(log,'c1',t0).ok);assert.ok(T.running(log));
  assert.equal(T.start(log,'c1',t0).ok,false,'second timer refused');
  assert.ok(T.pause(log,t0+3600e3).ok);assert.equal(T.running(log),false);
  assert.ok(T.resume(log,t0+2*3600e3).ok);
  const f=T.finish(log,t0+3*3600e3);assert.ok(f.ok);assert.equal(f.spans.length,2);assert.equal(f.seconds,7200);
  assert.equal(T.current(log),null);
  assert.equal(secondsByDay(log,t0+4*3600e3)['2026-12-16'].c1,7200);
});
test('timer: running time counts live and future never counts',()=>{
  const log=new Log(),t0=at(2026,12,16,9);T.start(log,'c1',t0);
  assert.equal(secondsByDay(log,t0+1800e3)['2026-12-16'].c1,1800);
  assert.equal(secondsByDay(log,t0-1000)['2026-12-16'],undefined);
});
test('timer: started 20 minutes ago, and capped at 12 hours',()=>{
  const log=new Log(),now=at(2026,12,16,9);T.start(log,'c1',now,{agoMin:20});
  assert.equal(T.elapsedSec(T.current(log),now),1200);
  const l2=new Log();T.start(l2,'c1',now,{agoMin:99999});assert.equal(T.elapsedSec(T.current(l2),now),12*3600);
  const l3=new Log();T.start(l3,'c1',now,{agoMin:-5});assert.equal(T.elapsedSec(T.current(l3),now),0);
  assert.equal(T.start(new Log(),'',now).ok,false);
});
test('timer: forgot to stop - finish with an earlier stop time',()=>{
  const log=new Log(),t0=at(2026,12,16,9);T.start(log,'c1',t0);
  const f=T.finish(log,t0+8*3600e3,{endMs:t0+2*3600e3});assert.equal(f.seconds,7200);
  const l2=new Log();T.start(l2,'c1',t0);assert.equal(T.finish(l2,t0+3600e3,{endMs:t0-1}).ok,false);assert.ok(T.running(l2),'still running after refusal');
  const l3=new Log();T.start(l3,'c1',t0);assert.equal(T.finish(l3,t0+3600e3,{endMs:t0+9e9}).seconds,3600,'stop in the future is clamped to now');
});
test('timer: crossing midnight splits across days',()=>{
  const log=new Log(),t0=at(2026,12,16,23);T.start(log,'c1',t0);T.finish(log,t0+2*3600e3);
  const s=secondsByDay(log,t0+3*3600e3);assert.equal(s['2026-12-16'].c1,3600);assert.equal(s['2026-12-17'].c1,3600);
});
test('timer: finish with nothing running, pause when paused, discard',()=>{
  const log=new Log(),t0=at(2026,12,16,9);
  assert.equal(T.finish(log,t0).ok,false);assert.equal(T.pause(log,t0).ok,false);assert.equal(T.resume(log,t0).ok,false);assert.equal(T.discard(log,t0).ok,false);
  T.start(log,'c1',t0);T.pause(log,t0+1000);assert.equal(T.pause(log,t0+2000).ok,false);
  assert.equal(T.discard(log,t0+3000).ok,true);assert.equal(T.current(log),null);assert.equal(secondsByDay(log,t0+9e6)['2026-12-16'],undefined);
});
test('timer: two devices - a timer started on one shows on the other and finish wins',()=>{
  const a=new Log(),b=new Log(),t0=at(2026,12,16,9);T.start(a,'c1',t0);b.merge(a);
  assert.ok(T.running(b));T.finish(b,t0+3600e3);a.merge(b);b.merge(a);
  assert.equal(T.current(a),null);assert.equal(T.current(b),null);assert.equal(secondsByDay(a,t0+7200e3)['2026-12-16'].c1,3600);
});
test('timer: damaged timer event does not crash',()=>{
  const log=new Log([{id:'timer:current',kind:'timer',ts:1,rev:1,cat:'c1',segs:'junk'}]);
  assert.doesNotThrow(()=>secondsByDay(log,Date.now()));assert.equal(T.running(log),false);assert.equal(T.elapsedSec(T.current(log),Date.now()),0);
  const l2=new Log([{id:'timer:current',kind:'timer',ts:1,rev:1,cat:'c1',segs:[null,[5,null]]}]);assert.doesNotThrow(()=>{secondsByDay(l2,Date.now());T.elapsedSec(T.current(l2),Date.now())});
});

const now=at(2026,12,16,15,30); /* a Wednesday */
test('quickadd: durations today end now',()=>{
  const r=parseQuick('dev 3h',now,cats);assert.ok(r.ok);assert.equal(r.cat,'c1');assert.equal(r.end,now);assert.equal(r.minutes,180);assert.equal(r.approx,false);
  assert.equal(parseQuick('study 45m',now,cats).minutes,45);assert.equal(parseQuick('Gym 1h30',now,cats).minutes,90);assert.equal(parseQuick('gym 1h 30m',now,cats).minutes,90);
  assert.equal(parseQuick('dev 1.5h',now,cats).minutes,90);assert.equal(parseQuick('coding 2 hours',now,cats).minutes,120);
});
test('quickadd: days and approximate flag',()=>{
  const y=parseQuick('gym 1h yesterday',now,cats);assert.ok(y.ok);assert.equal(y.day,'2026-12-15');assert.equal(y.approx,true);assert.equal(new Date(y.start).getDate(),15);
  const m=parseQuick('dev 2h monday',now,cats);assert.equal(m.day,'2026-12-14');
  const same=parseQuick('dev 2h wednesday',now,cats);assert.equal(same.day,'2026-12-16');
  assert.equal(parseQuick('dev 2h on friday',now,cats).day,'2026-12-11');
});
test('quickadd: ranges, am/pm, overnight and future',()=>{
  let r=parseQuick('study 1-3pm',now,cats);assert.ok(r.ok);assert.equal(r.minutes,120);assert.equal(new Date(r.start).getHours(),13);
  r=parseQuick('study 10-12',now,cats);assert.equal(r.minutes,120);
  r=parseQuick('dev 9:30am-11:15am',now,cats);assert.equal(r.minutes,105);
  r=parseQuick('dev 11pm-1am yesterday',now,cats);assert.ok(r.ok);assert.equal(r.minutes,120);
  assert.equal(parseQuick('dev 4-6pm',now,cats).ok,false,'ends in the future');
  assert.equal(parseQuick('dev 9am-11pm',now,cats).ok,false,'over 16 hours');
  r=parseQuick('dev 11am-1pm',now,cats);assert.equal(r.minutes,120);
});
test('quickadd: category words, aliases and errors never throw',()=>{
  assert.equal(parseQuick('coding 1h',now,cats).cat,'c1');assert.equal(parseQuick('revision 1h',now,cats).cat,'c2');assert.equal(parseQuick('shorts 1h',now,cats).cat,'c4');assert.equal(parseQuick('uni 1h',now,cats).cat,'c2');
  const bad=['','   ','1h','dev','dev 0m','dev 99h','blah 2h','dev 25:00-26:00','😀 2h','x'.repeat(500),'dev 3h yesterday monday','dev -3h','dev 2-2'];
  bad.forEach(s=>{let r;assert.doesNotThrow(()=>{r=parseQuick(s,now,cats)},s);assert.equal(typeof r.ok,'boolean');if(!r.ok)assert.ok(r.error)});
  [null,undefined,42,{},[]].forEach(x=>assert.doesNotThrow(()=>parseQuick(x,now,cats)));
  assert.equal(parseQuick('dev 3h',now,[]).ok,false);assert.doesNotThrow(()=>parseQuick('dev 3h',now,null));
});
test('quickadd: results are always sane spans (random fuzz)',()=>{
  let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
  const words=['dev','gym','study','1h','30m','2-4pm','yesterday','monday','x','9:30am-11am','1.5h','on','for','','11pm-1am'];
  for(let i=0;i<3000;i++){const s=Array.from({length:1+Math.floor(rnd()*4)},()=>words[Math.floor(rnd()*words.length)]).join(' ');
    const r=parseQuick(s,now,cats);if(r.ok){assert.ok(r.end>r.start,s);assert.ok(r.end<=now+60000,s);assert.ok(r.minutes>=1&&r.minutes<=960,s)}}
});

test('timer: a forgotten timer counts at most 12 hours, and finishing with an earlier stop fixes it',()=>{
  const log=new Log(),t0=at(2026,12,16,9);T.start(log,'c1',t0);
  const sec=secondsByDay(log,t0+30*3600e3);const tot=Object.values(sec).reduce((a,o)=>a+(o.c1||0),0);assert.equal(tot,12*3600);
  const f=T.finish(log,t0+30*3600e3,{endMs:t0+2*3600e3});assert.equal(f.seconds,7200);
  assert.equal(Object.values(secondsByDay(log,t0+30*3600e3)).reduce((a,o)=>a+(o.c1||0),0),7200);
});
test('regression: a second timer after finishing or discarding the first really starts (fixed id must beat its old delete)',()=>{
  const log=new Log(),now=at(2026,12,16,9);
  T.start(log,'c1',now);assert.ok(T.finish(log,now+3600e3).ok);
  assert.ok(T.start(log,'c2',now+3700e3).ok);assert.equal(T.current(log).cat,'c2','second timer runs');
  T.discard(log,now+3800e3);assert.ok(T.start(log,'c3',now+3900e3).ok);assert.equal(T.current(log).cat,'c3','third timer runs');
  /* and it survives a merge with an older copy that still has the delete */
  const other=new Log();other.merge(log.all().filter(e=>e.id!=='timer:current'));other.add({id:'timer:current',kind:'timer',del:true,rev:2,ts:now});
  other.merge(log);assert.equal(T.current(other).cat,'c3');
});
test('a timer started on one device is not wiped when another device had finished timers before (sync race)',()=>{
  const t0=Date.parse('2026-12-20T08:00:00Z'),phone=new Log(),mac=new Log();
  for(let i=0;i<4;i++){T.start(phone,'ed',t0+i*1e4);T.finish(phone,t0+i*1e4+5000)}
  assert.ok(T.start(mac,'dev',t0+1e6).ok);
  mac.merge(phone);phone.merge(mac);
  assert.equal(T.running(mac),true,'still running after the sync');assert.equal(T.running(phone),true,'and the phone sees it');
  const r=T.finish(mac,t0+1e6+5400e3);assert.equal(r.seconds,5400);
  phone.merge(mac);assert.equal(T.current(phone),null);assert.equal(T.running(phone),false);
});
