import {firstRun,loadLog,saveLog,K} from './core/store.js';
import {ensureCats} from './core/cats.js';
import {getConfig,setMode,dayMode} from './core/config.js';
import {planFor} from './core/plan.js';
import {streak,consistency} from './core/streak.js';
import {key,fk,addk,weekDays,secondsByDayArea} from './core/derive.js';
import * as T from './core/timer.js';
import {parseQuick,catsFromLog} from './core/quickadd.js';
import {ev} from './core/events.js';
import {clock,dur,num1,longDate,hhmm} from './core/format.js';
import {noticed,weeklyReview} from './core/insights.js';
import {pending,accept,dismiss,importICS,parseSignal,recordSignal,pairSignals} from './core/ingest.js';

const root=document.getElementById('app');
/* if this browser blocks storage (private mode), work in memory for this visit and say so */
let volatile=false;
const ls=(()=>{try{const t=window.localStorage;t.getItem('dt1-probe');return t}catch(e){volatile=true;const m=new Map();return{getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,String(v))},removeItem:k=>{m.delete(k)},key:i=>[...m.keys()][i]||null,get length(){return m.size}}}})();
let saveFailed=false;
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

function persist(){clearTimeout(saveTimer);saveTimer=setTimeout(flush,250)}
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
  const last=ui.get('cat');if(last&&cs.some(c=>c.id===last))return last;return cs.length?cs[0].id:null}
function startTimer(agoMin){const c=currentCat();if(!c)return;const r=T.start(log,c,Date.now(),{agoMin});if(!r.ok)showToast(r.error);else{ui.set('cat',c);persist();draw()}}
function finishTimer(){const r=T.finish(log,Date.now());persist();reportFinish(r);draw()}
function reportFinish(r){if(!r.ok)return showToast(r.error);if(!r.spans.length)return showToast('Too short to save');const ids=r.spans.map(s=>s.id);showToast('Saved '+dur(r.seconds/3600),()=>{ids.forEach(i=>log.remove(i));persist();draw()})}
function quickAdd(text){
  const r=parseQuick(text,Date.now(),cats());
  if(!r.ok){addMsg=r.error;draw();return false}
  const s=ev('span',{cat:r.cat,start:r.start,end:r.end,src:'quick'});log.add(s);addMsg='';persist();
  showToast('Added '+dur(r.minutes/60)+' · '+r.catName+(r.approx?' (time of day guessed)':''),()=>{log.remove(s.id);persist();draw()});draw();return true}
function doAccept(sg,adjust){
  let o={};
  if(adjust){const v=prompt('How many minutes was it?',String(Math.round((sg.end-sg.start)/60000)));if(v==null)return;const m=parseFloat(v);if(!(m>=1)||m>960)return showToast('Enter minutes between 1 and 960');o={end:sg.start+Math.round(m*60000)}}
  const r=accept(log,sg.id,o);persist();
  if(r.ok){const orig=sg;showToast('Added '+dur((r.span.end-r.span.start)/3600000),()=>{log.remove(r.span.id);log.restore(orig);persist();draw()})}else showToast(r.error);draw()}
function doDismiss(sg){dismiss(log,sg.id);persist();showToast('Dismissed',()=>{log.restore(sg);persist();draw()});draw()}
function suggestBlock(now){
  const list=pending(log,now);if(!list.length)return null;const cs=cats(),nameOf=id=>(cs.find(c=>c.id===id)||{n:'Other'}).n;
  return h('section',null,h('div',{class:'lab'},'Found for you'),list.slice(0,3).map(sg=>h('div',{class:'goal'},
    h('div',{class:'h'},h('span',{class:'n'},nameOf(sg.cat)),h('span',{class:'v'},hhmm(sg.start)+'–'+hhmm(sg.end)+' · '+dur((sg.end-sg.start)/3600000))),
    h('div',{class:'sub'},(sg.src==='phone'?'From your phone':'From your calendar')+(sg.note?' · '+sg.note:'')),
    h('div',{class:'row'},h('button',{class:'btn',onclick:()=>doAccept(sg,false)},'Add'),h('button',{class:'btn alt',onclick:()=>doAccept(sg,true)},'Change'),h('button',{class:'link',onclick:()=>doDismiss(sg)},'Dismiss')))),
    list.length>3?h('div',{class:'sub'},(list.length-3)+' more waiting'):null);
}
function importFile(file){
  if(!file)return;if(file.size>2e6)return showToast('That file is too big (over 2 MB)');
  const fr=new FileReader();fr.onload=()=>{const r=importICS(log,String(fr.result));persist();showToast(r.ok?(r.made?r.made+' found. See Today.':'Nothing new that names a goal.'):r.error);draw()};fr.onerror=()=>showToast('Could not read that file');fr.readAsText(file)}
