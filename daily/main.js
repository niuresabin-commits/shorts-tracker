import {firstRun,loadLog,saveLog,K,isPaused,holdPause,resumeStreak} from './core/store.js';
import {ensureCats,setCats,newCatId,catNames} from './core/cats.js';
import {AREAS} from './core/areas.js';
import {makeBackup,restoreBackup} from './core/backup.js';
import {getConfig,setMode,dayMode,setConfig} from './core/config.js';
import {planFor} from './core/plan.js';
import {streak,consistency} from './core/streak.js';
import {key,fk,addk,weekDays,secondsByDayArea} from './core/derive.js';
import {dayStack,catTotals,trend,hourGrid,rhythm,colorMap} from './core/dash.js';
import * as T from './core/timer.js';
import {parseQuick,catsFromLog} from './core/quickadd.js';
import {ev} from './core/events.js';
import {clock,dur,num1,longDate,hhmm,say,sayMs,sayRange,dayWords} from './core/format.js';
import {noticed,weeklyReview} from './core/insights.js';
import {pending,accept,dismiss,importICS,isHelperFile,parseSignal,recordSignal,pairSignals,halfVisits,answerHalf,askParts,askSites,usual,guess,learn,mainSites,acceptSplit,noteSkip,dropSkip,helperSeen} from './core/ingest.js';
import {parsePlan,addPlan,upcoming,keepPast,clashes,outlook,DAY_FROM} from './core/plans.js';
import {health,ago} from './core/health.js';
import {snapList,snapGet,snapSave,bringBack} from './core/snap.js';
import {linkSupported,chooseLink,saveLink,readLink,forgetLink} from './core/link.js';
import {vaultGet,vaultSet,vaultDel} from './core/vault.js';

const root=document.getElementById('app');
/* if this browser blocks storage (private mode), work in memory for this visit and say so */
let volatile=false;
const ls=(()=>{try{const t=window.localStorage;t.getItem('dt1-probe');return t}catch(e){volatile=true;const m=new Map();return{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,String(v))},removeItem:k=>{m.delete(k)},key:i=>[...m.keys()][i]||null,get length(){return m.size}}}})();
let saveFailed=false,meta=null;
let log,tab='today',selCat=null,toast=null,toastTimer=null,saveTimer=null,addMsg='';
const ui={get(k){try{return ls.getItem('dt1-ui-'+k)}catch(e){return null}},set(k,v){try{ls.setItem('dt1-ui-'+k,v)}catch(e){}}};

/* tiny element builder: text is always set with textContent, never as HTML */
function h(tag,attrs,...kids){
  const e=document.createElement(tag);
  for(const k in(attrs||{})){const v=attrs[k];if(v==null||v===false)continue;
    if(k==='class')e.className=v;else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(v===true)e.setAttribute(k,'');else e.setAttribute(k,v)}
  kids.flat().forEach(c=>{if(c==null||c===false)return;e.append(c.nodeType?c:document.createTextNode(String(c)))});
  return e;
}

/* what the app noticed is worked out at most once a minute or after a change (it reads the whole history) */
let logRev=0,noteMemo=null;
function noticedNow(today,now){const k=today+'|'+logRev+'|'+log.m.size+'|'+Math.floor(now/60000);if(noteMemo&&noteMemo.k===k)return noteMemo.v;let v=[];try{v=noticed(log,today,now)}catch(e){}noteMemo={k,v};return v}
function persist(){logRev++;clearTimeout(saveTimer);saveTimer=setTimeout(flush,250);syncSoon()}
function flush(){clearTimeout(saveTimer);
  /* merge what other tabs saved before writing, so two open tabs never overwrite each other */
  try{log.merge(loadLog(ls))}catch(e){}
  const ok=saveLog(ls,log);if(ok===saveFailed){saveFailed=!ok;draw()}}
function showToast(text,undo){
  clearTimeout(toastTimer);toast={text,undo};toastTimer=setTimeout(()=>{toast=null;draw()},7000);draw()}
function change(fn){fn();persist();draw()}

/* ---------- actions ---------- */
const cats=()=>catsFromLog(log);
function currentCat(){const cs=cats();const t=T.current(log);if(t)return t.cat;if(selCat&&cs.some(c=>c.id===selCat))return selCat;
  const last=ui.get('cat');if(last&&cs.some(c=>c.id===last))return last;
  const since=Date.now()-14*864e5,use={};log.live('span').forEach(s=>{if(s.end>since&&s.end>s.start)use[s.cat]=(use[s.cat]||0)+(s.end-Math.max(s.start,since))});
  const top=cs.filter(c=>use[c.id]>0).sort((a,b)=>use[b.id]-use[a.id])[0];return top?top.id:cs.length?cs[0].id:null}
function startTimer(agoMin){const c=currentCat();if(!c)return;const r=T.start(log,c,Date.now(),{agoMin});if(!r.ok)showToast(r.error);else{ui.set('cat',c);persist();draw()}}
/* a timer this long was often simply forgotten: ask before saving it */
const LONG=3*3600;let askLong=false,lastEdit=null;
function finishTimer(sure){const t=T.current(log);if(sure!==true&&T.running(log)&&T.elapsedSec(t,Date.now())>LONG){askLong=true;agoFor=null;return draw()}
  askLong=false;agoFor=null;const r=T.finish(log,Date.now());persist();reportFinish(r);draw()}
function reportFinish(r){if(!r.ok)return showToast(r.error);if(!r.spans.length)return showToast('Too short to save');const ids=r.spans.map(s=>s.id);showToast('Saved '+dur(r.seconds/3600),()=>{ids.forEach(i=>log.remove(i));persist();draw()})}
function quickAdd(text){
  const r=parseQuick(text,Date.now(),cats());
  if(!r.ok){addMsg=r.error;draw();return false}
  const s=ev('span',{cat:r.cat,start:r.start,end:r.end,src:'quick'});log.add(s);addMsg='';persist();
  showToast('Added '+dur(r.minutes/60)+' · '+r.catName+(r.approx?' (time of day guessed)':''),()=>{log.remove(s.id);persist();draw()});draw();return true}
let sugEdit=null,sugSplit=null;
function doAccept(sg,adjust,o={}){
  if(adjust){sugEdit=sg.id;draw();return}
  sugEdit=null;sugSplit=null;
  const main=sg.ask?mainSites(log,sg):[],r=o.pick?acceptSplit(log,sg.id,o.pick):accept(log,sg.id,o);
  if(r.ok){const undo=[];
    if(o.pick)Object.keys(o.pick).forEach(l=>undo.push(learn(log,[l],o.pick[l]||'none')));else if(sg.ask&&o.cat)undo.push(learn(log,main,o.cat));
    const got=r.spans||[r.span];persist();showToast('Added '+dur(got.reduce((a,x)=>a+(x.end-x.start),0)/3600000),()=>{got.forEach(x=>log.remove(x.id));undo.forEach(f=>f());log.restore(sg);persist();draw()})}else{persist();showToast(r.error)}
  draw()}
