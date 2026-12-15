/* The OLD tracker's grading rules, copied unchanged into a self-contained function.
   Purpose: read old data (read-only) and compute exactly what the old app computed, so the 48-day streak, hours, XP
   and level carry over to the new tracker with no drift. Nothing here writes anywhere. It is verified against the real
   old app in test/legacy-equiv.test.mjs. Dates use the runtime's local time zone, like the old app. */
const DEFAULT_CATS=[["mk","Making Shorts"],["ed","Editing"],["ch","Clip hunting"],["st","Studying"],["ou","Outreach"],["pb","Personal brand"],["ot","Other"]];
const p2=n=>n<10?"0"+n:""+n;
const key=d=>d.getFullYear()+"-"+p2(d.getMonth()+1)+"-"+p2(d.getDate());
const fk=k=>{const a=k.split("-");return new Date(+a[0],a[1]-1,+a[2])};
const ad=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const mondayOf=d=>ad(d,-((d.getDay()+6)%7));
const isCollege=w=>w>=3&&w<=5;
const KEEP=3;                       /* tasks needed to keep the streak alive */
const TASKS_FROM="2026-11-09";      /* from this day: 7 tasks (8 on Sundays); before it: the original 5 */
const MKED=c=>c.id==="mk"||c.id==="ed"||/\b(making|editing|edit)\b/i.test(c.n||"");

function parseClock(str){
  const t=String(str||"").trim().toLowerCase().replace(/\s+/g,"").replace(/\./g,":");
  const m=t.match(/^(\d{1,2})(?::?(\d{2}))?(am|pm|a|p)?$/);
  if(!m)return null;
  let h=+m[1];const mi=m[2]==null?0:+m[2],mer=m[3]?m[3][0]:"";
  if(mi>59)return null;
  if(mer){if(h<1||h>12)return null;if(mer==="p"&&h<12)h+=12;if(mer==="a"&&h===12)h=0}
  else if(h>23)return null;
  return h*60+mi;
}
const msOf=(dk,m)=>{const d=fk(dk);d.setHours(Math.floor(m/60),m%60,0,0);return d.getTime()};

/* what the old app did when loading: fill in missing pieces; never throws on odd data */
export function normLegacy(raw){
  const d=Object.assign({start:key(new Date()),days:{},logs:[],clips:[],ses:[],habits:[],cats:null,goal:{h:3},tm:null,rv:{}},raw&&typeof raw==="object"?raw:{});
  d.days=d.days&&typeof d.days==="object"?d.days:{};d.logs=Array.isArray(d.logs)?d.logs:[];d.ses=Array.isArray(d.ses)?d.ses:[];d.rv=d.rv&&typeof d.rv==="object"?d.rv:{};
  if(!Array.isArray(d.cats)||!d.cats.length)d.cats=DEFAULT_CATS.map(c=>({id:c[0],n:c[1]}));
  d.goal=Object.assign({h:3},d.goal||{});
  Object.keys(d.days).forEach(k=>{const r=d.days[k];if(!r||typeof r!=="object"){d.days[k]={c:[0,0,0,0,0],x:[]};return}if(!r.c||r.c.length!==5)r.c=[0,0,0,0,0];if(!Array.isArray(r.x))r.x=[]});
  d.ses=d.ses.filter(x=>x&&Array.isArray(x.segs)&&x.segs.length);
  d.logs=d.logs.filter(l=>l&&typeof l==='object'&&/^\d{4}-\d{2}-\d{2}$/.test(String(l.pd||l.d)));   /* odd entries are left out instead of crashing the import */
  return d;
}

