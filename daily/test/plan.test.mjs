import test from 'node:test';import assert from 'node:assert/strict';
import {Log,ev} from '../core/events.js';
import {setMode,getConfig,setConfig,DEFAULT_GOALS} from '../core/config.js';
import {planFor} from '../core/plan.js';
import {streak,consistency} from '../core/streak.js';
import {addk,key} from '../core/derive.js';
import {rng} from './helpers.mjs';
const at=(day,h,m=0)=>{const a=day.split('-');return new Date(+a[0],a[1]-1,+a[2],h,m).getTime()};
const CATS=ev('config',{id:'L:cats',cats:[{id:'dv',n:'Development',area:'dev'},{id:'st',n:'Studying',area:'study'},{id:'gy',n:'Gym',area:'gym'},{id:'ct',n:'Content',area:'content'},{id:'ot',n:'Other',area:'other'}]},1);
const span=(day,h,hours,cat)=>ev('span',{cat,start:at(day,h),end:at(day,h)+hours*3600000,src:'manual'},at(day,h));
const mkLog=(...es)=>new Log([CATS,...es]);
const G=(plan,id)=>plan.goals.find(g=>g.id===id);
const near=(a,b,m)=>assert.ok(Math.abs(a-b)<1e-9,(m||'')+' '+a+' vs '+b);
const MON='2026-12-14',TUE='2026-12-15',WED='2026-12-16',SAT='2026-12-19',SUN='2026-12-20';
test('weekly pace: hand-worked numbers',()=>{
  const log=mkLog(span(MON,9,3,'dv'),span(MON,18,1,'gy'),span(TUE,9,2,'dv'),span(TUE,14,1,'st'),span(WED,9,1,'dv'));
  const p=planFor(log,WED,at(WED,11));const dev=G(p,'dev');
  near(dev.target,15);near(dev.done,6,'done this week');near(dev.doneToday,1);near(dev.todayTarget,2,'(15-5)/5 days left');near(dev.todayLeft,1);near(dev.forecast,14,'6 + 2h/day x 4 days');assert.equal(dev.state,'ontrack');
  const gym=G(p,'gym');near(gym.done,1);assert.equal(gym.mustToday,false);assert.equal(gym.state,'ontrack');
  const st=G(p,'study');near(st.done,1);assert.ok(p.focus.includes('dev'));
  assert.equal(p.floor.met,true,'1h of dev today meets the 1h minimum');near(p.floor.doneH,1);
});
test('kinds of day change what is expected',()=>{
  const log=mkLog(span(MON,9,3,'dv'));setMode(log,'2026-12-17','sick');setMode(log,'2026-12-18','sick');
  const p=planFor(log,WED,at(WED,9)),dev=G(p,'dev');
  near(dev.target,15*5/7,'two sick days remove 2/7 of the week');near(dev.leftDays,3,'Wed, Sat, Sun');
  setMode(log,WED,'exam');setMode(log,'2026-12-17','exam');setMode(log,'2026-12-18','exam');
  const q=planFor(log,WED,at(WED,9));near(G(q,'study').target,6*(2*3+4)/7,'exam days count double for study');near(G(q,'dev').target,15*(.5*3+4)/7);
  assert.equal(q.mode.id,'exam');near(q.floor.needH,.5);
});
test('behind, must-go-today, done, off',()=>{
  const log=mkLog(span(MON,9,1,'dv'));const sat=planFor(log,SAT,at(SAT,9));
  assert.equal(G(sat,'dev').state,'behind');assert.equal(G(sat,'gym').state,'behind','0 of 4 gym visits with 2 days left cannot be caught up');
  const l2=mkLog(span(MON,18,1,'gy'),span(TUE,18,1,'gy'),span(WED,18,1,'gy'),span(MON,9,15,'dv'));
  const s2=planFor(l2,SAT,at(SAT,9));assert.equal(G(s2,'gym').mustToday,false,'3 of 4 done, 2 days left: optional today');
  const l3=mkLog(span(MON,18,1,'gy'),span(TUE,18,1,'gy'));const s3=planFor(l3,SAT,at(SAT,9));
  assert.equal(G(s3,'gym').mustToday,true,'2 of 4 done and 2 days left: today counts');assert.equal(G(s3,'gym').state,'ontrack');
  const l4=mkLog(span(MON,9,16,'dv'));assert.equal(G(planFor(l4,SUN,at(SUN,20)),'dev').state,'done');
  const l5=mkLog();setConfig(l5,{goals:[{id:'dev',n:'Dev',area:'dev',kind:'time',weekly:0}]});assert.equal(G(planFor(l5,WED,at(WED,9)),'dev').state,'off');
});
test('weeks run Monday to Sunday and the future never counts',()=>{
  const log=mkLog(span(SUN,9,5,'dv'),span('2026-12-21',9,2,'dv'));
  const sun=planFor(log,SUN,at(SUN,22)),mon=planFor(log,'2026-12-21',at('2026-12-21',12));
  near(G(sun,'dev').done,5);near(G(mon,'dev').done,2,'Monday starts a fresh week');
  const early=planFor(log,SUN,at(SUN,11));near(G(early,'dev').done,2,'only 2 of the 5 hours have happened by 11:00');
});
test('open timer and garbage',()=>{
  const log=mkLog(ev('span',{cat:'dv',start:at(WED,9),end:null,src:'timer'},at(WED,9)),{id:'x',kind:'span',cat:'dv',start:'a',end:'b',rev:1,ts:1});
  near(G(planFor(log,WED,at(WED,10,30)),'dev').doneToday,1.5);
  assert.throws(()=>planFor(log,'nope'));
  const bad=new Log();bad.add({id:'cfg:v1',kind:'config',rev:1,ts:1,goals:[null,{id:'a'},{id:'b',kind:'time',weekly:'x'}],modes:'zzz'});
  const p=planFor(bad,WED,at(WED,9));assert.ok(p.mode.id==='normal'&&Array.isArray(p.goals));
});
/* ---------- streak ---------- */
const legacy=(streak,last,kept=true)=>ev('legacy',{id:'L:summary',streak,best:streak,lastDay:last,keptToday:kept,start:'2026-10-28',xp:1,level:1},1);
const freeze=(from,to)=>ev('freeze',{id:'L:freeze',from,to,reason:'x'},1);
test('the old 48-day streak is carried, the unused days are paused, today is never a break',()=>{
  const log=mkLog(legacy(48,'2026-12-15'),freeze('2026-12-16','2026-12-20'));
  let s=streak(log,'2026-12-21',at('2026-12-21',9));assert.equal(s.current,48);assert.equal(s.atRisk,true);assert.equal(s.keptToday,false);
  log.add(span('2026-12-21',9,1,'dv'));s=streak(log,'2026-12-21',at('2026-12-21',11));assert.equal(s.current,49);assert.equal(s.keptToday,true);assert.equal(s.best,49);
});
test('without the pause the unused days WOULD have broken it (so the pause matters)',()=>{
  const log=mkLog(legacy(48,'2026-12-15'));assert.equal(streak(log,'2026-12-21',at('2026-12-21',9)).current,0);
});
test('a last old day that was not kept is not held against you',()=>{
  const log=mkLog(legacy(48,'2026-12-15',false),freeze('2026-12-16','2026-12-20'));assert.equal(streak(log,'2026-12-21',at('2026-12-21',9)).current,48);
});
test('missed days reset, sick and rest pause, exam lowers the bar, 15 minutes is not enough on a normal day',()=>{
  const log=mkLog(span(MON,9,1,'dv'),span(TUE,9,1,'dv'));
  assert.equal(streak(log,WED,at(WED,8)).current,2);                                  /* Wed still open */
  assert.equal(streak(log,'2026-12-17',at('2026-12-17',8)).current,0,'Wed was missed');
  setMode(log,WED,'sick');assert.equal(streak(log,'2026-12-17',at('2026-12-17',8)).current,2,'a sick day pauses');
  const l0=mkLog(span(MON,9,1,'dv'),span(TUE,9,.2,'dv'));setMode(l0,TUE,'sick');assert.equal(streak(l0,WED,at(WED,8)).current,2,'something done on a sick day still counts');
  const l2=mkLog(span(MON,9,.25,'dv'));assert.equal(streak(l2,TUE,at(TUE,8)).current,0,'15 minutes on a normal day is below the minimum');
  setMode(l2,MON,'exam');assert.equal(streak(l2,TUE,at(TUE,8)).current,0,'0.5h needed in exam mode');
  const l3=mkLog(span(MON,9,.5,'st'));setMode(l3,MON,'exam');assert.equal(streak(l3,TUE,at(TUE,8)).current,1);
  const l4=mkLog(span(MON,9,.25,'dv'));setMode(l4,MON,'out');assert.equal(streak(l4,TUE,at(TUE,8)).current,1,'an "out" day needs only 15 minutes');
});
test('time in an area that belongs to no goal ("other") still counts toward the minimum (changed 20 Dec: "research" was ignored)',()=>{
  const log=mkLog(span(MON,9,3,'ot'));assert.equal(streak(log,TUE,at(TUE,8)).current,1);
});
test('property: more recorded time or more pauses never lowers the streak',()=>{
  for(let seed=1;seed<=60;seed++){
    const R=rng(seed),log=mkLog(legacy(Math.floor(R()*30),'2026-11-30'),freeze('2026-12-01','2026-12-03'));
    for(let d='2026-12-04';d<='2026-12-20';d=addk(d,1)){if(R()<.6)log.add(span(d,9,.5+R()*2,'dv'))}
    const base=streak(log,SUN,at(SUN,22)).current,days=[];for(let d='2026-12-04';d<=SUN;d=addk(d,1))days.push(d);
    const d1=days[Math.floor(R()*days.length)];const more=new Log(log.toJSON());more.add(span(d1,12,3,'dv'));assert.ok(streak(more,SUN,at(SUN,22)).current>=base,'adding time never hurts (seed '+seed+')');
    const d2=days[Math.floor(R()*days.length)];const paused=new Log(log.toJSON());setMode(paused,d2,'sick');assert.ok(streak(paused,SUN,at(SUN,22)).current>=base,'pausing a day never hurts (seed '+seed+')');
  }
});
test('consistency is smooth: one miss dents it, it never snaps to zero, no data is null',()=>{
  const log=mkLog();assert.equal(consistency(log,SUN,at(SUN,9)),null);
  for(let d='2026-11-01';d<=SUN;d=addk(d,1))log.add(span(d,9,2,'dv'));const full=consistency(log,SUN,at(SUN,22));assert.ok(full>85,'a long perfect run scores high: '+full);
  const miss=new Log(log.toJSON());miss.remove(miss.live('span').find(e=>e.start===at('2026-12-18',9)).id);const dent=consistency(miss,SUN,at(SUN,22));
  assert.ok(dent<full&&dent>full-12,'one miss is a small dent: '+full+' -> '+dent);
  const paused=new Log(log.toJSON());setMode(paused,'2026-12-18','sick');paused.remove(paused.live('span').find(e=>e.start===at('2026-12-18',9)).id);assert.equal(consistency(paused,SUN,at(SUN,22)),full,'a sick day is ignored, not a miss');
});
test('time in a category with no goal (e.g. "research") still counts toward the day and the streak',async()=>{
  const {Log,ev}=await import('../core/events.js'),{planFor}=await import('../core/plan.js'),{setCats}=await import('../core/cats.js');
  const log=new Log(),now=Date.parse('2026-12-20T13:00:00Z');
  setCats(log,[{id:'a:dev',n:'Development',area:'dev'},{id:'u:r',n:'research',area:'other'}]);
  log.add(ev('span',{cat:'u:r',start:now-6900e3,end:now,src:'timer'},now));
  const p=planFor(log,'2026-12-20',now);assert.ok(p.floor.doneH>1.9,'counted '+p.floor.doneH);assert.equal(p.floor.met,true);
});