/* "Not work" is an answer (the tracker learns from it); "Not sure" teaches nothing */
function doDismiss(sg,unsure){const undo=sg.ask&&!unsure?learn(log,mainSites(log,sg),'none'):()=>{};dismiss(log,sg.id);sugSplit=null;persist();showToast(unsure?'Skipped':'Dismissed',()=>{undo();log.restore(sg);persist();draw()});draw()}
/* the question card: which day, what time, what was on screen and what you did around it */
const SITE={'youtube.com':'YouTube','m.youtube.com':'YouTube','studio.youtube.com':'YouTube Studio','docs.google.com':'Google Docs','drive.google.com':'Google Drive','mail.google.com':'Gmail','calendar.google.com':'Google Calendar','google.com':'Google Search','google.co.uk':'Google Search','github.com':'GitHub','chatgpt.com':'ChatGPT','claude.ai':'Claude','x.com':'X','twitter.com':'X','instagram.com':'Instagram','tiktok.com':'TikTok','reddit.com':'Reddit','linkedin.com':'LinkedIn','en.wikipedia.org':'Wikipedia','canva.com':'Canva','notion.so':'Notion','netflix.com':'Netflix','supabase.com':'Supabase','Google Chrome':'Chrome','niuresabin-commits.github.io':'Daily Tracker'};
const siteName=l=>Object.prototype.hasOwnProperty.call(SITE,l)?SITE[l]:l;
function around(sg,nameOf){
  const sp=log.live('span').filter(s=>s.end>s.start).sort((a,b)=>a.start-b.start),N=20*60e3;
  let i=sp.length-1;while(i>=0&&sp[i].end>sg.start+60e3)i--;
  if(i>=0&&sg.start-sp[i].end<=N){const c=sp[i].cat;let t=0,at=sp[i].end;for(;i>=0&&sp[i].cat===c&&at-sp[i].end<=N;i--){t+=sp[i].end-sp[i].start;at=sp[i].start}return'Right after '+dur(t/36e5)+' of '+nameOf(c)+'.'}
  const nx=sp.find(s=>s.start>=sg.end-60e3);return nx&&nx.start-sg.end<=N?'Just before '+nameOf(nx.cat)+'.':'';
}
function askBody(sg,cs,nameOf,now){
  const tot=askParts(log,sg,now).reduce((a,[x,y])=>a+(y-x),0),sites=askSites(log,sg,now),named=sites.filter(x=>x.l!=='Google Chrome'),apps=(sg.note||'your research apps').split(' + ').map(siteName).join(' and ');
  const g=guess(log,sg,now),gc=cs.find(c=>c.id===g),order=gc?[gc,...cs.filter(c=>c!==gc)]:cs,ctx=around(sg,nameOf),min=ms=>Math.max(1,Math.round(ms/6e4))+' min';
  const head=[h('div',{class:'n'},'What was this?'),h('div',{style:'margin-top:4px'},dayWords(sg.start,now)+', '+sayRange(sg.start,sg.end)),
    h('div',{class:'sub'},dur(tot/36e5)+' in '+apps+(tot<(sg.end-sg.start)*.8?', on and off':'')+'.'+(ctx?' '+ctx:'')),
    named.length?h('div',{class:'sites'},sites.slice(0,4).map(x=>h('span',null,siteName(x.l)+' ',h('span',{class:'t'},min(x.ms)))),sites.length>4?h('span',{class:'t'},'+'+(sites.length-4)+' more'):null):null];
  if(sugSplit&&sugSplit.id===sg.id){
    const top=sites.slice(0,6),rest=sites.slice(6),pk=sugSplit.pick;
    const row=(l,name,ms)=>h('div',{class:'logrow'},h('span',{style:'min-width:0;overflow-wrap:anywhere'},name+' ',h('span',{class:'t'},min(ms))),h('select',{class:'pill','aria-label':'What '+name+' was',onchange:e=>{pk[l]=e.target.value}},h('option',{value:'none',selected:!pk[l]||pk[l]==='none'},'Not work'),cs.map(c=>h('option',{value:c.id,selected:pk[l]===c.id},c.n))));
    return h('div',{class:'goal'},head.slice(0,3),top.map(x=>row(x.l,siteName(x.l),x.ms)),rest.length?row('~','Everything else',rest.reduce((a,x)=>a+x.ms,0)):null,
      h('div',{class:'row',style:'margin-top:10px'},h('button',{class:'btn',onclick:()=>{const p=Object.assign({},pk);top.forEach(x=>{if(!p[x.l])p[x.l]='none'});doAcceptSplit(sg,p,rest)}},'Save'),h('button',{class:'link',onclick:()=>{sugSplit=null;draw()}},'Cancel')));
  }
  return h('div',{class:'goal'},head,g?h('div',{class:'sub',style:'color:#111'},'You usually say '+(gc?gc.n:'Not work')+'.'):null,
    h('div',{class:'chips',role:'group','aria-label':'What it was'},order.map(c=>h('button',{class:'chip'+(c===gc?' best':''),onclick:()=>doAccept(sg,false,{cat:c.id})},c.n))),
    h('div',{class:'row'},h('button',{class:'link',onclick:()=>doDismiss(sg)},'Not work'),h('button',{class:'link',onclick:()=>doDismiss(sg,true)},'Not sure'),
      sites.length>1?h('button',{class:'link',onclick:()=>{sugSplit={id:sg.id,pick:{}};sites.slice(0,6).forEach(x=>{const u=usual(log,x.l);sugSplit.pick[x.l]=u&&(u==='none'||cs.some(c=>c.id===u))?u:'none'});draw()}},'It was a mix'):null,
      h('button',{class:'link',onclick:()=>doAccept(sg,true)},'Change times')));
}
function doAcceptSplit(sg,pick,rest){const all=Object.assign({},pick);rest.forEach(x=>{all[x.l]=pick['~']||'none'});delete all['~'];doAccept(sg,false,{pick:all})}
function suggestBlock(now){
  const all=pending(log,now);if(!all.length)return null;const cs=cats(),nameOf=id=>(cs.find(c=>c.id===id)||{n:'Other'}).n;
  const asks=all.filter(x=>x.ask),list=all.filter(x=>!x.ask);
  const askCard=sg=>sg.id===sugEdit?timeEditor(Object.assign({},sg,{cat:currentCat()}),cs,nameOf,{okLabel:'Add',onCancel:()=>{sugEdit=null;draw()},onSave:v=>doAccept(sg,false,v)}):askBody(sg,cs,nameOf,now);
  const card=sg=>sg.id===sugEdit?timeEditor(sg,cs,nameOf,{okLabel:'Add',onCancel:()=>{sugEdit=null;draw()},onSave:v=>doAccept(sg,false,v)}):h('div',{class:'goal'},
    h('div',{class:'h'},h('span',{class:'n'},nameOf(sg.cat)),h('span',{class:'v'},dayWords(sg.start,now)+' · '+dur((sg.end-sg.start)/3600000))),
    h('div',{class:'sub'},sayRange(sg.start,sg.end)+' · '+(sg.src==='phone'?'from your phone':sg.src==='helper'?'from your Mac':'from your calendar')+(sg.note?' · '+sg.note:'')),
    h('div',{class:'row'},h('button',{class:'btn',onclick:()=>doAccept(sg,false)},'Add'),h('button',{class:'btn alt',onclick:()=>doAccept(sg,true)},'Change'),h('button',{class:'link',onclick:()=>doDismiss(sg)},'Dismiss')));
  const room=Math.max(0,3-Math.min(2,asks.length));
  return h('section',null,h('h2',{class:'lab'},'Found for you'),asks.slice(0,2).map(askCard),list.slice(0,room).map(card),
    (asks.length-Math.min(2,asks.length)+list.length-Math.min(room,list.length))>0?h('div',{class:'sub'},(asks.length-Math.min(2,asks.length)+list.length-Math.min(room,list.length))+' more waiting'):null);
}
const autoOn=()=>ui.get('auto')!=='0';
function announce(r,from){
  if(!r.ok)return showToast(r.error);
  if(r.added.length){const tot=r.added.reduce((a,x)=>a+(x.end-x.start),0);
    showToast('Added '+r.added.length+' block'+(r.added.length>1?'s':'')+' ('+dur(tot/3600000)+') from '+from,()=>{r.added.forEach(x=>{noteSkip(log,x);log.remove(x.id)});persist();draw()})}
  else showToast(r.made?r.made+' found. See Today.':'Nothing new.');
}
function importFile(file){
  if(!file)return;if(file.size>2e6)return showToast('That file is too big (over 2 MB)');
  const fr=new FileReader();fr.onload=()=>{const text=String(fr.result),helper=isHelperFile(text);
    const r=importICS(log,text,Date.now(),{auto:autoOn()});persist();announce(r,helper?'your Mac':'that file');draw()};fr.onerror=()=>showToast('Could not read that file');fr.readAsText(file)}
/* the Mac helper's file, remembered after you chose it once (see core/link.js) */
let linkState='none',linkBusy=false;
async function checkLink({withTap=false,force=false}={}){
  if(!linkSupported()||linkBusy||ui.get('link')!=='1')return;
  linkBusy=true;let changed=false;
  try{
    const r=await readLink({withTap});if(r.state!==linkState){linkState=r.state;changed=true}
    if(r.state==='ok'){
      ui.set('link-last',String(Date.now()));noteSeen(helperSeen(r.text)||r.mod);
      if(force||String(r.mod)!==ui.get('link-mod')){
        const res=importICS(log,r.text,Date.now(),{auto:autoOn()});ui.set('link-mod',String(r.mod));
        if(res.ok){persist();if(res.added.length||res.made||force)announce(res,'your Mac');changed=true}
      }
    }
  }catch(e){console.error(e)}finally{linkBusy=false}
  if(changed)draw();
}
/* when the Mac last recorded anything; saved in the log (at most every 9 minutes) so your phone knows too */
const SEEN='health:mac';
function noteSeen(at){const c=log.get(SEEN);if(at&&at<=Date.now()+60000&&(!c||at-c.at>9*60000)){log.put(ev('metric',{id:SEEN,name:'seen',at}));persist()}}
let awakeSince=Date.now(),lastBeat=Date.now(),lastCopy=null,copies=[];
function healthNow(now){
  const c=log.get(SEEN),sc=syncCfg()||{};
  return health({now,online:navigator.onLine!==false,mac:{seen:c&&c.at,here:ui.get('link')==='1'&&linkState==='ok',awake:now-awakeSince},sync:{on:!!sc.on,last:sc.last,err:sc.err},backup:lastCopy});
}
const healthWarn=now=>healthNow(now).warn.map(w=>h('div',{class:'warnbox',role:'status'},w.text));
const healthLine=now=>{const l=healthNow(now).line;return l.length?h('div',{class:'health'},l.join(' · ')):null};
/* one automatic copy a day, refreshed at most once an hour */
async function autoCopy(){
  const now=Date.now(),day=key(new Date(now));if(volatile||(lastCopy&&now-lastCopy<3600e3&&copies[0]&&copies[0].day===day))return;
  const at=await snapSave(log,day,now);copies=await snapList();if(at)lastCopy=at;else if(copies[0])lastCopy=copies[0].at;
}
async function useCopy(day){
  const back=bringBack(log,await snapGet(day)||[]);if(!back.length)return showToast('Nothing is missing. Everything in that copy is still here.');
  persist();showToast('Brought back '+back.length+(back.length===1?' record':' records'),()=>{back.forEach(e=>log.remove(e.id));persist();draw()});
}
/* arrive + leave from your phone become a visit; also after a sync, because the phone may have sent them to another browser */
/* the phone link opens in Safari, which keeps its own data: say clearly whether a signal can reach the app */
const inTab=()=>!(navigator.standalone===true||(window.matchMedia&&matchMedia('(display-mode: standalone)').matches)),isPhone=()=>/iPhone|iPad|Android/i.test(navigator.userAgent);
function phoneWarn(now){
  const c=syncCfg();if((c&&c.on&&!/signed out|passphrase again/i.test(c.err||''))||!inTab()||!isPhone()||!log.live('signal').some(s=>s.at>now-7*864e5))return null;
  return h('div',{class:'warnbox',role:'status'},'Your gym visit was saved, but only in this browser. Turn on sync here so it reaches your app. ',h('button',{class:'link',style:'color:inherit',onclick:()=>{tab='settings';draw();const i=root.querySelector('input[aria-label="Email"]');if(i)i.scrollIntoView({block:'center'})}},'Turn on sync'));
}
function halfCard(now){
  const v=halfVisits(log,now).pop();if(!v)return null;
  const go=m=>{const r=answerHalf(log,v,m);persist();if(!r.ok)showToast(r.error);else if(r.span)showToast('Added '+dur(m/60)+' at the '+v.place,()=>{log.remove(r.span.id);log.remove(v.id);persist();draw()});else showToast('OK, nothing added',()=>{log.remove(v.id);persist();draw()});draw()};
  return h('section',null,h('h2',{class:'lab'},'Found for you'),h('div',{class:'goal'},h('div',{class:'n'},'How long were you at the '+v.place+'?'),
    h('div',{class:'sub'},dayWords(v.at,now)+': your phone said you '+(v.known==='arrive'?'arrived at ':'left at ')+sayMs(v.at)+', but not when you '+(v.known==='arrive'?'left.':'arrived.')),
    h('div',{class:'chips',role:'group','aria-label':'How long'},[45,60,75,90,100,120].map(m=>h('button',{class:'chip',onclick:()=>go(m)},dur(m/60)))),
    h('div',{class:'row'},h('button',{class:'link',onclick:()=>go(0)},'I was not there'))));
}
function pairPhone(){
  const got=[],n=pairSignals(log,Date.now(),{auto:autoOn(),added:got});if(n)persist();
  if(got.length){const tot=got.reduce((a,x)=>a+(x.end-x.start),0);setTimeout(()=>showToast('Added '+dur(tot/3600000)+' from your phone ('+got[0].place+')',()=>{got.forEach(x=>log.remove(x.id));persist();draw()}),600)}
  return n;
}
async function connectLink(){
  const c=await chooseLink();if(!c.ok){if(!c.cancelled)showToast(c.error);return}
  let text;try{const f=await c.handle.getFile();if(f.size>2e6)return showToast('That file is too big');text=await f.text()}catch(e){return showToast('Could not read that file')}
  if(!isHelperFile(text))return showToast('That is not the Mac helper file. Look for coding.ics in the DailyTracker folder.');
  if(!await saveLink(c.handle))return showToast('This browser could not remember the file');
  ui.set('link','1');ui.set('link-mod','');linkState='ok';await checkLink({withTap:true,force:true});draw();
}
async function disconnectLink(){await forgetLink();ui.set('link','0');linkState='none';showToast('Disconnected. Nothing was deleted.');draw()}
function linkAsk(){
  if(ui.get('link')!=='1'||(linkState!=='ask'&&linkState!=='missing'&&linkState!=='denied'))return null;
  return h('section',null,linkState==='ask'?h('div',{class:'row'},h('button',{class:'btn alt',onclick:()=>checkLink({withTap:true})},'Update from your Mac'),h('span',{class:'sub'},'The browser needs one tap to read the helper file.')):
    h('div',{class:'sub'},linkState==='denied'?'The browser blocked the helper file. Connect it again in Settings.':'The helper file is missing. Is the helper running? You can also reconnect it in Settings.'));
}
function toggleVisit(goalId,day){
  const id='done:'+goalId+':'+day,cur=log.get(id);
  if(cur){log.remove(id);persist();showToast('Removed',()=>{log.restore(cur);persist();draw()});}
  else{log.put(ev('done',{id,goal:goalId,day}));persist();showToast('Marked')}
  draw()}
