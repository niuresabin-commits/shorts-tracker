/* Accessibility audit: every control has a name, tap targets are big enough, text is readable, headings and language exist. */
import test from 'node:test';import assert from 'node:assert/strict';
import {pw,REPO,serve} from './helpers.mjs';
const lum=c=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*r+.7152*g+.0722*b};
test('every screen: names, tap targets, contrast, headings',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block',viewport:{width:390,height:844}});const p=await ctx.newPage();
    await p.clock.install({time:new Date('2026-12-16T12:00:00Z')});
    await p.addInitScript(()=>{if(!localStorage.getItem('dt1-events')){const ev=[{id:'c',kind:'config',ts:1,rev:1,cats:[{id:'a:dev',n:'Development',area:'dev'},{id:'a:gym',n:'Gym',area:'gym'}]}];const base=Date.parse('2026-12-16T00:00:00Z');for(let i=1;i<=30;i++){const s=base-i*864e5+9*3600e3;ev.push({id:'d'+i,kind:'span',ts:1,rev:1,cat:'a:dev',start:s,end:s+5400e3})}localStorage.setItem('dt1-events',JSON.stringify(ev));localStorage.setItem('dt1-meta','{"version":1,"imported":0,"source":"empty","summary":null}')}});
    await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    assert.equal(await p.getAttribute('html','lang'),'en');assert.ok((await p.title()).length>2);assert.ok(await p.locator('meta[name=viewport]').count());
    const problems=[];
    for(const tab of ['Today','Week','Plan','Log','Settings']){
      await p.click('nav >> text='+tab);
      const r=await p.evaluate(()=>{
        const out={noName:[],small:[],lowContrast:[],h1:document.querySelectorAll('h1').length};
        const name=e=>(e.getAttribute('aria-label')||e.textContent||e.getAttribute('placeholder')||'').trim();
        const parse=s=>{const m=s.match(/[\d.]+/g).map(Number);return m.slice(0,3)};
        const lumv=c=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*r+.7152*g+.0722*b};
        const bgOf=e=>{for(let x=e;x;x=x.parentElement){const c=getComputedStyle(x).backgroundColor;if(c&&!/rgba\(0, 0, 0, 0\)|transparent/.test(c)){const m=c.match(/[\d.]+/g).map(Number),a=m.length>3?m[3]:1;return m.slice(0,3).map(v=>v*a+255*(1-a))}}return[255,255,255]};   /* translucent backgrounds are judged over white */
        document.querySelectorAll('#app button,#app select,#app input,#app a').forEach(e=>{
          if(e.type==='file')return;const r=e.getBoundingClientRect();if(!r.width)return;
          if(!name(e))out.noName.push(e.outerHTML.slice(0,80));
          if(r.height<32||r.width<32)out.small.push(name(e)+' '+Math.round(r.width)+'x'+Math.round(r.height));
        });
        const walker=document.createTreeWalker(document.getElementById('app'),NodeFilter.SHOW_TEXT);let n;
        while(n=walker.nextNode()){if(!n.textContent.trim())continue;const e=n.parentElement,cs=getComputedStyle(e);if(cs.visibility==='hidden'||!e.getBoundingClientRect().width)continue;
          const fg=parse(cs.color),bg=bgOf(e),L1=lumv(fg),L2=lumv(bg),ratio=(Math.max(L1,L2)+.05)/(Math.min(L1,L2)+.05);
          if(ratio<4.5)out.lowContrast.push(n.textContent.trim().slice(0,30)+' '+ratio.toFixed(2))}
        return out});
      if(r.noName.length)problems.push(tab+' no name: '+r.noName.join(' | '));
      if(r.small.length)problems.push(tab+' small targets: '+[...new Set(r.small)].join(', '));
      if(r.lowContrast.length)problems.push(tab+' low contrast: '+[...new Set(r.lowContrast)].join(', '));
      if(r.h1!==1)problems.push(tab+' has '+r.h1+' h1 headings');
    }
    assert.deepEqual(problems,[]);await ctx.close();
  }finally{await b.close();await srv.close()}
});
test('keyboard only: you can reach and use the timer and quick add without a mouse',async()=>{
  const srv=await serve(REPO),b=await pw.chromium.launch();
  try{
    const ctx=await b.newContext({timezoneId:'UTC',serviceWorkers:'block'});const p=await ctx.newPage();await p.clock.install({time:new Date('2026-12-16T12:00:00Z')});
    await p.goto(srv.url+'daily/index.html');await p.waitForSelector('.status');
    await p.focus('input[aria-label="Quick add"]');await p.keyboard.type('dev 90m');await p.keyboard.press('Enter');
    assert.match(await p.textContent('#app'),/Day kept/);
    const seen=new Set();for(let i=0;i<60;i++){await p.keyboard.press('Tab');seen.add(await p.evaluate(()=>{const e=document.activeElement;return(e.getAttribute('aria-label')||e.textContent||e.tagName).trim().slice(0,20)}))}
    ['Start','Today','Week','Log','Settings'].forEach(x=>assert.ok([...seen].some(s=>s.startsWith(x)),'cannot Tab to '+x+' (saw '+[...seen].join(',')+')'));
    await ctx.close();
  }finally{await b.close();await srv.close()}
});
