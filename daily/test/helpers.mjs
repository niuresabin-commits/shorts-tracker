import {createRequire} from 'node:module';import {execSync} from 'node:child_process';import path from 'node:path';import http from 'node:http';import fs from 'node:fs';import {fileURLToPath} from 'node:url';
const gRoot=execSync('npm root -g').toString().trim();
export const pw=createRequire(path.join(gRoot,'x.js'))('playwright');
export const REPO=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','..');
/* tiny static server for a folder, on a free port; returns {url, close} */
export function serve(dir){
  const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'};
  const srv=http.createServer((req,res)=>{let p=decodeURIComponent(req.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(dir,p);
    if(!f.startsWith(dir)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end('no')}
    res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream','Cache-Control':'no-store'});fs.createReadStream(f).pipe(res)});
  return new Promise(r=>srv.listen(0,'127.0.0.1',()=>r({url:'http://127.0.0.1:'+srv.address().port+'/',close:()=>new Promise(x=>srv.close(x))})));
}
/* seeded random */
export const rng=seed=>{let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}};
const p2=n=>n<10?'0'+n:''+n;
export const iso=ms=>new Date(ms).toISOString().slice(0,10);
export const addDays=(k,n)=>iso(Date.parse(k+'T00:00:00Z')+n*864e5);
/* realistic OLD-tracker data (the shape the live app stores in localStorage "sp5") */
export function makeLegacy(seed,nowMs,opt={}){
  const R=rng(seed),T=iso(nowMs),start=opt.start||addDays(T,-48);
  const cats=[{id:'mk',n:'Making Shorts'},{id:'ed',n:'Editing'},{id:'ch',n:'Clip hunting'},{id:'st',n:'Studying'},{id:'ou',n:'Outreach'},{id:'pb',n:'Personal brand'},{id:'gy',n:'Gym'},{id:'ot',n:'Other'}];
  const d={start,days:{},logs:[],clips:[],ses:[],habits:[],cats,goal:{h:3},tm:null,lastCat:'ed',rv:{},why:'x',base:{s:'',n:'',t:''},test:{i:0,r:0},u:{}};
  if(R()<.5)d.goal.cd=Math.floor(R()*3);
  let id=0;
  for(let k=start;k<=T;k=addDays(k,1)){
    const dw=new Date(k+'T00:00:00Z').getUTCDay(),r={c:[0,0,0,0,0].map(()=>R()>.35?1:0),x:[]};
    if(k>='2026-11-09'){r.c2=[0,0,0].map(()=>R()>.6?1:0)}
    if(R()<.08)r.r=1;if(R()<.05&&k>='2026-11-20')r.em=1;
    if(R()<.12)r.x.push({t:'Extra',v:10});
    d.days[k]=r;
    // Shorts 0-2 a day, some with publish time
    const n=R()<.15?0:R()<.5?1:2;for(let i=0;i<n;i++){const l={id:'L'+(id++),d:k,pd:k,t:'Short '+id,h:'',g:'',lg:0,v:null,p:0,a:0,len:0,s:0,n:'',tr:0,ti:0};if(R()<.6){l.pt=i?'16:00':'11:00'}d.logs.push(l)}
    // 0-3 work sessions on most days, one may cross midnight
    const sn=R()<.12?0:1+Math.floor(R()*3);for(let i=0;i<sn;i++){const c=cats[Math.floor(R()*cats.length)].id,h0=7+Math.floor(R()*14),dur=Math.floor((20+R()*150)*60000);
      const s0=Date.parse(k+'T00:00:00Z')+h0*36e5+Math.floor(R()*3600000),segs=[[s0,s0+dur]];
      if(R()<.3){const g0=s0+dur+Math.floor(R()*900000);segs.push([g0,g0+Math.floor(R()*3600000)])}
      if(segs[segs.length-1][1]>nowMs)continue;   /* real sessions never end in the future */
      d.ses.push({id:'S'+(id++),d:k,segs,cat:c,note:'',src:R()<.2?'manual':'timer'})}
    if(R()<.04&&Date.parse(k+'T22:30:00Z')+3*36e5<=nowMs){const s0=Date.parse(k+'T22:30:00Z');d.ses.push({id:'S'+(id++),d:k,segs:[[s0,s0+3*36e5]],cat:'ed',note:'',src:'timer'})} // crosses midnight
  }
  // weekly reviews
  for(let k=start;k<=T;k=addDays(k,1)){const dw=new Date(k+'T00:00:00Z').getUTCDay();if(dw===1&&R()<.6){d.rv[k]={w:'ok',c:'',ch:'',tg:[],sv:Date.parse(k+'T10:00:00Z')}}}
  if(opt.runningTimer)d.tm={cat:'ed',segs:[[nowMs-45*60000,null]]};
  return d;
}
