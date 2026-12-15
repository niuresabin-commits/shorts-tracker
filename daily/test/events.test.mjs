import test from 'node:test';import assert from 'node:assert/strict';
import {Log,ev,fingerprint,mergeInto,newId} from '../core/events.js';
import {rng} from './helpers.mjs';
const mk=(seed)=>{const R=rng(seed);return{R,pick:a=>a[Math.floor(R()*a.length)]}};
test('merging is commutative, associative and idempotent (random histories on 3 devices)',()=>{
  for(let seed=1;seed<=60;seed++){
    const {R,pick}=mk(seed),devs=[new Log(),new Log(),new Log()],ids=[];let clock=1e12;
    for(let i=0;i<80;i++){
      const d=pick(devs),op=R();clock+=Math.floor(R()*5000);
      if(op<.55||!ids.length){const e=ev('span',{cat:pick(['dev','study','gym']),start:clock,end:clock+60000},clock);d.add(e);ids.push(e.id)}
      else if(op<.8){const id=pick(ids),cur=[...devs].map(x=>x.get(id)).find(Boolean);if(cur)d.m.set(id,Object.assign({},d.m.get(id)||cur,{cat:pick(['x','y','z']),rev:((d.m.get(id)||cur).rev||1)+1,ts:clock}))}
      else if(op<.9){const id=pick(ids);if(d.m.get(id))d.remove(id,clock)}
      else{const o=pick(devs);d.merge(o)}                                   /* a sync between two devices */
    }
    const a=new Log(),b=new Log(),c=new Log();
    [devs[0],devs[1],devs[2]].forEach(x=>a.merge(x));[devs[2],devs[0],devs[1]].forEach(x=>b.merge(x));[devs[1],devs[2],devs[0],devs[1]].forEach(x=>c.merge(x));
    assert.equal(fingerprint(a),fingerprint(b),'order does not matter (seed '+seed+')');
    assert.equal(fingerprint(b),fingerprint(c),'repeating a merge changes nothing (seed '+seed+')');
    const before=fingerprint(a);a.merge(b);a.merge(a);assert.equal(fingerprint(a),before,'idempotent');
  }
});
test('a delete on one device reaches the others and a stale copy cannot bring the event back',()=>{
  const A=new Log(),B=new Log(),e=ev('span',{cat:'dev',start:1,end:2},1000);A.add(e);B.merge(A);
  A.remove(e.id,2000);B.merge(A);assert.equal(B.get(e.id),null);assert.equal(B.size,0);
  const stale=new Log([e]);B.merge(stale);assert.equal(B.get(e.id),null,'old copy loses to the tombstone');
});
test('an edit on one device and a different edit on another converge to the same winner',()=>{
  const e=ev('span',{cat:'dev',start:1,end:2},1000),A=new Log([e]),B=new Log([e]);
  A.edit(e.id,{cat:'study'},3000);B.edit(e.id,{cat:'gym'},4000);
  const X=new Log(A.toJSON());X.merge(B);const Y=new Log(B.toJSON());Y.merge(A);
  assert.equal(fingerprint(X),fingerprint(Y));assert.equal(X.get(e.id).cat,'gym','the later edit wins');
});
test('rubbish never gets in and never throws',()=>{
  const m=new Map();[null,undefined,5,'x',{},{id:5,kind:'span'},{id:'a'},[],{kind:'span'}].forEach(x=>assert.equal(mergeInto(m,x),false));assert.equal(m.size,0);
  assert.throws(()=>ev('hacking',{}));
  const L=new Log([null,{id:'ok',kind:'span',rev:1,ts:1,start:1,end:2,cat:'dev'}]);assert.equal(L.size,1);
});
test('ids are unique',()=>{const s=new Set();for(let i=0;i<5000;i++)s.add(newId());assert.equal(s.size,5000)});
