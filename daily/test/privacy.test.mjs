/* A standing audit of the source: the app cannot talk to anything, and cannot touch the old tracker's data. */
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
import {REPO} from './helpers.mjs';
const D=path.join(REPO,'daily');
const src=['index.html','main.js','sw.js','style.css',...fs.readdirSync(path.join(D,'core')).map(f=>'core/'+f)].map(f=>[f,fs.readFileSync(path.join(D,f),'utf8')]);
test('no web address appears in the app code (except in comments about the schema)',()=>{
  /* the one exception: the owner's own Supabase project, named only in the sync module */
  src.forEach(([f,t])=>{const urls=(t.match(/https?:\/\/[^\s'"`)]+/g)||[]).filter(u=>!/^http:\/\/(x|127\.0\.0\.1)/.test(u)).filter(u=>!(f==='main.js'&&u==='http://www.w3.org/2000/svg'))   /* the SVG namespace label (an identifier, never fetched) */.filter(u=>!((f==='core/sync.js'||f==='index.html')&&u.replace(/;$/,'')==='https://jokqpfnopuqnudgvnybh.supabase.co'));assert.deepEqual(urls,[],f+' mentions '+urls)});
});
test('only the sync module can use the network, and the screens load it only after you turn sync on',()=>{
  src.forEach(([f,t])=>{if(f==='core/sync.js'||f==='sw.js')return;assert.doesNotMatch(t.replace(/\/\*[\s\S]*?\*\//g,''),/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b/,f+' uses the network')});
  const main=src.find(([f])=>f==='main.js')[1];
  assert.doesNotMatch(main,/^import[^\n]*(sync|crypto)\.js/m,'sync is never loaded up front');
  assert.equal((main.match(/import\('\.\/core\/sync\.js'\)/g)||[]).length,1,'one lazy load, only when sync is on');
  assert.match(main,/const loadSync=async\(\)=>syncMod\|\|\(syncMod=await import\('\.\/core\/sync\.js'\)\)/);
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
test('the page itself forbids talking to anything but this site and the owner\'s sync server (Content Security Policy)',()=>{
  const html=src.find(([f])=>f==='index.html')[1],m=html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/);assert.ok(m,'CSP present');
  const csp=m[1];assert.match(csp,/default-src 'self'/);assert.match(csp,/script-src 'self';/);assert.match(csp,/connect-src 'self' https:\/\/jokqpfnopuqnudgvnybh\.supabase\.co;/);
  assert.match(csp,/object-src 'none'/);assert.match(html,/<meta name="referrer" content="no-referrer">/);assert.match(csp,/frame-src 'none'/);assert.doesNotMatch(csp,/unsafe-eval|\*/);
});
