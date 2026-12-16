import test from 'node:test';import assert from 'node:assert/strict';
import {key,fk,addk,weekDays,secondsByDay,validKey} from '../core/derive.js';
import {Log,ev} from '../core/events.js';
import {ensureCats} from '../core/cats.js';
import {planFor} from '../core/plan.js';
import {streak} from '../core/streak.js';
import {weeklyReview,history} from '../core/insights.js';
import {parseQuick} from '../core/quickadd.js';
test('every calendar day 2025-2028 round-trips and steps by exactly one day',()=>{
  let d='2025-01-01',n=0;while(d<'2028-12-31'){const nx=addk(d,1);assert.equal(key(fk(d)),d);assert.ok(nx>d,d+' -> '+nx);assert.equal(addk(nx,-1),d);assert.ok(validKey(d));d=nx;n++}
  assert.ok(n>1400);
});
test('weeks always have 7 distinct Monday-to-Sunday days, also across clock changes',()=>{
  for(const day of ['2026-03-28','2026-03-29','2026-03-30','2026-10-24','2026-10-25','2026-10-26','2026-11-01','2026-03-08','2026-04-05','2026-10-04']){
    const w=weekDays(day);assert.equal(new Set(w).size,7,day);assert.equal(fk(w[0]).getDay(),1,day+' starts on Monday');assert.equal(fk(w[6]).getDay(),0);assert.ok(w.includes(day));
  }
});
test('a span over a clock change is split by real elapsed time and nothing is lost',()=>{
  /* 22:00 the evening before to 10:00 the morning after the change: the real duration, whatever the zone does */
  for(const [y,m,d] of [[2026,3,28],[2026,3,29],[2026,10,24],[2026,10,25],[2026,11,1],[2026,3,8],[2026,4,4],[2026,10,3]]){
    const log=new Log();const s=new Date(y,m-1,d,22).getTime(),e=new Date(y,m-1,d+1,10).getTime();log.add(ev('span',{cat:'x',start:s,end:e}));
    const by=secondsByDay(log,e+1e6),tot=Object.values(by).reduce((a,o)=>a+(o.x||0),0);assert.equal(tot,(e-s)/1000,y+'-'+m+'-'+d);
    assert.ok(Object.keys(by).length<=2);
  }
});
test('plan, streak and review do not throw or miscount on clock-change weeks',()=>{
  for(const today of ['2026-03-29','2026-03-30','2026-10-25','2026-10-26','2026-11-02','2026-03-09']){
    const log=new Log();ensureCats(log,1);const now=new Date(...today.split('-').map((x,i)=>i===1?x-1:+x),15).getTime();
    for(let i=1;i<=20;i++){const dd=addk(today,-i),s=new Date(...dd.split('-').map((x,j)=>j===1?x-1:+x),9).getTime();log.add(ev('span',{cat:'a:dev',start:s,end:s+7200e3}))}
    const p=planFor(log,today,now);assert.equal(p.week.length,7);assert.ok(isFinite(p.goals[0].done));
    const st=streak(log,today,now);assert.equal(st.current,20,today);
    const r=weeklyReview(log,today,now);assert.ok(r&&isFinite(r.totalH));assert.equal(history(log,today,now).days.length,20);
  }
});
test('quick add "yesterday" and weekdays land on the right date across clock changes',()=>{
  const cats=[{id:'c',n:'Coding',area:'dev'}];
  for(const [y,m,d] of [[2026,3,29],[2026,3,30],[2026,10,25],[2026,10,26],[2026,11,1],[2026,11,2],[2026,3,8],[2026,3,9]]){
    const now=new Date(y,m-1,d,15).getTime(),r=parseQuick('dev 1h yesterday',now,cats);assert.ok(r.ok);
    assert.equal(r.day,addk(key(new Date(now)),-1),y+'-'+m+'-'+d);assert.equal(key(new Date(r.start)),r.day);
  }
});