function deleteSpan(e){noteSkip(log,e);log.remove(e.id);persist();showToast('Deleted',()=>{log.restore(e);dropSkip(log,e);persist();draw()});draw()}

/* ---------- sync between your devices (off until you turn it on; the network code is loaded only then) ---------- */
let syncMod=null,syncBusy=false,syncMsg='',syncTimer=null,syncDirty=false;const sf={email:'',pw:'',p1:'',p2:''};
const syncCfg=()=>{try{const v=JSON.parse(ls.getItem('dt1-sync'));return v&&typeof v==='object'?v:null}catch(e){return null}};
const setSyncCfg=v=>{try{v?ls.setItem('dt1-sync',JSON.stringify(v)):ls.removeItem('dt1-sync')}catch(e){}};
const loadSync=async()=>syncMod||(syncMod=await import('./core/sync.js'));
const calmDraw=()=>{const a=document.activeElement;if(!(a&&a.matches('input,select')))draw()};
function syncSoon(){const c=syncCfg();if(!c||!c.on)return;syncDirty=true;clearTimeout(syncTimer);syncTimer=setTimeout(()=>syncNow(false),2000)}
async function syncToken(m,c){
  if(c.exp&&c.exp-60000>Date.now())return c.access;
  let s;try{s=await m.refresh(Object.assign({},m.SERVER,{refresh:c.refresh}))}
  catch(e){const n=syncCfg();if(n&&n.refresh!==c.refresh&&n.exp>Date.now())return n.access;throw e}      /* another open tab renewed the sign-in a moment earlier */
  setSyncCfg(Object.assign(syncCfg()||c,s));return s.access;
}
async function syncNow(manual){
  const c=syncCfg();if(!c||!c.on||syncBusy)return;syncBusy=true;clearTimeout(syncTimer);
  try{
    const m=await loadSync(),key=await vaultGet('sync-key');
    if(!key)throw new Error('This device needs the passphrase again: turn sync off and on.');
    const tr=m.restTransport(Object.assign({},m.SERVER,{token:await syncToken(m,c)}));
    syncDirty=false;const r=await m.syncOnce(log,tr,key,{cache:manual?null:c.seen||null,full:!!manual});
    if(holdPause(log,meta,Date.now()))r.pulled++;if(r.pulled)pairPhone();
    flush();setSyncCfg(Object.assign(syncCfg()||c,{last:Date.now(),err:'',seen:r.cache}));
    if(manual)showToast(r.pulled?'Synced · '+r.pulled+' new from your other devices':'Synced · up to date');
    if(r.pulled&&!manual)calmDraw();
  }catch(e){const msg=String(e&&e.message||e);const n=syncCfg();if(n)setSyncCfg(Object.assign(n,{err:msg}));if(manual)showToast(msg)}
  finally{syncBusy=false;if(syncDirty)syncSoon();if(tab==='settings')calmDraw()}
}
async function turnOnSync(create){
  const email=sf.email.trim();
  if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){syncMsg='Type your email.';return draw()}
  if(!sf.pw){syncMsg='Type your password.';return draw()}
  if(sf.p1.length<8){syncMsg='The passphrase needs at least 8 characters.';return draw()}
  if(sf.p1!==sf.p2){syncMsg='The two passphrases are not the same.';return draw()}
  if(syncBusy)return;syncBusy=true;syncMsg='Connecting… this takes a few seconds.';draw();
  let ok=false;
  try{
    const m=await loadSync();let s;
    if(create){const r=await m.signUp(Object.assign({},m.SERVER,{email,password:sf.pw}));
      if(!r.session){syncMsg='Account made. Open the email from Supabase to confirm it, then come back and press "Turn on sync".';return}s=r.session}
    else s=await m.signIn(Object.assign({},m.SERVER,{email,password:sf.pw}));
    const {key}=await m.connect(m.restTransport(Object.assign({},m.SERVER,{token:s.access})),sf.p1);
    if(!await vaultSet('sync-key',key))throw new Error('This browser could not keep the key (private window?).');
    setSyncCfg(Object.assign({on:true,email,last:0,err:''},s));sf.pw=sf.p1=sf.p2='';syncMsg='';ok=true;
  }catch(e){syncMsg=String(e&&e.message||e)}
  finally{syncBusy=false;draw()}
  if(ok)await syncNow(true);
}
async function turnOffSync(){
  if(!confirm('Turn sync off on this device? Nothing is deleted: this device keeps all its data, and so do your other devices.'))return;
  clearTimeout(syncTimer);await vaultDel('sync-key');setSyncCfg(null);showToast('Sync is off on this device');draw();
}
function gymSection(){
  const base=location.origin+location.pathname.replace(/[^/]*$/,'');
  const link=(label,q)=>{const u=base+'?s='+q;return h('div',{class:'logrow',style:'gap:8px'},h('div',{style:'flex:1;min-width:0'},h('div',{class:'n'},label),h('div',{class:'sub',style:'word-break:break-all;user-select:all'},u)),
    h('button',{class:'btn alt',onclick:()=>{try{navigator.clipboard.writeText(u).then(()=>showToast('Copied'),()=>showToast('Press and hold the link to copy it'))}catch(e){showToast('Press and hold the link to copy it')}}},'Copy'))};
  return h('section',null,h('h2',{class:'lab'},'Gym from your iPhone'),
    h('div',{class:'sub'},'Your iPhone can notice when you arrive at and leave the gym, and the gym time is then added by itself (with Undo). The links below contain no location: your phone decides when you were there, and this app never asks for location.'),
    h('div',{class:'sub',style:'margin-top:6px;color:#111'},(()=>{const l=log.live('signal').sort((a,b)=>b.at-a.at)[0];return l?'Last heard from your phone: '+(l.type==='arrive'?'arrived':'left')+' '+longDate(new Date(l.at))+' '+sayMs(l.at)+'.':'Nothing heard from your phone yet.'})()),
    link('When I arrive','arrive.gym'),link('When I leave','leave.gym'),
    h('div',{class:'sub',style:'margin-top:8px'},'In the Shortcuts app: Automation → + → Arrive (choose your gym) → Open URLs → paste the first link. Do the same with Leave and the second link. If the time does not appear here, iOS opened the link in Safari: turn on sync there too (Settings → Sync).'));
}
function syncSection(){
  const c=syncCfg(),lab=h('h2',{class:'lab'},'Sync between your devices');
  if(c&&c.on){
    const when=c.last?'Last synced '+(key(new Date(c.last))===key(new Date())?sayMs(c.last):longDate(new Date(c.last))+' '+sayMs(c.last))+'.':'Not synced yet.';
    return h('section',null,lab,h('div',{class:'sub'},'On for '+c.email+'. '+when+' Your data is scrambled on this device before it leaves; the server only sees noise.'),
      c.err?h('div',{class:'err',role:'status'},c.err):null,
      h('div',{class:'row',style:'margin-top:10px'},h('button',{class:'btn alt',disabled:syncBusy,onclick:()=>syncNow(true)},syncBusy?'Syncing…':'Sync now'),h('button',{class:'link',onclick:turnOffSync},'Turn off on this device')));
  }
  const field=(k,type,label,ac)=>{const i=h('input',{type,value:sf[k],'aria-label':label,placeholder:label,autocomplete:ac,autocapitalize:'off',spellcheck:'false',style:'width:100%;border:1px solid var(--line);border-radius:10px;padding:10px 12px;font-size:16px;margin-top:8px'});i.addEventListener('input',()=>{sf[k]=i.value});return i};
  return h('section',null,lab,
    h('div',{class:'sub'},'Keeps your phone and Mac in step. Sign in with the same email and password as your old tracker. Then choose a passphrase: everything is scrambled with it on this device before it leaves, and it never leaves. Use the same passphrase on every device and keep it somewhere safe: without it the synced copy cannot be read (your data on each device stays).'),
    field('email','email','Email','username'),field('pw','password','Password','current-password'),
    field('p1','password','Sync passphrase (at least 8 characters)','new-password'),field('p2','password','Passphrase again','new-password'),
    syncMsg?h('div',{class:syncBusy?'sub':'err',role:'status',style:'margin-top:8px'},syncMsg):null,
    h('div',{class:'row',style:'margin-top:10px'},h('button',{class:'btn',disabled:syncBusy,onclick:()=>turnOnSync(false)},'Turn on sync'),h('button',{class:'link',disabled:syncBusy,onclick:()=>turnOnSync(true)},'New here? Create an account')));
}