export function makeLegacyEngine(raw,nowMs){
  const D=normLegacy(raw),NOW=new Date(nowMs),T=key(NOW);
  const ld=l=>l.pd||l.d;
  const ptOk=l=>!!(l.pt&&parseClock(l.pt)!=null);
  const pubMs=l=>ptOk(l)?msOf(ld(l),parseClock(l.pt)):null;
  const isLive=(l,now)=>{const p=pubMs(l);return p!=null?p<=(now||nowMs):ld(l)<=T};
  const rvGet=mk=>{const r=D.rv[mk];return r&&typeof r==="object"&&!Array.isArray(r)?r:{}};
  const mkOfKey=k=>key(mondayOf(fk(k)));
  const isRest=k=>!!(D.days[k]&&D.days[k].r);
  const emDay=k=>!!(D.days[k]&&D.days[k].em);
  const taskIds=k=>k<TASKS_FROM?[0,1,2,3,4]:(fk(k).getDay()===0?[0,1,2,3,4,5,6,7]:[0,1,2,3,4,5,6]);
  const total=k=>taskIds(k).length;
  const tget=(r,i)=>r?(i<5?(r.c&&r.c[i]?1:0):(r.c2&&r.c2[i-5]?1:0)):0;
  function tgtH(k){const h=+D.goal.h||0;let g;if(!isCollege(fk(k).getDay()))g=h;else g=D.goal.cd!=null&&D.goal.cd!==""?(+D.goal.cd||0):Math.min(2,h);return emDay(k)&&g>0?Math.min(1,g):g}
  let WC=null;
  function workCache(){
    if(WC)return WC;
    const now=nowMs,d={},c={},live={};
    const add=(segs,cat)=>segs.forEach(g=>{const e=g[1]==null?now:g[1];if(!(e>g[0]))return;let x=new Date(g[0]);x.setHours(0,0,0,0);
      for(let guard=0;x.getTime()<e&&guard<400;x=ad(x,1),guard++){const lo=Math.max(g[0],x.getTime()),hi=Math.min(e,ad(x,1).getTime());
        if(hi>lo){const k=key(x),s=(hi-lo)/1000;d[k]=(d[k]||0)+s;const o=c[k]||(c[k]={});o[cat]=(o[cat]||0)+s}}});
    D.ses.forEach(x=>add(x.segs,x.cat));if(D.tm&&Array.isArray(D.tm.segs))add(D.tm.segs,D.tm.cat);
    D.logs.forEach(l=>{if(isLive(l,now)){const k=ld(l);live[k]=(live[k]||0)+1}});
    WC={d,c,live};return WC;
  }
  function derivedDone(k,i){
    if(k<TASKS_FROM||k>T)return false;
    const w=workCache();
    if(i===0)return(w.live[k]||0)>=1;
    if(i===5){const g=tgtH(k);return g>0&&(w.d[k]||0)>=g*3600}
    if(i===6){const cc=w.c[k]||{};let s=0;D.cats.forEach(c=>{if(MKED(c))s+=cc[c.id]||0});return s>=3600}
    if(i===7)return !!rvGet(mkOfKey(k)).sv;
    return false;
  }
  const tdone=(k,i)=>!!(tget(D.days[k],i)||derivedDone(k,i));
  const cnt=k=>taskIds(k).reduce((s,i)=>s+(tdone(k,i)?1:0),0);
  const isFull=k=>cnt(k)>=total(k);
  const liveCount=k=>workCache().live[k]||0;
  const kept=k=>isRest(k)||cnt(k)>=KEEP;
  function dayKeysAll(){const ks=Object.keys(D.days).sort();let a=D.start;if(ks.length&&ks[0]<a)a=ks[0];const out=[];for(let d=fk(a);key(d)<=T;d=ad(d,1))out.push(key(d));return out}
  const xpOf=k=>{
    const d=D.days[k];
    if(k<TASKS_FROM){if(!d)return 0;const n=cnt(k);let x=n*10+(n===5?10:0);d.x.forEach(e=>x+=e.v);return x}
    const n=cnt(k);let x=n*10+(n>=total(k)?10:0)+(liveCount(k)>=2?10:0);if(d)d.x.forEach(e=>x+=e.v);return x;
  };
  const allXp=()=>{const set=new Set(Object.keys(D.days));dayKeysAll().forEach(k=>set.add(k));let s=0;set.forEach(k=>{s+=xpOf(k)});return s};
  const levelOf=xp=>Math.floor(Math.sqrt(xp/50))+1;
  function curStreak(){let d=fk(T),n=0;if(!kept(T))d=ad(d,-1);for(;;){const k=key(d);if(isRest(k)){d=ad(d,-1);continue}if(cnt(k)>=KEEP){n++;d=ad(d,-1)}else break}return n}
  function bestStreak(){const ks=Object.keys(D.days).sort();if(!ks.length)return{n:0,end:null};let c=0,b=0,be=null;for(let d=fk(ks[0]);key(d)<=T;d=ad(d,1)){const k=key(d);if(isRest(k))continue;if(cnt(k)>=KEEP){c++;if(c>b){b=c;be=k}}else if(k!==T)c=0}return{n:b,end:be}}
  const workSec=k=>workCache().d[k]||0;
  const workByCat=k=>Object.assign({},workCache().c[k]||{});
  return {D,T,taskIds,total,cnt,kept,isFull,isRest,emDay,xpOf,allXp,levelOf,curStreak,bestStreak,dayKeysAll,workSec,workByCat,liveCount};
}
export const _internals={key,fk,ad,mondayOf,parseClock,msOf};
