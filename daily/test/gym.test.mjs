/* Gym from the phone: a visit must never vanish, wobble at the door must not split it, and time is never counted twice. */
import test from 'node:test';import assert from 'node:assert/strict';import {pw,REPO,serve,rng} from './helpers.mjs';
import {Log,ev} from '../core/events.js';import {ensureCats} from '../core/cats.js';import * as T from '../core/timer.js';import {recordSignal,pairSignals,halfVisits,answerHalf} from '../core/ingest.js';
const M=6e4,N=new Date(2026,11,29,12).getTime(),mk=()=>{const l=new Log();ensureCats(l,1);return l},gym=l=>l.live('span').filter(s=>s.src==='phone').map(s=>[(s.start-N)/M,(s.end-N)/M]);
const run=(l,sig)=>sig.forEach(([t,m])=>{recordSignal(l,{type:t==='A'?'arrive':'leave',place:'gym'},N+m*M);pairSignals(l,N+m*M,{auto:true})});
test('one visit, however the phone wobbles',()=>{
  for(const sig of [[['A',0],['L',100]],[['A',0],['L',3],['L',100]],[['A',0],['L',3],['A',4],['L',100]],[['A',0],['L',50],['A',52],['L',100]],[['A',0],['A',60],['L',100]],[['A',0],['L',98],['L',100]]]){const l=mk();run(l,sig);assert.deepEqual(gym(l),[[0,100]],JSON.stringify(sig))}
  const l=mk();run(l,[['A',0],['L',60],['A',300],['L',360]]);assert.deepEqual(gym(l),[[0,60],[300,360]],'two real visits stay two');
});
test('what you changed or removed stays that way',()=>{
  let l=mk();run(l,[['A',0],['L',50]]);l.edit(l.live('span')[0].id,{end:N+40*M});run(l,[['A',52],['L',100]]);assert.deepEqual(gym(l),[[0,40]]);
  l=mk();run(l,[['A',0],['L',50]]);l.remove(l.live('span')[0].id);run(l,[['A',52],['L',100]]);assert.deepEqual(gym(l),[]);
});
test('half a visit is asked about, once; answering, undo and "I went today" work',()=>{
  let l=mk();run(l,[['L',100]]);const now=N+101*M,h=halfVisits(l,now);assert.equal(h.length,1);assert.equal(h[0].known,'leave');const r=answerHalf(l,h[0],100,now);assert.deepEqual(gym(l),[[0,100]]);assert.equal(halfVisits(l,now).length,0);
  l.remove(r.span.id);l.remove(h[0].id);assert.equal(halfVisits(l,now).length,1,'undo asks again');answerHalf(l,halfVisits(l,now)[0],0,now);assert.equal(halfVisits(l,now).length,0);
  l=mk();run(l,[['A',0]]);assert.equal(halfVisits(l,N+60*M).length,0,'still there');assert.equal(halfVisits(l,N+200*M)[0].known,'arrive');assert.equal(halfVisits(l,N+1500*M).length,0,'a day later');
  l=mk();run(l,[['A',98],['L',100]]);assert.equal(halfVisits(l,N+120*M).length,1,'arrive only opened when the phone was unlocked');
  l=mk();run(l,[['L',100]]);const d=new Date(N),k=d.getFullYear()+'-12-29';l.put(ev('done',{id:'done:gym:'+k,goal:'gym',day:k}));assert.equal(halfVisits(l,now).length,0);
});
test('a forgotten timer and the gym: never twice, but the visit counts',()=>{
  let l=mk();T.start(l,'a:study',N-30*M);run(l,[['A',0],['L',100]]);const r=T.finish(l,N+130*M);assert.deepEqual(r.spans.map(s=>[(s.start-N)/M,(s.end-N)/M]),[[-30,0],[100,130]]);assert.deepEqual(gym(l),[[0,100]]);
  l=mk();l.add(ev('span',{cat:'a:study',start:N-10*M,end:N+90*M,src:'timer'},1));run(l,[['A',0],['L',100]]);assert.deepEqual(gym(l),[]);assert.equal(l.live('done').length,1);
});
test('random signals: two devices agree, nothing overlaps, no visit over 8 hours',()=>{
  for(let seed=1;seed<=150;seed++){const R=rng(seed),sig=[];let m=0;for(let i=0;i<8;i++){m+=1+Math.floor(R()*R()*400);sig.push([R()<.5?'A':'L',m])}
    const a=mk(),b=mk();run(a,sig);sig.forEach(([t,m])=>recordSignal(b,{type:t==='A'?'arrive':'leave',place:'gym'},N+m*M));const end=N+m*M;pairSignals(b,end,{auto:true});
    const g=gym(a).sort((x,y)=>x[0]-y[0]);g.forEach((x,i)=>{assert.ok(x[1]-x[0]>=5&&x[1]-x[0]<=480,seed+JSON.stringify([sig,g]));if(i)assert.ok(x[0]>=g[i-1][1],seed+JSON.stringify([sig,g]))});
    a.merge(b);b.merge(a);pairSignals(a,end,{auto:true});pairSignals(b,end,{auto:true});assert.deepEqual(gym(a).sort(),gym(b).sort(),'seed '+seed);}
});
test('in the browser: the link confirms, Safari without sync warns, half a visit asks',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();try{
    const ctx=await b.newContext({serviceWorkers:'block',viewport:{width:320,height:800},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari'}),p=await ctx.newPage(),errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.clock.install({time:new Date(2026,11,29,17)});await p.goto(srv.url+'daily/?s=leave.gym');await p.waitForSelector('.warnbox');await p.clock.runFor(1500);assert.match(await p.textContent('.toast'),/Left the gym at 5 pm\. Saved/);
    assert.match(await p.textContent('.warnbox'),/only in this browser/);assert.match(await p.textContent('#app'),/How long were you at the gym\?/);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await p.click('button:text-is("1h 40m")').catch(()=>p.click('button:text-is("1h 30m")'));assert.equal(await p.evaluate(()=>window.__dt.log.live('span').length),1);assert.doesNotMatch(await p.textContent('#app'),/How long were you/);
    await p.click('text=Turn on sync');assert.ok(await p.isVisible('input[aria-label="Email"]'));assert.deepEqual(errs,[]);
  }finally{await b.close();await srv.close()}
});
