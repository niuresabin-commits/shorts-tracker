import test from 'node:test';import assert from 'node:assert/strict';
import {Log,ev} from '../core/events.js';
import {ensureCats} from '../core/cats.js';
import {setMode} from '../core/config.js';
import {history,weekdayPattern,nextDayEffects,quiet,weeklyReview,noticed,pearson,weekSoFar,yesterdayVsUsual} from '../core/insights.js';
import {addk,key} from '../core/derive.js';
const at=(k,h=9)=>{const [y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d,h,0,0,0).getTime()};
function mk(){const log=new Log();ensureCats(log,1);return log}
const add=(log,day,area,hours)=>{if(hours>0)log.add(ev('span',{cat:'a:'+area,start:at(day,9),end:at(day,9)+hours*3600e3}))};
const TODAY='2026-12-16',NOW=at(TODAY,15);       /* Wednesday */
const back=n=>addk(TODAY,-n);
test('pearson basics',()=>{
  assert.ok(Math.abs(pearson([1,2,3,4],[2,4,6,8])-1)<1e-12);assert.ok(Math.abs(pearson([1,2,3,4],[8,6,4,2])+1)<1e-12);
  assert.equal(pearson([1,1,1],[1,2,3]),null);assert.equal(pearson([1],[1]),null);
});
test('history: paused days are marked, today is excluded, nothing before first data',()=>{
  const log=mk();add(log,back(10),'dev',2);setMode(log,back(5),'rest',1);
  const h=history(log,TODAY,NOW);assert.equal(h.days[0].day,back(10));assert.equal(h.days.at(-1).day,back(1));assert.equal(h.days.find(d=>d.day===back(5)).paused,true);
  assert.equal(history(new Log(),TODAY,NOW).days.length,0);
});
test('weekday pattern: silent without a month of data, then finds the strong day',()=>{
  const log=mk();for(let i=1;i<=20;i++)add(log,back(i),'dev',2);
  assert.equal(weekdayPattern(history(log,TODAY,NOW)),null,'20 days is not enough');
  const l2=mk();for(let i=1;i<=56;i++){const d=back(i),dow=new Date(at(d)).getDay();add(l2,d,'dev',dow===6?5:1.5)}
  const wp=weekdayPattern(history(l2,TODAY,NOW));assert.equal(wp.steady,false);assert.equal(wp.best.name,'Saturday');assert.ok(Math.abs(wp.best.h-5)<1e-9);
  const l3=mk();for(let i=1;i<=56;i++)add(l3,back(i),'dev',2);assert.equal(weekdayPattern(history(l3,TODAY,NOW)).steady,true);
});
test('weekday pattern ignores paused days (a Rest day is not a bad day)',()=>{
  const log=mk();for(let i=1;i<=56;i++){const d=back(i),dow=new Date(at(d)).getDay();if(dow===0)setMode(log,d,'rest',1);else add(log,d,'dev',2)}
  const wp=weekdayPattern(history(log,TODAY,NOW));assert.ok(wp===null||wp.steady===true,'Sundays are rest, so no weak-day claim');
});
test('next-day effect: needs 28 pairs and a clear effect; noise stays silent',()=>{
  const log=mk();let seed=3;const R=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
  for(let i=40;i>=1;i--){const g=R()<.5?1:0;add(log,back(i),'gym',g);add(log,back(i-1),'dev',g?3:1)}   /* gym day -> next day 3h dev, else 1h */
  const ne=nextDayEffects(history(log,TODAY,NOW),{gym:'Gym'});assert.ok(ne.length&&ne[0].area==='gym'&&ne[0].diffH>1.5&&ne[0].r>.45,JSON.stringify(ne));
  const noise=mk();for(let i=40;i>=1;i--){add(noise,back(i),'gym',R()<.5?1:0);add(noise,back(i),'dev',R()*2+.5)}
  assert.equal(nextDayEffects(history(noise,TODAY,NOW),{}).length,0);
  const few=mk();for(let i=15;i>=1;i--){const g=i%2;add(few,back(i),'gym',g);add(few,back(i-1),'dev',g?3:1)}
  assert.equal(nextDayEffects(history(few,TODAY,NOW),{}).length,0,'too few days');
});
test('quiet: counts ordinary days only and skips never-used areas',()=>{
  const log=mk();add(log,back(10),'gym',1);for(let i=9;i>=1;i--)add(log,back(i),'dev',1);
  let q=quiet(history(log,TODAY,NOW),TODAY,NOW);assert.equal(q.find(x=>x.goal==='gym').days,9);assert.ok(!q.find(x=>x.goal==='study'),'never studied: nothing to say');
  for(let i=8;i>=5;i--)setMode(log,back(i),'sick',1);
  q=quiet(history(log,TODAY,NOW),TODAY,NOW);assert.equal(q.find(x=>x.goal==='gym').days,5,'4 sick days do not count as a gap');
  add(log,TODAY,'gym',1);assert.ok(!quiet(history(log,TODAY,NOW),TODAY,NOW).find(x=>x.goal==='gym'),'did it today');
});
test('weekly review: hand-worked week',()=>{
  const log=mk();const lastMon='2026-12-07';       /* Mon 7 Dec .. Sun 13 Dec */
  for(let i=0;i<7;i++){const d=addk(lastMon,i);add(log,d,'dev',i===3?4:2);}
  for(let i=0;i<7;i++)add(log,addk('2026-11-30',i),'dev',1);   /* the week before: 7h */
  const r=weeklyReview(log,TODAY,NOW);assert.equal(r.from,'2026-12-07');assert.equal(r.to,'2026-12-13');
  assert.equal(Math.round(r.totalH*100)/100,16);assert.equal(Math.round(r.prevH),7);assert.equal(r.kept,7);assert.equal(r.activeDays,7);
  assert.equal(r.best.day,'2026-12-10');assert.match(r.line,/16h/);assert.match(r.line,/Best day: Thursday/);assert.match(r.line,/129% more/);
  assert.equal(r.goals.find(g=>g.id==='dev').hit,true);
});
test('weekly review: null with no history; exam days are explained; sick days are not "missed"',()=>{
  assert.equal(weeklyReview(new Log(),TODAY,NOW),null);
  const log=mk();for(let i=0;i<7;i++)add(log,addk('2026-12-07',i),'dev',2);add(log,'2026-11-30','dev',1);
  setMode(log,'2026-12-08','exam',1);setMode(log,'2026-12-09','sick',1);
  const r=weeklyReview(log,TODAY,NOW);assert.equal(r.activeDays,6);assert.match(r.line,/exam/);assert.match(r.line,/adjusted/);
});
test('noticed: kind wording, at most 3, never throws on empty or odd data',()=>{
  assert.deepEqual(noticed(new Log(),TODAY,NOW),[]);
  const log=mk();for(let i=30;i>=1;i--){add(log,back(i),'dev',1.5);if(i>8&&i%2)add(log,back(i),'gym',1)}
  const n=noticed(log,TODAY,NOW);assert.ok(n.length<=3);n.forEach(x=>{assert.ok(x.text.length>10);assert.doesNotMatch(x.text,/fail|lazy|bad|should/i)});
  assert.ok(n.some(x=>x.id==='quiet:gym'),JSON.stringify(n));
  const odd=new Log([{id:'x',kind:'span',ts:1,rev:1,cat:'zz',start:NaN,end:5}]);assert.doesNotThrow(()=>noticed(odd,TODAY,NOW));
});
test('week so far vs the same moment last week: only real differences, kind wording',()=>{
  const log=mk();
  /* last week Mon+Tue 2h each, plus Wed 9:00-17:00 (only 9-15 counts: same moment) */
  add(log,back(9),'dev',2);add(log,back(8),'dev',2);add(log,back(7),'dev',8);
  add(log,back(2),'dev',3);add(log,back(1),'dev',3);
  let w=weekSoFar(log,TODAY,NOW);assert.ok(w);assert.equal(Math.round(w.prev*10)/10,10);assert.equal(w.cur,6);assert.ok(w.diff<0);
  assert.ok(noticed(log,TODAY,NOW).some(x=>/4h behind the same point last week/.test(x.text)));
  add(log,TODAY,'dev',4.2);w=weekSoFar(log,TODAY,NOW);assert.equal(w,null,'a difference under 30 minutes says nothing');
  assert.equal(weekSoFar(mk(),TODAY,NOW),null,'nothing last week: says nothing');
});
test('yesterday vs the same weekday: only a real best, with enough weeks, never a rest day',()=>{
  const log=mk();[8,15,22,29].forEach(n=>add(log,back(n),'dev',2));
  add(log,back(1),'dev',3);let y=yesterdayVsUsual(history(log,TODAY,NOW));assert.ok(y);assert.equal(y.name,'Tuesday');assert.equal(y.weeks,4);
  assert.ok(noticed(log,TODAY,NOW).some(x=>/Yesterday \(3h\) was your best Tuesday in 4 weeks/.test(x.text)));
  setMode(log,back(1),'rest');assert.equal(yesterdayVsUsual(history(log,TODAY,NOW)),null);
  const l2=mk();[8,15].forEach(n=>add(l2,back(n),'dev',2));add(l2,back(1),'dev',3);assert.equal(yesterdayVsUsual(history(l2,TODAY,NOW)),null,'2 weeks is too few');
});
