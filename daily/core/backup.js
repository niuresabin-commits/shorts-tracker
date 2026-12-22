/* Backup you can keep: one file with every record. Restoring MERGES (never replaces), so restoring an old backup cannot erase newer work. */
import {KINDS} from './events.js';
export const APP='daily-tracker',MAX_BYTES=30e6,MAX_EVENTS=300000;
export function makeBackup(log,now=Date.now()){return JSON.stringify({app:APP,v:1,exportedAt:now,events:log.toJSON().map(e=>e.sites?Object.assign({},e,{sites:[]}):e)})}   /* website names never go into a file you may pass on */
const okEvent=e=>e&&typeof e==='object'&&typeof e.id==='string'&&e.id.length>0&&e.id.length<=200&&typeof e.kind==='string'&&KINDS.includes(e.kind)&&Number.isFinite(e.rev)&&JSON.stringify(e).length<=200000;
export function restoreBackup(log,text){
  if(typeof text!=='string'||text.length>MAX_BYTES)return{ok:false,error:'That file is too big or not a backup.'};
  let j;try{j=JSON.parse(text)}catch(e){return{ok:false,error:'That is not a Daily Tracker backup.'}}
  if(!j||j.app!==APP||j.v!==1||!Array.isArray(j.events))return{ok:false,error:'That is not a Daily Tracker backup.'};
  if(j.events.length>MAX_EVENTS)return{ok:false,error:'That backup is too large.'};
  let added=0,skipped=0;
  j.events.forEach(e=>{if(!okEvent(e)){skipped++;return}if(log.add(e))added++});
  return{ok:true,added,skipped,total:j.events.length};
}