/* ---------- views ---------- */
function header(now,today,plan,st,cs){
  const cfg=getConfig(log);
  const sel=h('select',{class:'pill','aria-label':'Kind of day',onchange:ev=>change(()=>setMode(log,today,ev.target.value))},
    cfg.modes.map(m=>h('option',{value:m.id,selected:m.id===plan.mode.id},m.n)));
  const bits=[];
  bits.push('Streak '+st.current+(st.current===1?' day':' days')+(plan.floor.frozen?' (paused)':''));
  if(cs!=null)bits.push('Consistency '+cs);
  return h('div',null,h('div',{class:'top'},h('h1',{class:'date'},longDate(new Date(now))),sel),h('div',{class:'meta'},bits.join(' · ')));
}
function statusBlock(plan,st){
  const f=plan.floor;let big,sub;
  if(f.frozen){big=f.doneH>0?dur(f.doneH)+' today':'Nothing logged yet';sub='Streak held at '+st.current+' while you try the new tracker.';return h('div',null,h('div',{class:'status'},big),h('div',{class:'sub'},sub))}
  else if(f.paused&&f.doneH<=0){big=plan.mode.n+' day';sub='Nothing needed. Your streak is protected.'}
  else if(f.met){big='Day kept';sub=dur(f.doneH)+' logged'+(f.paused?'':' · minimum '+dur(f.needH))}
  else{big=dur(Math.max(0,f.needH-f.doneH))+' to keep the day';sub=dur(f.doneH)+' of '+dur(f.needH)+' minimum'+(st.atRisk?' · streak '+st.current+' at risk':'')}
  const pct=f.needH>0?Math.min(100,f.doneH/f.needH*100):f.met?100:0;
  return h('div',null,h('div',{class:'status'},big),h('div',{class:'sub'},sub),h('div',{class:'bar'},h('i',{style:'width:'+pct+'%'})));
}
let agoFor=null;
function agoPicker(kind,now,maxMin=720){
  const go=m=>{agoFor=null;if(kind==='start')startTimer(m);else{const r=T.finish(log,Date.now(),{endMs:Date.now()-m*60000});persist();reportFinish(r);draw()}};
  const inp=h('input',{type:'number',inputmode:'numeric',min:'0',max:String(Math.floor(Math.min(720,maxMin))),placeholder:'min','aria-label':'Minutes ago',style:'width:84px;border:1px solid var(--line);border-radius:8px;padding:8px;font-size:16px'});
  const custom=()=>{const m=parseFloat(inp.value);if(!(m>=0)||m>Math.min(720,maxMin))return showToast('Enter minutes between 0 and '+Math.floor(Math.min(720,maxMin)));go(m)};
  inp.addEventListener('keydown',e=>{if(e.key==='Enter')custom()});
  const quick=[5,10,15,30,45,60,90,120].filter(m=>m<=maxMin-1);
  return h('div',{class:'ago'},h('div',{class:'sub'},kind==='start'?'Started how long ago?':'Stopped how long ago?'),
    quick.length?h('div',{class:'chips',role:'group','aria-label':'Minutes ago'},quick.map(m=>h('button',{class:'chip',onclick:()=>go(m)},m<60?m+' min':dur(m/60)))):null,
    h('div',{class:'row'},inp,h('button',{class:'btn alt',onclick:custom},'OK'),h('button',{class:'link',onclick:()=>{agoFor=null;draw()}},'Cancel')));
}
function cancelTimer(){const old=T.current(log);if(!old)return;agoFor=null;askLong=false;T.discard(log);persist();showToast('Timer cancelled. Nothing was saved.',()=>{log.restore(old);persist();draw()});draw()}
/* the last thing you logged yourself (last 24 hours), so a mistake can be fixed right here */
function lastLogged(now){
  const own=log.live('span').filter(s=>(s.src==='timer'||s.src==='quick')&&s.end>s.start&&s.end>now-864e5&&s.end<=now+6e4).sort((a,b)=>b.end-a.end),l=own[0];if(!l)return null;
  const parts=l.src==='timer'&&l.rev===1?own.filter(s=>s.src==='timer'&&s.rev===1&&s.cat===l.cat&&s.ts===l.ts):[l];
  return{parts,id:l.id,cat:l.cat,start:Math.min(...parts.map(x=>x.start)),end:l.end,ms:parts.reduce((a,x)=>a+x.end-x.start,0)};
}
function lastRow(now,cs){
  const l=lastLogged(now);if(!l)return null;const names=catNames(log),nameOf=id=>names[id]||'Other';
  if(lastEdit===l.id&&l.parts.length===1)return h('div',{class:'last'},timeEditor(l.parts[0],cs,nameOf,{onCancel:()=>{lastEdit=null;draw()},onSave:v=>{const o=l.parts[0],old={cat:o.cat,start:o.start,end:o.end};log.edit(o.id,v);lastEdit=null;persist();showToast('Saved',()=>{log.edit(o.id,old);persist();draw()});draw()}}));
  return h('div',{class:'last'},h('div',{style:'min-width:0;overflow-wrap:anywhere'},'Last logged: '+nameOf(l.cat)+' '+dur(l.ms/36e5),h('div',{class:'sub'},dayWords(l.start,now)+', '+sayRange(l.start,l.end))),
    h('div',{class:'row',style:'gap:14px'},l.parts.length===1?h('button',{class:'link',onclick:()=>{lastEdit=l.id;draw()}},'Change'):null,
      h('button',{class:'link','aria-label':'Remove '+nameOf(l.cat)+' '+dur(l.ms/36e5),onclick:()=>{l.parts.forEach(x=>log.remove(x.id));persist();showToast('Removed '+dur(l.ms/36e5)+' of '+nameOf(l.cat),()=>{l.parts.forEach(x=>log.restore(x));persist();draw()});draw()}},'Remove')));
}
function timerBlock(now){
  const t=T.current(log),cs=cats(),sel=currentCat();
  const box=h('div',{class:'timer'});
  if(t){
    const cat=cs.find(c=>c.id===t.cat),run=T.running(log);
    const long=run&&T.elapsedSec(t,now)>2*3600;
    box.append(h('h2',{class:'lab'},(cat?cat.n:'Timer')+(run?'':' · paused')),long?h('div',{class:'sub',style:'margin-bottom:6px'},'Running a long time. Forgot to stop? Use “I stopped earlier”.'):'',h('div',{class:'clock',id:'clock','data-live':run?'1':''},clock(T.elapsedSec(t,now))),
      askLong&&run?h('div',{class:'ago'},h('div',null,dur(T.elapsedSec(t,now)/3600)+' of '+(cat?cat.n:'this')+'. Is that right?'),h('div',{class:'row',style:'margin-top:10px'},
        h('button',{class:'btn',onclick:()=>finishTimer(true)},'Yes, save it'),h('button',{class:'btn alt',onclick:()=>{askLong=false;agoFor='stop';draw()}},'I stopped earlier'),h('button',{class:'btn alt',onclick:cancelTimer},'Cancel timer'),h('button',{class:'link',onclick:()=>{askLong=false;draw()}},'Keep running'))):h('div',{class:'row',style:'margin-top:12px'},
        run?h('button',{class:'btn alt',onclick:()=>change(()=>T.pause(log))},'Pause'):h('button',{class:'btn alt',onclick:()=>change(()=>T.resume(log))},'Resume'),
        h('button',{class:'btn',onclick:()=>finishTimer()},'Finish'),
        h('button',{class:'link','aria-expanded':String(agoFor==='stop'),onclick:()=>{agoFor=agoFor==='stop'?null:'stop';draw()}},'I stopped earlier'),
        h('button',{class:'link',onclick:cancelTimer},'Cancel timer')),agoFor==='stop'?agoPicker('stop',now,T.elapsedSec(t,now)/60):'');
  }else{
    box.append(h('h2',{class:'lab'},'Timer'),
      h('div',{class:'chips',role:'group','aria-label':'Category'},cs.map(c=>h('button',{class:'chip','aria-pressed':String(c.id===sel),onclick:()=>{selCat=c.id;ui.set('cat',c.id);draw()}},c.n))),
      h('div',{class:'row'},h('button',{class:'btn',disabled:!sel,onclick:()=>startTimer(0)},'Start'),
        h('button',{class:'link','aria-expanded':String(agoFor==='start'),onclick:()=>{agoFor=agoFor==='start'?null:'start';draw()}},'Started earlier')),agoFor==='start'?agoPicker('start',now):'');
  }
  const inp=h('input',{type:'text',placeholder:'dev 2h · gym 1h yesterday',maxlength:'80','aria-label':'Quick add',autocomplete:'off',autocapitalize:'off',enterkeyhint:'done'});
  const go=()=>{if(quickAdd(inp.value))inp.value=''};
  inp.addEventListener('keydown',e=>{if(e.key==='Enter')go()});
  box.append(h('div',{class:'add'},inp,h('button',{class:'btn alt',onclick:go},'Add')),h('div',{class:'err',role:'status'},addMsg));
  if(!t){askLong=false;const r=lastRow(now,cs);if(r)box.append(r)}
  return box;
}
function goalRow(g,today){
  const time=g.kind==='time';
  const val=time?num1(g.done)+' / '+num1(g.target)+'h':num1(g.done)+' / '+num1(g.target)+' visits';
  const pct=g.target>0?Math.min(100,g.done/g.target*100):0;
  let note='';
  if(g.state==='off')note='Off this week';
  else if(g.state==='done')note='Done for the week';
  else if(g.state==='missed')note='Week over: '+val;
  else if(time)note=g.todayLeft>1e-6?'Today: '+dur(g.todayLeft)+' more'+(g.state==='behind'?' · behind':''):g.state==='behind'?(g.doneToday>0?'Done for today · behind for the week':'Behind for the week'):g.doneToday>0?'Done for today':'On pace';
  else note=g.doneToday>0?'Done today':g.mustToday?'Needs a visit today':g.state==='behind'?'Behind':'On pace';
  const kids=[h('div',{class:'h'},h('span',{class:'n'},g.n),h('span',{class:'v'},val)),h('div',{class:'bar'},h('i',{style:'width:'+pct+'%'})),h('div',{class:'sub'},note)];
  if(!time&&g.state!=='off')kids.push(h('button',{class:'link',onclick:()=>toggleVisit(g.id,today)},g.doneToday>0?'Undo today':'I went today'));
  return h('div',{class:'goal'},kids);
}
/* the end-of-day check: time your Mac added by itself is shown once ("Look right?") so a wrong guess costs one tap */
function reviewCard(today,now){
  const hr=new Date(now).getHours(),cand=[...(hr>=17?[today]:[]),addk(today,-1)];
  for(const day of cand){
    if(log.get('ack:'+day))continue;
    const sp=log.live('span').filter(x=>x.src==='helper'&&x.end>x.start&&key(new Date(x.start))===day).sort((a,b)=>a.start-b.start);
    if(!sp.length)continue;
    const names=catNames(log),tot=sp.reduce((a,x)=>a+(Math.min(x.end,now)-x.start),0)/36e5;
    return h('section',null,h('h2',{class:'lab'},'Check what your Mac added'),
      h('div',{class:'goal'},h('div',{class:'h'},h('span',{class:'n'},(day===today?'Today':'Yesterday')+' · '+dur(tot)),h('span',{class:'v'},sp.length+(sp.length>1?' blocks':' block'))),
        h('div',{class:'sub'},sp.slice(0,4).map(x=>(names[x.cat]||'Other')+' '+sayRange(x.start,x.end)).join(' · ')+(sp.length>4?' · …':'')),
        h('div',{class:'row'},h('button',{class:'btn',onclick:()=>{log.put(ev('metric',{id:'ack:'+day,name:'review',day,value:1}));persist();showToast('Thanks, noted',()=>{log.remove('ack:'+day);persist();draw()});draw()}},'Looks right'),
          h('button',{class:'btn alt',onclick:()=>{tab='log';draw();window.scrollTo(0,0)}},'Change something'))));
  }
  return null;
}
function todayView(now,today){
  const plan=planFor(log,today,now),st=streak(log,today,now),cs=consistency(log,today,now);
  const next=plan.focus.length?plan.goals.find(g=>g.id===plan.focus[0]):null;
  return h('div',null,header(now,today,plan,st,cs),statusBlock(plan,st),healthWarn(now),phoneWarn(now),
    next&&!plan.floor.paused?h('div',{class:'sub'},'Next: '+next.n+(next.kind==='time'?' · '+dur(next.todayLeft):'')):null,
    (()=>{const p=upcoming(log,now).find(p=>p.day<=addk(today,7));return p?h('button',{class:'soon',onclick:()=>{tab='plan';draw();window.scrollTo(0,0)}},'Coming up: '+p.n+' · '+planWhen(p,today)):null})(),
    (()=>{const n=noticedNow(today,now);return n.length?h('p',{class:'noticed'},n[0].text):null})(),
    reviewCard(today,now),
    linkAsk(),halfCard(now),suggestBlock(now),
    h('section',null,timerBlock(now)),
    h('section',null,h('h2',{class:'lab'},'This week'),plan.goals.map(g=>goalRow(g,today))),healthLine(now));
}
function weekView(now,today){
  const plan=planFor(log,today,now),days=plan.week,L=['M','T','W','T','F','S','S'];
  const by=secondsByDayArea(log,now),tot=days.map(d=>Object.values(by[d]||{}).reduce((x,y)=>x+y,0)/3600),sum=tot.reduce((x,y)=>x+y,0),max=Math.max(...tot,1);
  const full=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  return h('div',null,h('h1',{class:'date'},'This week'),
    h('div',{class:'status',style:'margin-top:14px'},dur(sum)),h('div',{class:'sub'},'logged since Monday'),
    h('div',{class:'wk big',role:'img','aria-label':'Hours per day: '+days.map((d,i)=>full[i]+' '+dur(tot[i])).join(', ')},tot.map((v,i)=>h('div',{class:days[i]>today?'fut':''},
      h('b',null,v>0?num1(v):''),h('div',{class:'col'},h('i',{style:'height:'+(v>0?Math.max(4,v/max*100):0)+'%'}))))),
    h('div',{class:'wkl'},days.map((d,i)=>h('span',{class:d===today?'today':''},L[i]))),
    h('section',{style:'margin-top:18px'},h('h2',{class:'lab'},'Goals'),plan.goals.map(g=>{
      const pct=g.target>0?Math.min(100,g.done/g.target*100):0;
      return h('div',{class:'goal'},h('div',{class:'h'},h('span',{class:'n'},g.n),h('span',{class:'v'},num1(g.done)+' / '+num1(g.target)+(g.kind==='time'?'h':' visits')+(g.state==='done'?' ✓':''))),h('div',{class:'bar'},h('i',{style:'width:'+pct+'%'})))})),
    (()=>{const n=noticed(log,today,now);return n.length?h('section',null,h('h2',{class:'lab'},'Noticed'),n.map(x=>h('p',{class:'sub',style:'margin:6px 0;color:#111'},x.text))):null})(),
    (()=>{const r=weeklyReview(log,today,now);return r?h('section',null,h('h2',{class:'lab'},'Last week'),h('p',{class:'sub',style:'margin:6px 0;color:#111'},r.line),
      r.goals.map(g=>h('div',{class:'logrow'},h('span',null,g.name),h('span',{class:'t'},num1(g.done)+' / '+num1(g.target)+(g.kind==='time'?'h':' visits')+(g.hit?' ✓':''))))):null})(),
    h('section',null,h('h2',{class:'lab'},'Kinds of day'),h('div',{class:'sub'},(()=>{const ms=getConfig(log).modes,odd=days.map((d,i)=>[d,plan.modeWeek[i]]).filter(x=>x[1]!=='normal');
      return odd.length?odd.map(([d,m])=>longDate(fk(d)).split(' ')[0]+': '+((ms.find(x=>x.id===m)||{n:m}).n)).join(' · '):'All normal days so far. Change today\'s kind of day at the top of Today.'})())));
}
let editId=null;
const dayName=(k,today)=>k===today?'Today':k===addk(today,-1)?'Yesterday':longDate(fk(k));
/* category + start/end on one line; used to fix a logged block and to adjust a suggestion. No pop-up dialogs. */
function timeEditor(x,cs,nameOf,{okLabel='Save',onSave,onCancel,extra=null}){
  const opts=cs.some(c=>c.id===x.cat)?cs:[...cs,{id:x.cat,n:nameOf(x.cat)}];
  const sel=h('select',{class:'pill','aria-label':'Category'},opts.map(c=>h('option',{value:c.id,selected:c.id===x.cat},c.n)));
  const tIn=(ms,l)=>h('input',{type:'time',value:hhmm(ms),'aria-label':l,style:'border:1px solid var(--line);border-radius:8px;padding:8px;font-size:16px'});
  const a=tIn(x.start,'Start time'),b=tIn(x.end,'End time');
  const save=()=>{
    const at=(base,v)=>{const m=/^(\d{1,2}):(\d{2})$/.exec(v||'');if(!m)return NaN;const d=new Date(base);d.setHours(+m[1],+m[2],0,0);return d.getTime()};
    const st=at(x.start,a.value);let en=at(x.start,b.value);if(en<=st)en+=864e5;      /* past midnight */
    if(!isFinite(st)||!isFinite(en))return showToast('Check the times');
    if(en-st>16*36e5)return showToast('A block can be at most 16 hours');
    if(en>Date.now()+60000)return showToast('That ends in the future');
    onSave({cat:sel.value,start:st,end:en})};
  return h('div',{class:'logrow edit'},h('div',{class:'row',style:'gap:8px;flex-wrap:wrap'},sel,a,h('span',{class:'t'},'to'),b),
    h('div',{class:'row',style:'gap:8px'},h('button',{class:'btn',onclick:save},okLabel),h('button',{class:'btn alt',onclick:onCancel},'Cancel'),extra));
}
function editRow(s,cs,nameOf){
  return timeEditor(s,cs,nameOf,{onCancel:()=>{editId=null;draw()},extra:h('button',{class:'link',onclick:()=>{editId=null;deleteSpan(s)}},'Delete'),
    onSave:v=>{const old=Object.assign({},s);if(v.start>s.start||v.end<s.end)noteSkip(log,s);log.edit(s.id,v);editId=null;persist();showToast('Saved',()=>{log.edit(s.id,{cat:old.cat,start:old.start,end:old.end});dropSkip(log,s);persist();draw()});draw()}});
}
let logDay=null,blocksOpen=false;
const svgEl=(tag,attrs,...kids)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const k in attrs||{})e.setAttribute(k,attrs[k]);kids.forEach(c=>c&&e.append(c));return e};
const dot=c=>h('i',{class:'dot',style:'background:'+c});
const shortDay=k=>longDate(fk(k)).split(' ').slice(0,1)[0].slice(0,3);
function heroCard(stack,prev,today,col,names){
  const tot=stack.reduce((a,d)=>a+d.total,0),ptot=prev.reduce((a,d)=>a+d.total,0),diff=tot-ptot;
  const sel=stack.find(d=>d.day===logDay)||(stack[stack.length-1].total>0?stack[stack.length-1]:[...stack].reverse().find(d=>d.total>0)||stack[stack.length-1]),max=Math.max(...stack.map(d=>d.total),1);
  const rows=Object.keys(sel.cats).map(c=>({c,h:sel.cats[c]})).filter(x=>x.h>0.0083).sort((a,b)=>b.h-a.h);
  const cols=stack.map(d=>{
    const segs=Object.keys(d.cats).filter(c=>d.cats[c]>0.0083).sort((a,b)=>d.cats[b]-d.cats[a]).map(c=>h('i',{style:'height:'+Math.max(3,d.cats[c]/max*100)+'%;background:'+(col[c]||'#9aa0a6')}));
    return h('button',{class:'dcol'+(d.day===sel.day?' on':''),'aria-pressed':String(d.day===sel.day),'aria-label':dayName(d.day,today)+', '+dur(d.total),onclick:()=>{logDay=d.day;draw()}},
      h('span',{class:'bars'},segs),h('span',{class:'dl'+(d.day===today?' today':'')},shortDay(d.day)))});
  return h('section',{class:'glass'},h('h2',{class:'lab'},'Last 7 days'),
    h('div',{class:'big'},dur(tot)),
    h('div',{class:'sub'},ptot>0&&Math.abs(diff)>=0.5?dur(Math.abs(diff))+(diff>0?' more':' less')+' than the week before':'logged'),
    h('div',{class:'stack',role:'group','aria-label':'Hours per day, tap a day for details'},cols),
    h('div',{class:'pick'},h('div',{class:'ph'},h('span',null,dayName(sel.day,today)),h('span',null,dur(sel.total))),
      rows.length?rows.slice(0,4).map(r=>h('div',{class:'pr'},dot(col[r.c]||'#9aa0a6'),h('span',null,names[r.c]||'Other'),h('span',{class:'t'},dur(r.h)))):h('div',{class:'sub'},'Nothing logged')));
}
function whereCard(stack,col,names){
  const list=catTotals(stack),max=Math.max(...list.map(x=>x.h),1e-9);if(!list.length)return null;
  return h('section',{class:'glass'},h('h2',{class:'lab'},'Where it went'),
    list.slice(0,8).map(x=>h('div',{class:'wrow'},h('div',{class:'wt'},h('span',{class:'wn'},dot(col[x.cat]||'#9aa0a6'),names[x.cat]||'Other'),h('span',{class:'t'},dur(x.h))),
      h('div',{class:'wbar'},h('i',{style:'width:'+Math.max(2,x.h/max*100)+'%;background:'+(col[x.cat]||'#9aa0a6')})))),
    list.length>8?h('div',{class:'sub'},'+ '+(list.length-8)+' more'):null);
}
function trendCard(tr,today){
  const pts=tr.filter(p=>p.has);if(pts.length<7)return null;
  const W=320,Hh=96,L=6,R=310,T=8,B=84,max=Math.max(...tr.map(p=>Math.max(p.h,p.avg)),1),x=i=>L+(R-L)*i/(tr.length-1),y=v=>B-(B-T)*v/max;
  const first=tr.findIndex(p=>p.has),line=tr.map((p,i)=>i<first?null:(x(i).toFixed(1)+','+y(p.avg).toFixed(1))).filter(Boolean),last=tr.length-1;
  const area='M'+line[0]+' L'+line.join(' L')+' L'+x(last).toFixed(1)+','+B+' L'+x(first).toFixed(1)+','+B+' Z';
  const cur=tr[last].avg,old=tr[0].has?tr[0].avg:null,d=old==null?null:cur-old;
  const svg=svgEl('svg',{viewBox:'0 0 '+W+' '+Hh,class:'trend',role:'img','aria-label':'Daily hours over four weeks with a 7-day average. Now '+dur(cur)+' a day on average.'},
    svgEl('defs',null,(()=>{const g=svgEl('linearGradient',{id:'tg',x1:'0',y1:'0',x2:'0',y2:'1'});g.append(svgEl('stop',{offset:'0','stop-color':'#257de0','stop-opacity':'.22'}),svgEl('stop',{offset:'1','stop-color':'#257de0','stop-opacity':'0'}));return g})()),
    ...tr.map((p,i)=>p.has&&p.h>0?svgEl('rect',{x:(x(i)-2).toFixed(1),y:y(p.h).toFixed(1),width:'4',height:Math.max(1,B-y(p.h)).toFixed(1),rx:'2',fill:'rgba(17,17,17,.10)'}):null),
    svgEl('path',{d:area,fill:'url(#tg)'}),svgEl('polyline',{points:line.join(' '),fill:'none',stroke:'#257de0','stroke-width':'2','stroke-linejoin':'round','stroke-linecap':'round'}),
    svgEl('line',{x1:L,x2:R,y1:B,y2:B,stroke:'rgba(17,17,17,.12)','stroke-width':'1'}),
    svgEl('circle',{cx:x(last).toFixed(1),cy:y(cur).toFixed(1),r:'4.5',fill:'#fff',stroke:'#257de0','stroke-width':'2'}));
  return h('section',{class:'glass'},h('h2',{class:'lab'},'Last 4 weeks'),h('div',{class:'big'},dur(cur)),
    h('div',{class:'sub'},'a day on average (last 7 days)'+(d!=null&&Math.abs(d)>=0.25?' · '+(d>0?'up ':'down ')+dur(Math.abs(d))+' from 4 weeks ago':'')),
    svg,h('div',{class:'axis'},h('span',null,longDate(fk(tr[first].day)).split(' ').slice(1).join(' ')),h('span',null,'Today')));
}
/* ---------- Plan tab: what is coming up, and when you are free ---------- */
let planMsg='',planEdit=null,planDay=null;
const mm=x=>{const q=((x%1440)+1440)%1440,p=n=>(n<10?'0':'')+n;return p(Math.floor(q/60))+':'+p(q%60)};
const shortDate=k=>longDate(fk(k)).replace(/^(\w{3})\w*/,'$1');
const planWhen=(p,today)=>{const d=k=>k===today?'Today':k===addk(today,1)?'Tomorrow':shortDate(k);return d(p.day)+(p.to>p.day?' to '+d(p.to):'')+(p.from==null?'':' · '+say(p.from)+(p.open?'':' – '+say(p.till)))};
const inDays=(p,today)=>{const n=Math.round((fk(p.day)-fk(today))/864e5);return n<0?'now':n===0?'today':n===1?'tomorrow':n<14?'in '+n+' days':'in '+Math.round(n/7)+' weeks'};
function addPlanText(text){
  const r=parsePlan(text,Date.now());if(!r.ok){planMsg=r.error;draw();return false}
  const c=clashes(log,r.plan)[0],e=addPlan(log,r.plan);planMsg='';persist();
  showToast('Added '+e.n+' · '+planWhen(e,key(new Date()))+(c?'. Same time as '+c.n+'.':''),()=>{log.remove(e.id);persist();draw()});return true}