function toggleVisit(goalId,day){
  const id='done:'+goalId+':'+day,cur=log.get(id);
  if(cur){log.remove(id);persist();showToast('Removed',()=>{log.restore(cur);persist();draw()});}
  else{log.add(ev('done',{id,goal:goalId,day}));persist();showToast('Marked')}
  draw()}
function deleteSpan(e){log.remove(e.id);persist();showToast('Deleted',()=>{log.restore(e);persist();draw()});draw()}

/* ---------- views ---------- */
function header(now,today,plan,st,cs){
  const cfg=getConfig(log);
  const sel=h('select',{class:'pill','aria-label':'Kind of day',onchange:ev=>change(()=>setMode(log,today,ev.target.value))},
    cfg.modes.map(m=>h('option',{value:m.id,selected:m.id===plan.mode.id},m.n)));
  const bits=[];
  bits.push('Streak '+st.current+(st.current===1?' day':' days'));
  if(cs!=null)bits.push('Consistency '+cs);
  return h('div',null,h('div',{class:'top'},h('div',{class:'date'},longDate(new Date(now))),sel),h('div',{class:'meta'},bits.join(' · ')));
}
function statusBlock(plan,st){
  const f=plan.floor;let big,sub;
  if(f.paused&&f.doneH<=0){big=plan.mode.n+' day';sub='Nothing needed. Your streak is protected.'}
  else if(f.met){big='Day kept';sub=dur(f.doneH)+' logged'+(f.paused?'':' · minimum '+dur(f.needH))}
  else{big=dur(Math.max(0,f.needH-f.doneH))+' to keep the day';sub=dur(f.doneH)+' of '+dur(f.needH)+' minimum'+(st.atRisk?' · streak '+st.current+' at risk':'')}
  const pct=f.needH>0?Math.min(100,f.doneH/f.needH*100):f.met?100:0;
  return h('div',null,h('div',{class:'status'},big),h('div',{class:'sub'},sub),h('div',{class:'bar'},h('i',{style:'width:'+pct+'%'})));
}
function timerBlock(now){
  const t=T.current(log),cs=cats(),sel=currentCat();
  const box=h('div',{class:'timer'});
  if(t){
    const cat=cs.find(c=>c.id===t.cat),run=T.running(log);
    const long=run&&T.elapsedSec(t,now)>2*3600;
    box.append(h('div',{class:'lab'},(cat?cat.n:'Timer')+(run?'':' · paused')),long?h('div',{class:'sub',style:'margin-bottom:6px'},'Running a long time. Forgot to stop? Use “I stopped earlier”.'):null,h('div',{class:'clock',id:'clock','data-live':run?'1':''},clock(T.elapsedSec(t,now))),
      h('div',{class:'row',style:'margin-top:12px'},
        run?h('button',{class:'btn alt',onclick:()=>change(()=>T.pause(log))},'Pause'):h('button',{class:'btn alt',onclick:()=>change(()=>T.resume(log))},'Resume'),
        h('button',{class:'btn',onclick:finishTimer},'Finish'),
        h('button',{class:'link',onclick:()=>{const v=prompt('Stop time? Type minutes ago, e.g. 20');if(v==null)return;const m=parseFloat(v);if(!(m>=0)||m>720)return showToast('Enter minutes between 0 and 720');const r=T.finish(log,Date.now(),{endMs:Date.now()-m*60000});persist();reportFinish(r);draw()}},'I stopped earlier'),
        h('button',{class:'link',onclick:()=>{const old=T.current(log);if(!old)return;T.discard(log);persist();showToast('Timer discarded',()=>{log.restore(old);persist();draw()});draw()}},'Discard')));
  }else{
    box.append(h('div',{class:'lab'},'Timer'),
      h('div',{class:'chips',role:'group','aria-label':'Category'},cs.map(c=>h('button',{class:'chip','aria-pressed':String(c.id===sel),onclick:()=>{selCat=c.id;ui.set('cat',c.id);draw()}},c.n))),
      h('div',{class:'row'},h('button',{class:'btn',disabled:!sel,onclick:()=>startTimer(0)},'Start'),
        h('button',{class:'link',onclick:()=>{const v=prompt('Started how many minutes ago?');if(v==null)return;const m=parseFloat(v);if(!(m>=0)||m>720)return showToast('Enter minutes between 0 and 720');startTimer(m)}},'Started earlier')));
  }
  const inp=h('input',{type:'text',placeholder:'dev 2h · gym 1h yesterday',maxlength:'80','aria-label':'Quick add',autocomplete:'off',autocapitalize:'off',enterkeyhint:'done'});
  const go=()=>{if(quickAdd(inp.value))inp.value=''};
  inp.addEventListener('keydown',e=>{if(e.key==='Enter')go()});
  box.append(h('div',{class:'add'},inp,h('button',{class:'btn alt',onclick:go},'Add')),h('div',{class:'err',role:'status'},addMsg));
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
  else if(time)note=(g.todayLeft>1e-6?'Today: '+dur(g.todayLeft)+' more':'On pace for today')+(g.state==='behind'?' · behind':'');
  else note=g.doneToday>0?'Done today':g.mustToday?'Needs a visit today':g.state==='behind'?'Behind':'On pace';
  const kids=[h('div',{class:'h'},h('span',{class:'n'},g.n),h('span',{class:'v'},val)),h('div',{class:'bar'},h('i',{style:'width:'+pct+'%'})),h('div',{class:'sub'},note)];
  if(!time&&g.state!=='off')kids.push(h('button',{class:'link',onclick:()=>toggleVisit(g.id,today)},g.doneToday>0?'Undo today':'I went today'));
  return h('div',{class:'goal'},kids);
}
function todayView(now,today){
  const plan=planFor(log,today,now),st=streak(log,today,now),cs=consistency(log,today,now);
  const next=plan.focus.length?plan.goals.find(g=>g.id===plan.focus[0]):null;
  return h('div',null,header(now,today,plan,st,cs),statusBlock(plan,st),
    next&&!plan.floor.paused?h('div',{class:'sub'},'Next: '+next.n+(next.kind==='time'?' · '+dur(next.todayLeft):'')):null,
    suggestBlock(now),
    h('section',null,timerBlock(now)),
    h('section',null,h('div',{class:'lab'},'This week'),plan.goals.map(g=>goalRow(g,today))));
}
function weekView(now,today){
  const plan=planFor(log,today,now),days=plan.week,L=['M','T','W','T','F','S','S'];
  return h('div',null,h('div',{class:'date'},'This week'),
    plan.goals.map(g=>{
      const max=Math.max(...g.perDay,g.kind==='time'?g.target/5:1,1e-9);
      return h('section',{style:'margin-top:20px'},h('div',{class:'goal',style:'border:0;padding:0'},h('div',{class:'h'},h('span',{class:'n'},g.n),h('span',{class:'v'},num1(g.done)+' / '+num1(g.target)+(g.kind==='time'?'h':''))),
        h('div',{class:'wk'},g.perDay.map(v=>h('div',{style:'height:'+Math.max(6,Math.min(100,v/max*100))+'%'},h('i',{style:'height:'+(v>0?100:0)+'%'})))),
        h('div',{class:'wkl'},days.map((d,i)=>h('span',{class:d===today?'today':''},L[i])))));
    }),
    (()=>{const n=noticed(log,today,now);return n.length?h('section',null,h('div',{class:'lab'},'Noticed'),n.map(x=>h('p',{class:'sub',style:'margin:6px 0;color:#111'},x.text))):null})(),
    (()=>{const r=weeklyReview(log,today,now);return r?h('section',null,h('div',{class:'lab'},'Last week'),h('p',{class:'sub',style:'margin:6px 0;color:#111'},r.line),
      r.goals.map(g=>h('div',{class:'logrow'},h('span',null,g.name),h('span',{class:'t'},num1(g.done)+' / '+num1(g.target)+(g.kind==='time'?'h':' visits')+(g.hit?' ✓':''))))):null})(),
    h('section',null,h('div',{class:'lab'},'Kinds of day'),h('div',{class:'sub'},days.map((d,i)=>L[i]+' '+plan.modeWeek[i]).join(' · '))));
}
function logView(now,today){
  const cs=cats(),nameOf=id=>(cs.find(c=>c.id===id)||{n:'Other'}).n;
  const since=fk(addk(today,-6)).getTime();
  const spans=log.live('span').filter(s=>s.start>=since&&s.end>s.start&&s.start<=now).sort((a,b)=>b.start-a.start).slice(0,60);
  const file=h('input',{type:'file',accept:'.ics,text/calendar',style:'display:none',onchange:e=>{importFile(e.target.files[0]);e.target.value=''}});
  return h('div',null,h('div',{class:'date'},'Recent'),h('div',{class:'row'},file,h('button',{class:'link',onclick:()=>file.click()},'Find time in a calendar file (.ics)')),
    spans.length?h('section',null,spans.map(s=>h('div',{class:'logrow'},h('div',null,h('div',null,nameOf(s.cat)),h('div',{class:'t'},key(new Date(s.start))+' · '+hhmm(s.start)+'–'+hhmm(Math.min(s.end,now))+' · '+dur((Math.min(s.end,now)-s.start)/3600000))),h('button',{class:'link',onclick:()=>deleteSpan(s)},'Delete')))):h('div',{class:'empty'},'Nothing logged in the last 7 days.'));
}
function draw(){
  const now=Date.now(),today=key(new Date(now));
  const body=tab==='week'?weekView(now,today):tab==='log'?logView(now,today):todayView(now,today);
  const tabs=h('nav',{class:'tabs','aria-label':'Sections'},['today','week','log'].map(t=>h('button',{'aria-current':t===tab?'page':null,onclick:()=>{tab=t;draw();window.scrollTo(0,0)}},t[0].toUpperCase()+t.slice(1))));
  const ae=document.activeElement,keepVal=ae&&ae.tagName==='INPUT'?ae.value:null,hadFocus=ae&&ae.tagName==='INPUT';
  root.replaceChildren(...[h('main',null,(saveFailed||volatile)?h('div',{class:'err',role:'alert',style:'margin:0 0 12px;font-size:15px'},volatile?'This browser will not let the app save (private window?). What you log lasts only until you close this page.':'This device cannot save right now (storage full or blocked). Recent changes may be lost when you close the page.'):null,body),tabs,toast?h('div',{class:'toast',role:'status'},toast.text,toast.undo?h('button',{onclick:()=>{const u=toast.undo;toast=null;u()}},'Undo'):null):null].filter(Boolean));
  if(hadFocus){const i=root.querySelector('input');if(i){i.value=keepVal;i.focus()}}
}
function tick(){const c=document.getElementById('clock');if(c&&c.dataset.live){const t=T.current(log);if(t)c.textContent=clock(T.elapsedSec(t,Date.now()))}}

/* ---------- start ---------- */
try{
  const r=firstRun(ls);log=r.log;
  if(ensureCats(log))persist();
  const sig=parseSignal(location.search);if(sig){recordSignal(log,sig);try{history.replaceState(null,'',location.pathname)}catch(e){}persist()}
  if(pairSignals(log))persist();
  window.__dt={get log(){return log},draw,flush,startTimer,quickAdd};
  draw();
  setInterval(tick,1000);
  setInterval(()=>{if(document.visibilityState==='visible'&&!document.activeElement.matches('input'))draw()},30000);
  /* another tab saved something: merge it in, never replace */
  window.addEventListener('storage',e=>{if(e.key===K.events){log.merge(loadLog(ls));draw()}});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flush();else{log.merge(loadLog(ls));draw()}});
  window.addEventListener('pagehide',flush);
  if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('sw.js',{scope:'./'}).catch(()=>{});
}catch(e){root.textContent='Something went wrong while opening your data. Nothing was changed.';console.error(e)}
