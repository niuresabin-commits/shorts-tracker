/* Proof: the copied old rules give exactly what the REAL old app computes, day by day, on many fake histories. */
import test from 'node:test';import assert from 'node:assert/strict';import path from 'node:path';
import {pw,REPO,serve,makeLegacy,addDays} from './helpers.mjs';
import {makeLegacyEngine} from '../core/legacy-engine.js';
const NOW=Date.parse('2026-12-14T12:00:00Z'),TZ=process.env.TZ||'UTC';
test('legacy engine equals the real old app ('+TZ+')',async()=>{
  const srv=await serve(REPO);const b=await pw.chromium.launch();let days=0,sets=0;
  try{
    for(let seed=1;seed<=14;seed++){
      const data=makeLegacy(seed,NOW,{runningTimer:seed%3===0,start:seed%4===0?'2026-10-28':undefined});
      const ctx=await b.newContext({timezoneId:TZ,serviceWorkers:'block'});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
      await p.clock.install({time:new Date(NOW)});
      await p.addInitScript(x=>{localStorage.setItem('sp5',x);localStorage.setItem('sp5-ms',JSON.stringify({seen:[]}))},JSON.stringify(data));
      await p.goto(srv.url);await p.waitForTimeout(300);
      const old=await p.evaluate(()=>{const ks=dayKeysAll(),o={days:{}};ks.forEach(k=>{o.days[k]={cnt:cnt(k),kept:kept(k),full:isFull(k),rest:isRest(k),xp:xpOf(k),sec:workCache().d[k]||0,cat:workCache().c[k]||{}}});const xp=allXp();o.streak=curStreak();o.best=bestStreak().n;o.xp=xp;o.lvl=levelOf(xp);return o});
      const eng=makeLegacyEngine(data,NOW),keys=eng.dayKeysAll();
      assert.deepEqual(keys,Object.keys(old.days),'same list of days (seed '+seed+')');
      for(const k of keys){const o=old.days[k];days++;
        assert.equal(eng.cnt(k),o.cnt,`cnt ${k} seed ${seed}`);assert.equal(eng.kept(k),o.kept,`kept ${k} seed ${seed}`);assert.equal(eng.isFull(k),o.full,`full ${k}`);assert.equal(eng.isRest(k),o.rest,`rest ${k}`);assert.equal(eng.xpOf(k),o.xp,`xp ${k} seed ${seed}`);
        const tol=data.tm?3:1e-6;   /* a running timer keeps counting while the old app loads */
        assert.ok(Math.abs(eng.workSec(k)-o.sec)<tol,`work seconds ${k} seed ${seed}: ${eng.workSec(k)} vs ${o.sec}`);
        const ec=eng.workByCat(k);for(const c of new Set([...Object.keys(ec),...Object.keys(o.cat)]))assert.ok(Math.abs((ec[c]||0)-(o.cat[c]||0))<tol,`cat ${c} ${k}`)}
      assert.equal(eng.curStreak(),old.streak,'current streak seed '+seed);assert.equal(eng.bestStreak().n,old.best,'best streak seed '+seed);
      assert.equal(eng.allXp(),old.xp,'total XP seed '+seed);assert.equal(eng.levelOf(eng.allXp()),old.lvl,'level seed '+seed);
      assert.deepEqual(errs,[],'the old app ran without errors');sets++;await ctx.close();
    }
  }finally{await b.close();await srv.close()}
  console.log('   compared '+days+' days across '+sets+' fake histories: identical');
});
