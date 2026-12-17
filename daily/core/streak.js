/* Streak = days that met the day's minimum. Days that were paused (a pause range, or a Rest/Sick day) neither count nor break it.
   A missed day (past, not paused, minimum not met) resets it. Today never breaks it: you have until midnight.
   Old history: the streak the old tracker showed on its last day is the starting number. */
import {secondsByDayArea,addk,fk,key,validKey} from './derive.js';
import {getConfig,dayMode} from './config.js';
const H=3600;
export const frozen=(log,day)=>{const r=log.get('pause:resumed');if(r&&validKey(r.day)&&day>=r.day)return false;   /* counting restarted on that day, on every device */
  return log.live('freeze').some(f=>validKey(f.from)&&validKey(f.to)&&f.from<=day&&day<=f.to)};
export function dayState(log,day,today,cfg,sba,now){
  if(day>today)return'future';
  const mode=dayMode(log,day,cfg);
  const sbd=sba[day]||{},areas=new Set(cfg.goals.map(g=>g.area));let sec=0;Object.keys(sbd).forEach(a=>{if(areas.has(a))sec+=sbd[a]});
  /* a paused day (pause range, Rest, Sick) protects the streak, but if you did something anyway it still counts */
  if(frozen(log,day))return'paused';                       /* a pause range is strictly neutral: it neither adds nor removes */
  if(mode.paused)return sec>0?'kept':'paused';
  if(sec>=mode.floorH*H-1e-6)return'kept';
  return day===today?'open':'missed';
}
export function streak(log,today,now=Date.now()){
  const cfg=getConfig(log),sba=secondsByDayArea(log,now),leg=log.get('L:summary');
  let cur=0,best=0,from;
  if(leg){cur=leg.streak||0;best=leg.best||0;from=addk(leg.lastDay,1)}
  else{const days=[...Object.keys(sba),...log.live('legacyday').map(x=>x.day)].filter(validKey).sort();from=days.length?days[0]:today}
  let keptToday=false,pausedToday=false;
  for(let d=from;d<=today;d=addk(d,1)){
    const st=dayState(log,d,today,cfg,sba,now);
    if(st==='kept'){cur++;if(cur>best)best=cur;if(d===today)keptToday=true}
    else if(st==='missed')cur=0;
    else if(st==='paused'&&d===today)pausedToday=true;
  }
  return{current:cur,best,keptToday,pausedToday,atRisk:!keptToday&&!pausedToday&&cur>0,carried:leg?leg.streak:0};
}
/* a smooth "how consistent have I been lately" number, 0 to 100. One missed day dents it a little; it never snaps to zero. */
export function consistency(log,today,now=Date.now(),alpha=0.06){
  const cfg=getConfig(log),sba=secondsByDayArea(log,now);let score=.5,seen=0;
  const hist=new Map();log.live('legacyday').forEach(x=>hist.set(x.day,x.rest?null:(x.kept?1:0)));
  const days=[...hist.keys(),...Object.keys(sba)].filter(validKey).sort();if(!days.length)return null;
  for(let d=days[0];d<=today;d=addk(d,1)){
    let x;
    if(hist.has(d))x=hist.get(d);
    else{const st=dayState(log,d,today,cfg,sba,now);x=st==='kept'?1:st==='missed'?0:null}
    if(x===null)continue;score=alpha*x+(1-alpha)*score;seen++;
  }
  return seen>=7?Math.round(score*100):null;   /* too little history to say anything honest */
}
