import test from 'node:test';import assert from 'node:assert/strict';
import {makeLegacy,addDays} from './helpers.mjs';
import {importLegacy} from '../core/legacy-import.js';
import {makeLegacyEngine} from '../core/legacy-engine.js';
import {Log,fingerprint} from '../core/events.js';
import {secondsByDay} from '../core/derive.js';
const NOW=Date.parse('2026-12-14T12:00:00Z');
test('importing builds spans that give EXACTLY the old per-day, per-category seconds',()=>{
  let days=0;
  for(let seed=1;seed<=20;seed++){
    const data=makeLegacy(seed,NOW,{runningTimer:false}),frozen=JSON.stringify(data);
    const {events,summary}=importLegacy(data,NOW),eng=makeLegacyEngine(data,NOW),log=new Log(events),by=secondsByDay(log,NOW);
    assert.equal(JSON.stringify(data),frozen,'the old data was not touched (seed '+seed+')');
    for(const k of eng.dayKeysAll()){days++;const want=eng.workByCat(k),got=by[k]||{};
      for(const c of new Set([...Object.keys(want),...Object.keys(got)]))assert.ok(Math.abs((want[c]||0)-(got[c]||0))<1e-6,`seed ${seed} ${k} ${c}: ${want[c]} vs ${got[c]}`)}
    assert.equal(summary.streak,eng.curStreak());assert.equal(summary.xp,eng.allXp());assert.equal(summary.level,eng.levelOf(eng.allXp()));
    const sum=log.get('L:summary');assert.equal(sum.streak,summary.streak);assert.equal(sum.lastDay,'2026-12-14');
    const ld=log.live('legacyday');assert.equal(ld.length,eng.dayKeysAll().length);
    ld.forEach(x=>{assert.equal(x.kept,eng.kept(x.day));assert.equal(x.xp,eng.xpOf(x.day))});
  }
  console.log('   '+days+' days: new totals identical to the old ones');
});
test('importing twice, or on two devices, gives the same log',()=>{
  const data=makeLegacy(5,NOW),a=new Log(importLegacy(data,NOW).events),b=new Log(importLegacy(data,NOW+5000).events);
  const both=new Log(a.toJSON());both.merge(b);assert.equal(both.size,a.size,'no duplicates after merging two imports');
});
test('a running timer is not imported and the owner is told',()=>{
  const data=makeLegacy(3,NOW,{runningTimer:true}),r=importLegacy(data,NOW);
  assert.ok(r.report.warnings.some(w=>/timer was still running/.test(w)));
  assert.equal(new Log(r.events).live('span').every(s=>s.end>s.start),true);
});
test('damaged old data is skipped, never crashes',()=>{
  const data=makeLegacy(2,NOW);data.ses.push({id:'bad1',cat:'ed',segs:[[5,1]]},{id:'bad2',cat:'ed',segs:[['a','b']]},{id:'bad3',cat:'ed',segs:'x'},null,5);
  data.days['2026-12-01']=null;data.logs.push(null,{d:'zzz'});data.rv={a:5};
  const r=importLegacy(data,NOW);assert.ok(r.events.length>10);assert.ok(r.report.skipped.length>=2);
  for(const bad of [null,undefined,5,'x',[],{}])assert.doesNotThrow(()=>importLegacy(bad,NOW));
});
test('categories keep the owner\'s names and get a first-guess bucket',()=>{
  const r=importLegacy(makeLegacy(1,NOW),NOW),cfg=new Log(r.events).get('L:cats');
  const a=Object.fromEntries(cfg.cats.map(c=>[c.id,c.area]));
  assert.equal(a.gy,'gym');assert.equal(a.st,'study');assert.equal(a.mk,'content');assert.equal(a.ou,'work');assert.equal(a.ot,'other');
});