function removePlan(p){keepPast(log,p,key(new Date()));log.remove(p.id);planEdit=null;persist();showToast('Removed '+p.n,()=>{log.restore(p);persist();draw()})}
function planEditor(p,today){
  const d=planEdit.v,st='border:1px solid var(--line);border-radius:8px;padding:8px;font-size:16px;max-width:100%;min-width:0;background:#fff';
  const f=(k,type,label)=>h('label',{class:'pf'},h('span',{class:'t'},label),(()=>{const i=h('input',{type,value:d[k],'aria-label':label,style:st,maxlength:type==='text'?'60':null});i.addEventListener('input',()=>{d[k]=i.value});return i})());
  const save=()=>{
    const n=d.n.trim(),T=v=>{const m=/^(\d\d):(\d\d)/.exec(v);return m?+m[1]*60+ +m[2]:null};let from=T(d.a),till=T(d.b);const day=d.day,to=d.to&&d.to>day?d.to:day;
    if(!n)return showToast('It needs a name');if(!/^\d{4}-\d\d-\d\d$/.test(day)||day<addk(today,-60)||day>addk(today,800)||to<today)return showToast('Check the dates');if(to>addk(day,60))return showToast('That is longer than two months');
    if(from==null&&till!=null)return showToast('Add a start time too');const open=from!=null&&till==null;if(open)till=from+120;else if(from!=null&&till<=from)till+=1440;if(from!=null&&till-from>1080)return showToast('That is more than 18 hours');
    const old=Object.assign({},p);keepPast(log,p,today);log.edit(p.id,{n,day,to,from,till:from==null?null:till,open,off:d.off});planEdit=null;persist();
    showToast('Saved',()=>{const {id,kind,ts,rev,...was}=old;log.edit(p.id,was);persist();draw()})};
  return h('div',{class:'logrow edit'},f('n','text','Name'),h('div',{class:'row'},f('day','date','Date'),f('to','date','Last day')),h('div',{class:'row'},f('a','time','Starts'),f('b','time','Ends')),
    h('button',{class:'btn alt',style:'text-align:left;font-size:15px','aria-pressed':String(d.off),onclick:()=>{d.off=!d.off;draw()}},d.off?'✓ Days off: nothing expected, streak protected':'Make these days off (protects your streak)'),
    h('div',{class:'row'},h('button',{class:'btn',onclick:save},'Save'),h('button',{class:'link',onclick:()=>{planEdit=null;draw()}},'Cancel'),h('button',{class:'link',onclick:()=>removePlan(p)},'Remove')));
}
function freeCard(now,today){
  const o=outlook(log,today,now,7),rh=rhythm(log,today,now,28),pick=o.days.find(d=>d.day===planDay)||o.days[0],hrs=Array.from({length:24-DAY_FROM},(_,i)=>i+DAY_FROM),t=x=>say(x*60);
  const tell=d=>{const tm=d.plans.filter(p=>p.from!=null),bits=d.plans.map(p=>p.n+(p.from==null?'':p.day<d.day&&p.to<d.day?' (until '+say(p.till)+')':' '+say(p.from)));
    return h('div',{class:'pick'},h('div',{class:'ph'},h('span',null,d.day===today?'Today':longDate(fk(d.day)))),
      h('div',{class:'sub'},d.off?'Day off.':d.free.length?'Free '+d.free.map(([a,b])=>t(a)+' – '+t(b)).join(' and ')+'.':d.day===today&&new Date(now).getHours()>=21?'The day is nearly over.':tm.length?'Busy: plans and your usual work fill the day.':'Usually a full work day.'),
      bits.length?h('div',{class:'sub',style:'color:#111'},bits.join(' · ')):null)};
  return h('section',{class:'glass'},h('h2',{class:'lab'},'When you are free'),
    o.part?h('div',{class:'big'},o.part):h('div',{class:'big'},'Next 7 days'),
    h('div',{class:'sub'},o.part?'are usually your free time'+(rh?' · you are busiest around '+t(rh.pk):'')+'.':'After a week of logging, this also shows when you usually work.'),
    h('div',{class:'heat'},o.days.map(d=>h('button',{class:'hr hb'+(d===pick?' on':''),'aria-pressed':String(d===pick),'aria-label':longDate(fk(d.day))+': '+(d.off?'day off':d.free.length?'free '+d.free.map(([a,b])=>t(a)+' to '+t(b)).join(' and '):'busy')+(d.plans.length?'. '+d.plans.map(p=>p.n).join(', '):''),onclick:()=>{planDay=d.day;draw()}},
      h('span',{class:'hl'+(d.day===today?' today':'')},shortDay(d.day)),h('span',{class:'cells wide'},hrs.map(x=>h('i',{style:d.plan[x]>0?'background:#f47230':d.use[x]>=.15?'background:rgba(37,125,224,'+(.1+.75*d.use[x]).toFixed(2)+')':''}))))),
      h('div',{class:'hr'},h('span',{class:'hl'}),h('div',{class:'hax wide'},[8,12,16,20].map(x=>h('span',{style:'grid-column:'+(x-DAY_FROM+1)},x%12+0===0?'12 pm':x%12+(x<12?' am':' pm'))))),
      h('div',{class:'key'},h('span',null,dot('#f47230'),'Plans'),o.known?h('span',null,dot('#7db1ec'),'You usually work'):null,h('span',null,dot('#e3e3e6'),'Free'))),
    tell(pick));
}
function planView(now,today){
  const list=upcoming(log,now),inp=h('input',{type:'text',maxlength:'120',placeholder:'party sat 8pm','aria-label':'Add a plan',autocomplete:'off',enterkeyhint:'done'});
  const add=()=>{if(addPlanText(inp.value)){const i=root.querySelector('input[aria-label="Add a plan"]');if(i)i.value=''}};inp.addEventListener('keydown',e=>{if(e.key==='Enter')add()});
  return h('div',{class:'dash'},h('h1',{class:'date'},'Plan'),
    h('div',{class:'add'},inp,h('button',{class:'btn',onclick:add},'Add')),planMsg?h('div',{class:'err',role:'status'},planMsg):h('div',{class:'sub',style:'margin-top:6px'},'Also works: holiday 27 dec to 2 jan · exam 14 jan 10am-12'),
    freeCard(now,today),
    h('section',{class:'glass'},h('h2',{class:'lab'},'Coming up'),list.length?list.map(p=>planEdit&&planEdit.id===p.id?planEditor(p,today):h('button',{class:'logrow tap','aria-label':'Change '+p.n,onclick:()=>{planEdit={id:p.id,v:{n:p.n,day:p.day,to:p.to,a:p.from==null?'':mm(p.from),b:p.from==null||p.open?'':mm(p.till),off:!!p.off}};draw()}},
      h('span',{style:'min-width:0;overflow-wrap:anywhere'},h('span',{class:'n'},p.n),h('br'),h('span',{class:'t'},planWhen(p,today)+(p.off?' · days off':''))),h('span',{class:'t',style:'white-space:nowrap'},inDays(p,today)))):h('div',{class:'empty'},'Nothing planned yet.')));
}
function rhythmCard(grid,rh,today){
  if(!rh)return null;const pk=rh.pk,t=n=>say(n*60);
  return h('section',{class:'glass'},h('h2',{class:'lab'},'When you work'),h('div',{class:'big'},t(pk)),
    h('div',{class:'sub'},'is your busiest hour · you worked in it on '+rh.daysActive+' of the last '+rh.n+' days'),
    rh.hi-rh.lo>=2?h('div',{class:'sub'},'Most of your time falls between '+t(rh.lo)+' and '+t(rh.hi)+'.'):null,
    h('div',{class:'heat',role:'img','aria-label':'Which hours of the day you worked, last 7 days. Busiest hour over four weeks: '+t(pk)+'.'},
      grid.map(r=>h('div',{class:'hr'},h('span',{class:'hl'+(r.day===today?' today':'')},shortDay(r.day)),h('div',{class:'cells'},r.min.map(m=>h('i',{style:m>0?'background:rgba(37,125,224,'+(0.14+0.8*Math.min(1,m/60)).toFixed(2)+')':''})))))),
    h('div',{class:'hr'},h('span',{class:'hl'}),h('div',{class:'hax'},['12 am','6 am','12 pm','6 pm'].map((t,i)=>h('span',{style:'grid-column:'+(i*6+1)},t)))));
}
function logView(now,today){
  const names=catNames(log),nameOf=id=>names[id]||'Other',cs=cats();
  const since=fk(addk(today,-6)).getTime();
  const spans=log.live('span').filter(s=>s.start>=since&&s.end>s.start&&s.start<=now).sort((a,b)=>b.start-a.start).slice(0,80);
  const file=h('input',{type:'file',accept:'.ics,text/calendar',style:'display:none',onchange:e=>{importFile(e.target.files[0]);e.target.value=''}});
  const days=[];spans.forEach(s=>{const k=key(new Date(s.start));let d=days[days.length-1];if(!d||d.k!==k)days.push(d={k,list:[],tot:0});d.list.push(s);d.tot+=Math.min(s.end,now)-s.start});
  const s14=dayStack(log,today,now,14),stack=s14.slice(7),prev=s14.slice(0,7);
  const used=new Set();s14.forEach(d=>Object.keys(d.cats).forEach(c=>used.add(c)));
  const col=colorMap(cs,[...used]),any=stack.some(d=>d.total>0);
  const blocks=h('details',{class:'blocks',open:blocksOpen||!!editId,ontoggle:e=>{blocksOpen=e.target.open}},h('summary',null,'Edit blocks',h('span',{class:'t'},' · tap one to change it')),
    days.length?days.map(d=>h('section',null,h('h2',{class:'lab day'},h('span',null,dayName(d.k,today)),h('span',null,dur(d.tot/36e5))),
      d.list.map(s=>s.id===editId?editRow(s,cs,nameOf):h('button',{class:'logrow tap','aria-label':'Change '+nameOf(s.cat)+' '+sayMs(s.start),onclick:()=>{editId=s.id;draw()}},
        h('span',null,dot(col[s.cat]||'#9aa0a6'),h('span',{class:'n'},nameOf(s.cat)),s.src==='helper'?h('span',{class:'t'},' · from your Mac'):s.src==='phone'?h('span',{class:'t'},' · from your phone'):null),
        h('span',{class:'t'},sayRange(s.start,Math.min(s.end,now))+' · '+dur((Math.min(s.end,now)-s.start)/36e5)))))):h('div',{class:'empty'},'Nothing logged in the last 7 days.'));
  return h('div',{class:'dash'},h('h1',{class:'date'},'Log'),
    any?[heroCard(stack,prev,today,col,names),whereCard(stack,col,names),trendCard(trend(log,today,now,28),today),rhythmCard(hourGrid(log,today,now,7),rhythm(log,today,now,28),today)]
       :h('section',{class:'glass'},h('div',{class:'big'},'Nothing yet'),h('div',{class:'sub'},'Start the timer or type something like "dev 2h" on Today. Charts appear here.')),
    h('section',{class:'glass'},blocks),
    h('div',{class:'row',style:'margin-top:14px'},file,h('button',{class:'link',onclick:()=>file.click()},'Find time in a calendar file (.ics)')));
}
function numInput(val,{min=0,max=100,step=.5,label,onchange}){
  const i=h('input',{type:'number',inputmode:'decimal',min:String(min),max:String(max),step:String(step),value:String(val),'aria-label':label,style:'width:84px;border:1px solid var(--line);border-radius:8px;padding:8px;font-size:16px'});
  i.addEventListener('change',()=>{const v=parseFloat(i.value);if(!(v>=min&&v<=max)){i.value=String(val);showToast('Enter a number from '+min+' to '+max);return}onchange(v)});return i}
