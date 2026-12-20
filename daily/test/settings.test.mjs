import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {Log,ev,fingerprint} from '../core/events.js';
import {ensureCats,setCats,cleanCats,newCatId} from '../core/cats.js';
import {catsFromLog} from '../core/quickadd.js';
import {areaMap,secondsByDayArea} from '../core/derive.js';
import {makeBackup,restoreBackup} from '../core/backup.js';
import {pw,REPO,serve} from './helpers.mjs';
const mk=()=>{const l=new Log();ensureCats(l,1);return l};
test('categories: rename, add, change area; history keeps its meaning',()=>{
  const log=mk();log.add(ev('span',{cat:'a:dev',start:Date.parse('2026-12-14T09:00:00Z'),end:Date.parse('2026-12-14T10:00:00Z')}));
  const cs=catsFromLog(log);const r=setCats(log,cs.map(c=>c.id==='a:dev'?{...c,n:'  Building   things '}:c).concat([{id:'u:x',n:'Reading',area:'study'}]),10);
  assert.ok(r.ok);const after=catsFromLog(log);assert.equal(after.find(c=>c.id==='a:dev').n,'Building things');assert.equal(after.find(c=>c.id==='u:x').area,'study');
  assert.equal(areaMap(log)['a:dev'],'dev');assert.equal(areaMap(log)['u:x'],'study');
  const sba=secondsByDayArea(log,Date.parse('2026-12-16T00:00:00Z'));assert.equal(Object.values(sba)[0].dev,3600);
  setCats(log,after.map(c=>c.id==='u:x'?{...c,area:'dev'}:c),20);assert.equal(areaMap(log)['u:x'],'dev','later area wins');
});
test('categories: junk is cleaned, empty list refused, duplicate ids dropped',()=>{
  const c=cleanCats([null,{id:'',n:'x'},{id:'a',n:''},{id:'a',n:'A',area:'dev'},{id:'a',n:'dup',area:'dev'},{id:'b',n:'<b>'+'x'.repeat(100)+'</b>',area:'nonsense'},5,'x']);
  assert.equal(c.length,2);assert.equal(c[1].area,'other');assert.ok(c[1].n.length<=30);
  const log=mk();assert.equal(setCats(log,[]).ok,false);assert.equal(setCats(log,'junk').ok,false);assert.equal(catsFromLog(log).length,5);
  const ids=new Set(Array.from({length:200},()=>newCatId(log)));assert.ok(ids.size>195);
});
test('backup: round trip is exact; restore only adds; junk and wrong files refused',()=>{
  const a=mk();a.add(ev('span',{id:'s1',cat:'a:dev',start:1,end:2}));a.add(ev('mode',{id:'mode:2026-12-16',day:'2026-12-16',mode:'sick'}));a.remove('s1');
  const txt=makeBackup(a,5),b=new Log();const r=restoreBackup(b,txt);assert.ok(r.ok);assert.equal(fingerprint(a),fingerprint(b),'tombstones travel too');
  const newer=mk();newer.add(ev('span',{id:'s1',cat:'a:dev',start:1,end:2}));newer.edit('s1',{end:50});newer.edit('s1',{end:99});   /* the old backup must not erase this */
  restoreBackup(newer,txt);assert.equal(newer.get('s1')?.end,99);
  const before=fingerprint(newer);assert.equal(restoreBackup(newer,txt).added,0);assert.equal(fingerprint(newer),before,'idempotent');
  for(const bad of ['','not json','{}','{"app":"other","v":1,"events":[]}','{"app":"daily-tracker","v":2,"events":[]}','{"app":"daily-tracker","v":1,"events":"x"}',null,5])assert.equal(restoreBackup(new Log(),bad).ok,false,String(bad));
  const j=JSON.stringify({app:'daily-tracker',v:1,events:[null,5,{id:'ok',kind:'span',ts:1,rev:1,cat:'x',start:1,end:2},{id:'bad',kind:'evil',ts:1,rev:1},{id:7,kind:'span',rev:1},{id:'norev',kind:'span'},{id:'big',kind:'span',rev:1,pad:'x'.repeat(300000)}]});
  const l=new Log(),rr=restoreBackup(l,j);assert.equal(rr.added,1);assert.equal(rr.skipped,6);assert.ok(l.get('ok'));
  assert.equal(restoreBackup(new Log(),'x'.repeat(31e6)).ok,false);
});
test('settings screen: change goal and minimum, rename and add a category, backup and restore in a new browser',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',acceptDownloads:true,viewport:{width:360,height:800}});const p=await ctx.newPage();const errs=[],reqs=[];
    p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});p.on('request',r=>reqs.push(r.url()));
    await p.clock.install({time:new Date('2026-12-16T12:00:00Z')});await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    await p.click('nav >> text=Settings');
    await p.fill('input[aria-label="Development per week"]','10');await p.press('input[aria-label="Development per week"]','Tab');
    await p.fill('input[aria-label="Normal minimum hours"]','2');await p.press('input[aria-label="Normal minimum hours"]','Tab');
    await p.fill('input[aria-label="Development per week"]','500');await p.press('input[aria-label="Development per week"]','Tab');assert.match(await p.textContent('.toast'),/from 0 to 100/);
    await p.fill('input[aria-label="Name of Study"]','Uni work');await p.press('input[aria-label="Name of Study"]','Tab');
    await p.fill('input[aria-label="New category name"]','Reading');await p.selectOption('select[aria-label="Area for the new category"]','study');await p.click('button:has-text("Add")');
    await p.click('nav >> text=Today');assert.match(await p.textContent('#app'),/2h to keep the day/);assert.match(await p.textContent('#app'),/\/ 10h/);assert.match(await p.textContent('#app'),/Uni work/);assert.match(await p.textContent('#app'),/Reading/);
    await p.fill('input[aria-label="Quick add"]','reading 1h');await p.press('input[aria-label="Quick add"]','Enter');assert.match(await p.textContent('.toast'),/Added 1h · Reading/);
    await p.click('nav >> text=Settings');const [dl]=await Promise.all([p.waitForEvent('download'),p.click('button:has-text("Download backup")')]);
    assert.match(dl.suggestedFilename(),/^daily-tracker-backup-2026-12-16\.json$/);const path=await dl.path();const txt=fs.readFileSync(path,'utf8');assert.ok(JSON.parse(txt).events.length>3);
    // a brand-new browser: restore
    const ctx2=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:360,height:800}});const q=await ctx2.newPage();await q.clock.install({time:new Date('2026-12-16T12:00:00Z')});await q.goto(srv.url+'daily/index.html');await q.waitForSelector('.status');
    await q.click('nav >> text=Settings');await q.setInputFiles('input[type=file]',{name:'b.json',mimeType:'application/json',buffer:Buffer.from(txt)});await q.waitForSelector('.toast');assert.match(await q.textContent('.toast'),/Restored \d+ new records/);
    await q.click('nav >> text=Today');assert.match(await q.textContent('#app'),/Uni work/);assert.match(await q.textContent('#app'),/\/ 10h/);
    await q.click('nav >> text=Settings');await q.setInputFiles('input[type=file]',{name:'x.json',mimeType:'application/json',buffer:Buffer.from('{"nope":1}')});await q.waitForSelector('.toast >> text=not a Daily');
    assert.deepEqual(errs,[]);assert.ok(reqs.every(u=>u.startsWith(srv.url)||u.startsWith('blob:')));await ctx.close();await ctx2.close();
  }finally{await b.close();await srv.close()}
});
