import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
import {pw,REPO,serve} from './helpers.mjs';
const D=path.join(REPO,'daily');
test('service worker precaches every file the app needs; every listed file exists',()=>{
  const sw=fs.readFileSync(path.join(D,'sw.js'),'utf8'),list=[...sw.match(/const SHELL=\[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1]);
  list.filter(f=>f!=='./').forEach(f=>assert.ok(fs.existsSync(path.join(D,f)),'listed but missing: '+f));
  fs.readdirSync(path.join(D,'core')).forEach(f=>assert.ok(list.includes('core/'+f),'core/'+f+' is not in the offline list'));
  ['index.html','style.css','main.js','manifest.webmanifest'].forEach(f=>assert.ok(list.includes(f),f));
  /* every relative import resolves */
  const files=['main.js',...fs.readdirSync(path.join(D,'core')).map(f=>'core/'+f)];
  files.forEach(f=>{const src=fs.readFileSync(path.join(D,f),'utf8');[...src.matchAll(/from\s+'(\.[^']+)'/g)].forEach(m=>assert.ok(fs.existsSync(path.join(D,path.dirname(f),m[1])),f+' imports missing '+m[1]))});
});
test('manifest is valid and icons exist',()=>{
  const m=JSON.parse(fs.readFileSync(path.join(D,'manifest.webmanifest'),'utf8'));assert.equal(m.name,'Daily Tracker');assert.equal(m.display,'standalone');
  m.icons.forEach(i=>assert.ok(fs.existsSync(path.join(D,i.src)),i.src));
  assert.ok(!/shorts/i.test(JSON.stringify(m)),'no Shorts wording');
});
test('works offline after the first visit, and keeps your data',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC'});const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
    await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    await p.evaluate(()=>navigator.serviceWorker.ready);await p.waitForTimeout(500);
    await p.fill('input[aria-label="Quick add"]','dev 2h');await p.press('input[aria-label="Quick add"]','Enter');await p.evaluate(()=>window.__dt.flush());
    await ctx.setOffline(true);await p.reload();await p.waitForSelector('.status');
    assert.match(await p.textContent('#app'),/Day kept/,'offline reload shows saved data');
    const names=await p.evaluate(()=>caches.keys());assert.deepEqual(names,['daily-tracker-v1'],'only its own cache');
    assert.deepEqual(errs,[]);await ctx.close();
  }finally{await b.close();await srv.close()}
});