function macSection(){
  const lab=h('h2',{class:'lab'},'Mac helper');
  if(!linkSupported())return h('section',null,lab,h('div',{class:'sub'},'Automatic reading works in Chrome on a computer. Here you can still pick the helper file by hand (Log tab).'));
  const on=ui.get('link')==='1',last=+ui.get('link-last')||0;
  const status={ok:last?'Last checked '+sayMs(last)+'.':'',ask:'The browser needs one tap to read it again: use "Check now".',denied:'The browser blocked the file. Disconnect and connect it again.',missing:'The file is missing. Is the helper running?',big:'That file is too big.',none:''}[linkState]||'';
  return h('section',null,lab,
    h('div',{class:'sub'},on?'Connected to one file. The app reads only that file, only while it is open, and adds only time that nothing you logged already covers. '+status
      :'Connect the helper\'s file once (DailyTracker folder, coding.ics) and your computer time arrives here by itself. Nothing else on your computer is opened.'),
    on?h('div',{class:'sub',style:'margin-top:6px'},'For Chrome it can also note website names (like youtube.com, never the page and never Incognito) so "What was this?" is easy to answer. They stay on your Mac for 3 days, except the ones in a question.'):null,
    on?h('div',{class:'logrow'},h('span',null,'Add what it finds automatically'),h('button',{class:'btn alt','aria-label':'Add what it finds automatically','aria-pressed':String(autoOn()),onclick:()=>{ui.set('auto',autoOn()?'0':'1');draw()}},autoOn()?'On':'Off')):null,
    h('div',{class:'row',style:'margin-top:10px'},on?[h('button',{class:'btn alt',onclick:()=>checkLink({withTap:true,force:true})},'Check now'),h('button',{class:'link',onclick:disconnectLink},'Disconnect')]:h('button',{class:'btn alt',onclick:connectLink},'Connect helper file')));
}
function settingsView(){
  const cfg=getConfig(log),cs=cats();
  const saveGoal=(id,v)=>change(()=>setConfig(log,Object.assign({},cfg,{goals:cfg.goals.map(g=>g.id===id?Object.assign({},g,{weekly:v}):g)})));
  const saveFloor=(id,v)=>change(()=>setConfig(log,Object.assign({},cfg,{modes:cfg.modes.map(m=>m.id===id?Object.assign({},m,{floorH:v}):m)})));
  const saveCat=(id,patch)=>{const r=setCats(log,cs.map(c=>c.id===id?Object.assign({},c,patch):c));if(!r.ok)showToast(r.error);persist();draw()};
  const newName=h('input',{type:'text',maxlength:'30',placeholder:'New category','aria-label':'New category name',style:'min-width:0;border:1px solid var(--line);border-radius:10px;padding:10px 12px;font-size:16px'});
  const newArea=h('select',{class:'pill','aria-label':'Area for the new category'},AREAS.map(a=>h('option',{value:a.id},a.n)));
  const addCat=()=>{const n=newName.value.trim();if(!n)return showToast('Type a name first');const r=setCats(log,[...cs,{id:newCatId(log),n,area:newArea.value}]);if(!r.ok)return showToast(r.error);persist();draw()};
  const fileIn=h('input',{type:'file',accept:'.json,application/json',style:'display:none',onchange:e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size>30e6)return showToast('That file is too big');const fr=new FileReader();fr.onload=()=>{const r=restoreBackup(log,String(fr.result));persist();showToast(r.ok?'Restored '+r.added+' new records'+(r.skipped?' ('+r.skipped+' skipped)':''):r.error);draw()};fr.onerror=()=>showToast('Could not read that file');fr.readAsText(f)}});
  const download=()=>{flush();const d=key(new Date()),blob=new Blob([makeBackup(log)],{type:'application/json'}),a=h('a',{href:URL.createObjectURL(blob),download:'daily-tracker-backup-'+d+'.json'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);showToast('Backup downloaded')};
  return h('div',null,h('h1',{class:'date'},'Settings'),
    h('section',null,h('h2',{class:'lab'},'Weekly goals (a normal week)'),cfg.goals.map(g=>h('div',{class:'logrow'},h('span',null,g.n),h('span',{class:'row'},numInput(g.weekly,{label:g.n+' per week',onchange:v=>saveGoal(g.id,v)}),h('span',{class:'t'},g.kind==='time'?'hours':'visits'))))),
    h('section',null,h('h2',{class:'lab'},'Daily minimum by kind of day (hours)'),cfg.modes.filter(m=>!m.paused).map(m=>h('div',{class:'logrow'},h('span',null,m.n),h('span',{class:'row'},numInput(m.floorH,{max:12,step:.25,label:m.n+' minimum hours',onchange:v=>saveFloor(m.id,v)}),h('span',{class:'t'},'hours'))))),
    h('section',null,h('h2',{class:'lab'},'Categories'),cs.map(c=>{
      const nm=h('input',{type:'text',maxlength:'30',value:c.n,'aria-label':'Name of '+c.n,style:'flex:1;min-width:0;border:1px solid var(--line);border-radius:8px;padding:8px;font-size:16px'});
      nm.addEventListener('change',()=>{const v=nm.value.trim();if(!v){nm.value=c.n;return showToast('A category needs a name')}saveCat(c.id,{n:v})});
      const ar=h('select',{class:'pill','aria-label':'Area of '+c.n,onchange:e=>saveCat(c.id,{area:e.target.value})},AREAS.map(a=>h('option',{value:a.id,selected:a.id===c.area},a.n)));
      return h('div',{class:'logrow',style:'gap:8px'},nm,ar,cs.length>1?h('button',{class:'link',onclick:()=>{const r=setCats(log,cs.filter(x=>x.id!==c.id));if(!r.ok)return showToast(r.error);persist();showToast('Hidden. Your past time keeps its meaning.',()=>{setCats(log,cs);persist();draw()});draw()}},'Hide'):null)}),
      h('div',{class:'add cat'},newName,newArea,h('button',{class:'btn alt',onclick:addCat},'Add'))),
    syncSection(),
    macSection(),
    gymSection(),
    h('section',null,h('h2',{class:'lab'},'Streak'),isPaused(meta,log)?h('div',null,h('div',{class:'sub'},'Paused at '+streak(log,key(new Date()),Date.now()).current+' days while you try the new tracker. It neither counts nor breaks. When you are ready, start counting from today.'),
      h('div',{class:'row',style:'margin-top:10px'},h('button',{class:'btn alt',onclick:()=>{if(!confirm('Start counting your streak from today? Days from today on count again, and a missed day will reset it.'))return;const m=resumeStreak(ls,log,meta);if(m){persist();meta=m;showToast('Streak counting from today')}else showToast('Could not save that');draw()}},'Start counting from today'))):h('div',{class:'sub'},'Counting normally. A missed day resets it; rest and sick days never do.')),
    h('section',null,h('h2',{class:'lab'},'Your data'),h('div',{class:'sub'},'Everything stays on this device. A backup is one file you keep; restoring it only adds, it never erases newer work.'),
      h('div',{class:'row',style:'margin-top:10px'},fileIn,h('button',{class:'btn alt',onclick:download},'Download backup'),h('button',{class:'btn alt',onclick:()=>fileIn.click()},'Restore backup')),
      h('div',{class:'sub',style:'margin-top:14px'},copies.length?'Automatic copies: one a day, the last 14 days, kept on this device. "Bring back" adds what has gone missing since then and changes nothing else.':'An automatic copy is made every day once you have logged something.'),
      copies.length?h('details',{class:'blocks'},h('summary',null,copies.length+(copies.length===1?' copy':' copies')+' · newest '+ago(copies[0].at,Date.now())),copies.map(c=>h('div',{class:'logrow'},h('span',null,longDate(fk(c.day))+' ',h('span',{class:'t'},c.n+' blocks')),h('button',{class:'link','aria-label':'Bring back from '+longDate(fk(c.day)),onclick:()=>useCopy(c.day)},'Bring back')))):null));
}
function draw(){
  const now=Date.now(),today=key(new Date(now));
  if(holdPause(log,meta,now))persist();
  const body=tab==='week'?weekView(now,today):tab==='plan'?planView(now,today):tab==='log'?logView(now,today):tab==='settings'?settingsView():todayView(now,today);
  const tabs=h('nav',{class:'tabs','aria-label':'Sections'},['today','week','plan','log','settings'].map(t=>h('button',{'aria-current':t===tab?'page':null,onclick:()=>{tab=t;draw();window.scrollTo(0,0)}},t[0].toUpperCase()+t.slice(1))));
  const ae=document.activeElement,hadFocus=ae&&ae.tagName==='INPUT'&&root.contains(ae),keepVal=hadFocus?ae.value:null,keepName=hadFocus?ae.getAttribute('aria-label'):null;
  root.replaceChildren(...[h('main',null,(saveFailed||volatile)?h('div',{class:'err',role:'alert',style:'margin:0 0 12px;font-size:15px'},volatile?'This browser will not let the app save (private window?). What you log lasts only until you close this page.':'This device cannot save right now (storage full or blocked). Recent changes may be lost when you close the page.'):null,body),tabs,toast?h('div',{class:'toast',role:'status'},toast.text,toast.undo?h('button',{onclick:()=>{const u=toast.undo;toast=null;u()}},'Undo'):null):null].filter(Boolean));
  if(hadFocus){const i=[...root.querySelectorAll('input')].find(x=>x.getAttribute('aria-label')===keepName);if(i&&i.type!=='file'){i.value=keepVal;i.focus()}}
}
function tick(){const c=document.getElementById('clock');if(c&&c.dataset.live){const t=T.current(log);if(t)c.textContent=clock(T.elapsedSec(t,Date.now()))}}

