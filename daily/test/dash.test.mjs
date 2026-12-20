import test from 'node:test';import assert from 'node:assert/strict';
import {Log,ev} from '../core/events.js';import {ensureCats} from '../core/cats.js';
import {dayStack,catTotals,trend,hourGrid,colorMap,SLOTS,NEUTRAL,lastDays} from '../core/dash.js';
import {secondsByDay} from '../core/derive.js';
const at=(k,h,m=0)=>{const [y,mo,d]=k.split('-').map(Number);return new Date(y,mo-1,d,h,m,0,0).getTime()};
const TODAY='2026-12-16',NOW=at(TODAY,15);
function mk(){const l=new Log();ensureCats(l,1);return l}
const span=(l,cat,s,e)=>l.add(ev('span',{cat,start:s,end:e}));
test('day stack: 7 columns oldest to newest, per-category hours, a block across midnight is split',()=>{
  const l=mk();span(l,'a:dev',at('2026-12-15',23),at(TODAY,1));span(l,'a:gym',at(TODAY,9),at(TODAY,10,30));
  const s=dayStack(l,TODAY,NOW,7);assert.equal(s.length,7);assert.equal(s[6].day,TODAY);assert.equal(s[0].day,'2026-12-10');
  assert.equal(s[5].cats['a:dev'],1);assert.equal(s[6].cats['a:dev'],1);assert.equal(s[6].cats['a:gym'],1.5);assert.equal(s[6].total,2.5);assert.equal(s[0].total,0);
  assert.deepEqual(catTotals(s).map(x=>[x.cat,x.h]),[['a:dev',2],['a:gym',1.5]]);
});
test('future time never counts; a running timer counts live and at most 12 hours',()=>{
  const l=mk();span(l,'a:dev',at(TODAY,14),at(TODAY,18));l.add(ev('timer',{id:'timer:current',cat:'a:study',segs:[[at('2026-12-15',1),null]]}));
  const s=dayStack(l,TODAY,NOW,7);assert.equal(s[6].cats['a:dev'],1);assert.equal(s[5].cats['a:study'],12-0,'capped at 12h from the start');assert.ok(!s[6].cats['a:study']);
});
test('trend: 28 points, 7-day average ignores days before you started',()=>{
  const l=mk();[1,2,3].forEach(n=>span(l,'a:dev',at(addDay(TODAY,-n),9),at(addDay(TODAY,-n),12)));
  const t=trend(l,TODAY,NOW,28);assert.equal(t.length,28);assert.equal(t[27].day,TODAY);
  const y=t.find(x=>x.day===addDay(TODAY,-1));assert.equal(y.h,3);assert.equal(y.avg,3);assert.equal(t[0].has,false);
  assert.ok(t[27].avg>0&&t[27].avg<=3);
});
function addDay(k,n){const d=new Date(at(k,12));d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
test('hour grid: minutes land in the right clock hour, in total equal to the day',()=>{
  const l=mk();span(l,'a:dev',at(TODAY,9,40),at(TODAY,11,15));span(l,'a:gym',at('2026-12-15',23,30),at(TODAY,0,30));
  const g=hourGrid(l,TODAY,NOW,7),t=g[6].min,y=g[5].min;
  assert.equal(t[9],20);assert.equal(t[10],60);assert.equal(t[11],15);assert.equal(t[0],30);assert.equal(y[23],30);
  assert.ok(Math.abs(t.reduce((a,b)=>a+b,0)/60-(secondsByDay(l,NOW)[TODAY]['a:dev']/3600+0.5))<1e-9);
});
test('hour grid across a clock change (London 29 Oct 2026, clocks go back) never loses or doubles time',()=>{
  if(process.env.TZ!=='Europe/London')return;
  const l=mk();span(l,'a:dev',new Date(2026,9,29,22,0).getTime(),new Date(2026,9,30,6,0).getTime());
  const g=hourGrid(l,'2026-10-30',new Date(2026,9,30,12).getTime(),3),tot=g.reduce((a,r)=>a+r.min.reduce((x,y)=>x+y,0),0);
  assert.equal(tot,(new Date(2026,9,30,6,0).getTime()-new Date(2026,9,29,22,0).getTime())/60000);
});
test('colours follow the category in the list, never the rank; extra categories share the neutral',()=>{
  const cs=Array.from({length:10},(_,i)=>({id:'c'+i}));const m=colorMap(cs,['gone']);
  assert.equal(m.c0,SLOTS[0]);assert.equal(m.c7,SLOTS[7]);assert.equal(m.c8,NEUTRAL);assert.equal(m.gone,NEUTRAL);
  assert.equal(colorMap(cs.slice(0,3)).c1,m.c1,'dropping categories does not repaint the rest');
});
test('rhythm: busiest hour from 4 weeks, days active, and the usual window',async()=>{
  const {rhythm}=await import('../core/dash.js');
  const l=mk();for(let i=1;i<=10;i++){const q=new Date(2026,11,16-i),d=q.getFullYear()+'-'+String(q.getMonth()+1).padStart(2,'0')+'-'+String(q.getDate()).padStart(2,'0');span(l,'a:dev',at(d,11),at(d,13));if(i%2)span(l,'a:dev',at(d,16),at(d,17))}
  const r=rhythm(l,TODAY,at(TODAY,20),28);assert.ok(r);assert.ok(r.pk===11||r.pk===12,'peak '+r.pk);assert.equal(r.daysActive,10);assert.ok(r.lo<=11&&r.hi>=13,r.lo+'-'+r.hi);
  assert.equal(rhythm(mk(),TODAY,at(TODAY,20),28),null);
});
