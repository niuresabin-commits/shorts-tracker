import test from 'node:test';import assert from 'node:assert/strict';
import {Log,ev} from '../core/events.js';
import {ensureCats} from '../core/cats.js';
import {parseICS,importICS,parseSignal,recordSignal,pairSignals,pending,accept,dismiss,suggest,overlapFraction} from '../core/ingest.js';
import {secondsByDay} from '../core/derive.js';
const NOW=Date.UTC(2026,11,16,18,0,0);
const mk=()=>{const l=new Log();ensureCats(l,1);return l};
const ICS=(body)=>'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'+body+'END:VCALENDAR\r\n';
const EV=(lines)=>'BEGIN:VEVENT\r\n'+lines.join('\r\n')+'\r\nEND:VEVENT\r\n';
test('ics: basic, folded lines, escapes, duration, local times',()=>{
  const t=ICS(EV(['UID:a1','DTSTART:20261216T090000Z','DTEND:20261216T110000Z','SUMMARY:Gym session\\, legs'])+EV(['UID:a2','DTSTART:20261215T140000Z','DURATION:PT1H30M','SUMMARY:Study group with a very long\r\n  folded title']));
  const r=parseICS(t);assert.equal(r.events.length,2);
  assert.equal(r.events[0].start,Date.UTC(2026,11,16,9));assert.equal(r.events[0].end,Date.UTC(2026,11,16,11));assert.equal(r.events[0].title,'Gym session, legs');
  assert.equal(r.events[1].end-r.events[1].start,90*60e3);assert.match(r.events[1].title,/very long folded title/);
});
test('ics: all-day, recurring, cancelled, broken and absurd events are skipped, never crash',()=>{
  const t=ICS(EV(['DTSTART;VALUE=DATE:20261216','SUMMARY:Holiday'])+EV(['DTSTART:20261216T090000Z','DTEND:20261216T100000Z','RRULE:FREQ=WEEKLY','SUMMARY:Weekly'])+EV(['DTSTART:20261216T090000Z','DTEND:20261216T100000Z','STATUS:CANCELLED','SUMMARY:x'])+EV(['SUMMARY:no time'])+EV(['DTSTART:20261216T090000Z','DTEND:20261216T080000Z','SUMMARY:backwards'])+EV(['DTSTART:20261216T000000Z','DTEND:20261218T000000Z','SUMMARY:two days'])+EV(['DTSTART:garbage','SUMMARY:g']));
  const r=parseICS(t);assert.equal(r.events.length,0);assert.deepEqual(r.skipped,{allDay:1,recurring:1,cancelled:1,bad:3,tooLong:1});
});
test('ics: not a calendar / too big / wrong type',()=>{
  assert.ok(parseICS('hello').error);assert.ok(parseICS(null).error);assert.ok(parseICS('BEGIN:VCALENDAR'+'x'.repeat(2.1e6)).error);assert.ok(parseICS({}).error);
});
test('import calendar: only titles that name a goal area, past only, deduplicated, privacy of titles kept short',()=>{
  const log=mk();
  const t=ICS(EV(['UID:g','DTSTART:20261216T090000Z','DTEND:20261216T100000Z','SUMMARY:Gym'])+EV(['UID:d','DTSTART:20261216T110000Z','DTEND:20261216T120000Z','SUMMARY:Dentist'])+EV(['UID:f','DTSTART:20261217T090000Z','DTEND:20261217T100000Z','SUMMARY:Gym tomorrow'])+EV(['UID:s','DTSTART:20261216T130000Z','DTEND:20261216T150000Z','SUMMARY:'+'Lecture '.repeat(30)]));
  const r=importICS(log,t,NOW);assert.equal(r.ok,true);assert.equal(r.made,2,JSON.stringify(r));
  const p=pending(log,NOW);assert.equal(p.length,2);assert.ok(p.every(x=>x.note.length<=60));
  assert.equal(importICS(log,t,NOW).made,0,'importing the same file again adds nothing');
  assert.equal(secondsByDay(log,NOW)['2026-12-16'],undefined,'suggestions alone never count as time');
});
test('suggestions: accept creates time, dismiss is permanent, overlap with real time is refused',()=>{
  const log=mk(),a=Date.UTC(2026,11,16,9),b=Date.UTC(2026,11,16,10);
  assert.ok(suggest(log,{id:'S:t',src:'x',start:a,end:b,area:'gym'},NOW));
  const r=accept(log,'S:t',{},NOW);assert.ok(r.ok);assert.equal(secondsByDay(log,NOW)['2026-12-16']['a:gym'],3600);assert.equal(pending(log,NOW).length,0);
  assert.equal(suggest(log,{id:'S:t',src:'x',start:a,end:b,area:'gym'},NOW),false,'accepted ones never return');
  assert.equal(suggest(log,{id:'S:u',src:'x',start:a,end:b,area:'gym'},NOW),false,'time already logged');
  const l2=mk();suggest(l2,{id:'S:d',src:'x',start:a,end:b,area:'dev'},NOW);dismiss(l2,'S:d',NOW);assert.equal(suggest(l2,{id:'S:d',src:'x',start:a,end:b,area:'dev'},NOW),false);assert.equal(pending(l2,NOW).length,0);
  const l3=mk();suggest(l3,{id:'S:o',src:'x',start:a,end:b,area:'dev'},NOW);l3.add(ev('span',{cat:'a:dev',start:a,end:b},NOW));
  const ar=accept(l3,'S:o',{},NOW);assert.equal(ar.ok,false);assert.equal(secondsByDay(l3,NOW)['2026-12-16']['a:dev'],3600,'no double counting');
});
test('suggestions: adjust times, future and absurd refused',()=>{
  const log=mk(),a=Date.UTC(2026,11,16,9),b=Date.UTC(2026,11,16,10);suggest(log,{id:'S:a',src:'x',start:a,end:b,area:'dev'},NOW);
  assert.equal(accept(log,'S:a',{end:a-1},NOW).ok,false);assert.equal(accept(log,'S:a',{end:NOW+9e9},NOW).ok,false);
  const r=accept(log,'S:a',{start:a+15*60e3,end:b+30*60e3,cat:'a:study'},NOW);assert.ok(r.ok);assert.equal(secondsByDay(log,NOW)['2026-12-16']['a:study'],75*60);
  assert.equal(suggest(mk(),{id:'f',src:'x',start:NOW-1000,end:NOW+1000,area:'dev'},NOW),false);
  assert.equal(suggest(mk(),{id:'s',src:'x',start:NOW-60e3,end:NOW-1000,area:'dev'},NOW),false,'under 5 minutes');
  assert.equal(suggest(mk(),{id:'n',src:'x',start:NOW-3600e3,end:NOW-1000,area:'zzz'},NOW),false,'unknown area');
  assert.equal(accept(log,'nope',{},NOW).ok,false);
});
test('signals: parse is strict',()=>{
  assert.deepEqual(parseSignal('?s=arrive.gym'),{type:'arrive',place:'gym'});assert.deepEqual(parseSignal('?s=leave.gym2'),{type:'leave',place:'gym2'});
  ['','?s=','?s=arrive.','?s=arrive.<script>','?s=hack.gym','?s=arrive.Gym','?s=arrive.gym&x=1x','?x=1','?s=arrive.'+'a'.repeat(40),'?s=arrive.gym%0Aleave.gym'].forEach(q=>{const r=parseSignal(q);if(q==='?s=arrive.gym&x=1x')assert.ok(r);else assert.equal(r,null,q)});
  assert.equal(parseSignal(null),null);
});
test('signals: arrive+leave become a suggestion once; stray or too-long ones do not',()=>{
  const log=mk(),t=Date.UTC(2026,11,16,9);
  recordSignal(log,{type:'arrive',place:'gym'},t);assert.equal(recordSignal(log,{type:'arrive',place:'gym'},t+20e3),false,'same minute counts once');
  recordSignal(log,{type:'leave',place:'gym'},t+3600e3);assert.equal(pairSignals(log,NOW),1);assert.equal(pairSignals(log,NOW),0,'pairing twice adds nothing');
  const p=pending(log,NOW);assert.equal(p.length,1);assert.equal(p[0].end-p[0].start,3600e3);assert.equal(p[0].cat,'a:gym');
  const l2=mk();recordSignal(l2,{type:'leave',place:'gym'},t);assert.equal(pairSignals(l2,NOW),0,'a leave with no arrive');
  const l3=mk();recordSignal(l3,{type:'arrive',place:'gym'},t);recordSignal(l3,{type:'leave',place:'gym'},t+9*3600e3);assert.equal(pairSignals(l3,NOW),0,'9 hours is not a gym visit');
  const l4=mk();recordSignal(l4,{type:'arrive',place:'home'},t);recordSignal(l4,{type:'leave',place:'home'},t+3600e3);assert.equal(pairSignals(l4,NOW),0,'home is not a goal');
  assert.equal(recordSignal(log,null),false);
});
test('ics fuzz: random garbage never throws',()=>{
  let seed=11;const R=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
  const bits=['BEGIN:VEVENT','END:VEVENT','DTSTART:','DTSTART;TZID=Europe/London:20261216T090000','DTEND:20261216T100000Z','SUMMARY:Gym','\r\n',' ','\n ','RRULE:','DURATION:PT','999999999999','😀','BEGIN:VCALENDAR'];
  for(let i=0;i<2000;i++){let s='BEGIN:VCALENDAR\n';for(let j=0;j<20;j++)s+=bits[Math.floor(R()*bits.length)]+(R()<.5?'\n':'');assert.doesNotThrow(()=>importICS(mk(),s,NOW))}
});
