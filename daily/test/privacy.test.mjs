/* A standing audit of the source: the app cannot talk to anything, and cannot touch the old tracker's data. */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
import {REPO} from './helpers.mjs';
const D=path.join(REPO,'daily');
const src=['index.html','main.js','sw.js','style.css',...fs.readdirSync(path.join(D,'core')).map(f=>'core/'+f)].map(f=>[f,fs.readFileSync(path.join(D,f),'utf8')]);
test('no web address appears in the app code (except in comments about the schema)',()=>{
  src.forEach(([f,t])=>{const urls=(t.match(/https?:\/\/[^\s'"`)]+/g)||[]).filter(u=>!/^http:\/\/(x|127\.0\.0\.1)/.test(u));assert.deepEqual(urls,[],f+' mentions '+urls)});
});
test('only the sync module can use the network, and the screen code does not load it yet',()=>{
  src.forEach(([f,t])=>{if(f==='core/sync.js'||f==='sw.js')return;assert.doesNotMatch(t.replace(/\/\*[\s\S]*?\*\//g,''),/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b/,f+' uses the network')});
  const main=src.find(([f])=>f==='main.js')[1];assert.doesNotMatch(main,/sync\.js|crypto\.js/,'sync is not wired into the screens until you say so');
  /* the service worker only fetches its own origin's files */
  assert.match(src.find(([f])=>f==='sw.js')[1],/u\.origin!==location\.origin\)return/);
});
test('the old tracker\'s storage keys are never written, removed or cleared',()=>{
  src.forEach(([f,t])=>{
    assert.doesNotMatch(t.replace(/\/\*[\s\S]*?\*\//g,''),/(setItem|removeItem)\(\s*['"`]sp5/,f+' writes an sp5 key');
    if(f!=='core/store.js')assert.doesNotMatch(t,/localStorage\.clear|\.clear\(\)/,f+' clears storage');
  });
  const store=src.find(([f])=>f==='core/store.js')[1];assert.match(store,/legacy:'sp5'/);
  const uses=[...store.matchAll(/ls\.(setItem|removeItem)\(([^,)]*)/g)].map(m=>m[2]);uses.forEach(u=>assert.match(u,/K\.|dt1/,'store writes '+u));
});
test('no tracking, no cookies, no analytics words',()=>{
  src.forEach(([f,t])=>{assert.doesNotMatch(t.replace(/\/\*[\s\S]*?\*\//g,''),/document\.cookie|gtag|analytics|googletagmanager|navigator\.geolocation|getUserMedia|Notification\.request/i,f)});
});