/* ---------- start ---------- */
try{
  let had=false;try{had=Array.isArray(JSON.parse(ls.getItem(K.events)))}catch(e){}
  const r=firstRun(ls);log=r.log;meta=r.meta;
  if(ensureCats(log))persist();
  const sig=parseSignal(location.search);if(sig){recordSignal(log,sig);setTimeout(()=>{if(!toast)showToast((sig.type==='arrive'?'Arrived at':'Left')+' the '+sig.place+' at '+sayMs(Date.now())+'. Saved.')},900);try{history.replaceState(null,'',location.pathname)}catch(e){}persist()}
  pairPhone();
  window.__dt={get log(){return log},draw,flush,startTimer,quickAdd,checkLink,syncNow,autoCopy,addPlanText};
  checkLink();
  syncNow(false);
  draw();
  /* the saved data is gone or unreadable but an automatic copy exists: use it, then make today's copy */
  (async()=>{
    if(!had){const l=await snapList(),old=l.length?await snapGet(l[0].day):null;if(old){const n=log.merge(old);if(n){persist();showToast('Your data was missing here. Restored it from the copy of '+longDate(fk(l[0].day))+'.')}}}
    await autoCopy();draw();
  })();
  try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{})}catch(e){}      /* ask the browser not to clear this app's data when space is low */
  setInterval(()=>{const n=Date.now();if(n-lastBeat>5*60000)awakeSince=n;lastBeat=n;autoCopy()},60000);
  setInterval(tick,1000);
  setInterval(()=>{if(document.visibilityState==='visible'&&!document.activeElement.matches('input'))draw()},30000);
  setInterval(()=>checkLink(),120000);      /* also in the background, so your phone hears from the Mac while you work in other apps */
  /* while the app is open, check for news from your other devices every 20 s (one tiny request when nothing changed) */
  setInterval(()=>{if(document.visibilityState==='visible')syncNow(false)},20000);
  window.addEventListener('online',()=>syncNow(false));
  /* another tab saved something: merge it in, never replace */
  window.addEventListener('storage',e=>{if(e.key===K.events){log.merge(loadLog(ls));draw()}});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){flush();if(syncDirty)syncNow(false)}else{log.merge(loadLog(ls));draw();checkLink();syncNow(false)}});
  window.addEventListener('pagehide',flush);
  if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('sw.js',{scope:'./'}).catch(()=>{});
}catch(e){root.textContent='Something went wrong while opening your data. Nothing was changed.';console.error(e)}
