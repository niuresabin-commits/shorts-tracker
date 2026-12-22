/* Goals and kinds of day. Stored as ONE config event; sensible defaults until the owner changes anything. */
import {Log,ev} from './events.js';
export const CONFIG_ID='cfg:v1';
/* A kind of day changes how much of each goal is expected and what the daily minimum ("floor") is. paused = neither counts nor breaks the streak. */
export const DEFAULT_MODES=[
  {id:'normal',n:'Normal',floorH:1,paused:false,scale:{}},
  {id:'build',n:'Build day',floorH:1,paused:false,scale:{dev:1.5,study:.5,content:.5,gym:.75,work:.5}},
  {id:'exam',n:'Exam',floorH:.5,paused:false,scale:{study:2,dev:.5,content:.5,gym:.5,work:.5}},
  {id:'out',n:'Out',floorH:.25,paused:false,scale:{all:.5}},
  {id:'rest',n:'Rest',floorH:0,paused:true,scale:{all:0}},
  {id:'sick',n:'Sick',floorH:0,paused:true,scale:{all:0}},
];
/* kind 'time': weekly = hours.  kind 'visits': weekly = days with at least minMin minutes (or a manual check). */
export const DEFAULT_GOALS=[
  {id:'dev',n:'Development',area:'dev',kind:'time',weekly:15},
  {id:'study',n:'Study',area:'study',kind:'time',weekly:6},
  {id:'content',n:'Content',area:'content',kind:'time',weekly:5},
  {id:'gym',n:'Gym',area:'gym',kind:'visits',weekly:4,minMin:20},
  {id:'work',n:'Outreach & work',area:'work',kind:'time',weekly:2},
];
const num=(x,d)=>typeof x==='number'&&isFinite(x)&&x>=0?x:d;
export function cleanConfig(c){
  const modes=(Array.isArray(c&&c.modes)&&c.modes.length?c.modes:DEFAULT_MODES).filter(m=>m&&typeof m.id==='string').map(m=>({id:String(m.id),n:String(m.n||m.id).slice(0,30),floorH:num(m.floorH,1),paused:!!m.paused,scale:m.scale&&typeof m.scale==='object'?Object.fromEntries(Object.entries(m.scale).filter(([k,v])=>typeof v==='number'&&isFinite(v)&&v>=0&&v<=5)):{}}));
  if(!modes.some(m=>m.id==='normal'))modes.unshift(DEFAULT_MODES[0]);
  const goals=(Array.isArray(c&&c.goals)?c.goals:DEFAULT_GOALS).filter(g=>g&&typeof g.id==='string'&&(g.kind==='time'||g.kind==='visits')).map(g=>({id:String(g.id),n:String(g.n||g.id).slice(0,40),area:String(g.area||g.id),kind:g.kind,weekly:num(g.weekly,g.kind==='time'?5:3),minMin:num(g.minMin,20)}));
  return {modes,goals};
}
export function getConfig(log){
  const e=log.get(CONFIG_ID);return cleanConfig(e);
}
export function setConfig(log,cfg,now=Date.now()){
  const clean=cleanConfig(cfg),cur=log.get(CONFIG_ID);
  if(cur)return log.edit(CONFIG_ID,clean,now);
  return log.put(ev('config',Object.assign({id:CONFIG_ID},clean),now));
}
export const scaleFor=(mode,area)=>{const s=mode.scale||{};return typeof s[area]==='number'?s[area]:typeof s.all==='number'?s.all:1};
/* a day's kind: what you chose for that day, else Rest when a planned holiday (days off) covers it, else Normal */
export function dayMode(log,day,cfg){
  const e=log.get('mode:'+day);let id=e&&e.mode;
  if(!e&&log.live('plan').some(p=>p.off&&p.day<=day&&day<=p.to))id=(cfg.modes.find(m=>m.id==='rest')||cfg.modes.find(m=>m.paused)||{}).id;
  return cfg.modes.find(m=>m.id===id)||cfg.modes.find(m=>m.id==='normal');
}
export function setMode(log,day,modeId,now=Date.now()){
  const id='mode:'+day,cur=log.get(id);
  if(cur)return log.edit(id,{mode:modeId,day},now);
  return log.put(ev('mode',{id,day,mode:modeId},now));
}
