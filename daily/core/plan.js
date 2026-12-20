/* The weekly pace engine. Nothing is stored: the plan for today is computed from the goals, the kind of each day this week,
   and what has actually been recorded. */
import {secondsByDayArea,weekDays,addk,validKey} from './derive.js';
import {getConfig,dayMode,scaleFor} from './config.js';
import {frozen} from './streak.js';
const H=3600;
export function goalWeek(log,goal,days,now,sba,cfg){
  /* per day: seconds (time goals) or 1/0 visit (visits goals) */
  const perDay=days.map(d=>{
    const s=(sba[d]||{})[goal.area]||0;
    if(goal.kind==='time')return s;
    const manual=log.live('done').some(e=>e.goal===goal.id&&e.day===d);
    return (s>=goal.minMin*60||manual)?1:0;
  });
  return perDay;
}
export function planFor(log,today,now=Date.now()){
  if(!validKey(today))throw new Error('bad day');
  const cfg=getConfig(log),days=weekDays(today),idx=days.indexOf(today),sba=secondsByDayArea(log,now);
  const modes=days.map(d=>dayMode(log,d,cfg)),mode=modes[idx];
  const frozenDays=days.map(d=>frozen(log,d));      /* a paused stretch (like the one while the new tracker was built) expects nothing */
  const goals=cfg.goals.map(g=>{
    const perDay=goalWeek(log,g,days,now,sba,cfg),isTime=g.kind==='time',unit=isTime?H:1;
    const weights=modes.map((m,i)=>frozenDays[i]?0:scaleFor(m,g.area));
    const base=g.weekly,eff=base*weights.reduce((a,b)=>a+b,0)/7;            /* this week's expected amount, after kinds of day */
    const doneW=perDay.slice(0,idx+1).reduce((a,b)=>a+b,0)/unit;           /* up to and including today */
    const doneBefore=perDay.slice(0,idx).reduce((a,b)=>a+b,0)/unit,doneToday=perDay[idx]/unit;
    const leftDays=weights.slice(idx).reduce((a,b)=>a+b,0);                 /* remaining capacity, today included */
    const need=Math.max(0,eff-doneBefore);                                  /* still needed from the start of today */
    const todayTarget=leftDays>0?Math.min(need,need*weights[idx]/leftDays):0;
    const todayLeft=Math.max(0,todayTarget-doneToday);
    const elapsed=weights.slice(0,idx+1).reduce((a,b)=>a+b,0),rate=elapsed>0?doneW/elapsed:0;
    const forecast=doneW+rate*weights.slice(idx+1).reduce((a,b)=>a+b,0);
    const avgDay=eff>0?eff/Math.max(1,weights.reduce((a,b)=>a+b,0)):0;
    let state;
    if(eff<=0)state='off';
    else if(doneW>=eff-1e-9)state='done';
    else if(leftDays<=0)state='missed';
    else if(isTime?(need-doneToday)/leftDays>1.5*avgDay+1e-9:(eff-doneW)>leftDays+1e-9)state='behind';
    else state='ontrack';
    const mustToday=!isTime&&state!=='done'&&weights[idx]>0&&(eff-doneBefore)-doneToday>=leftDays-1e-9&&(eff-doneBefore)>doneToday?true:false;
    return {id:g.id,n:g.n,area:g.area,kind:g.kind,weekly:base,target:eff,done:doneW,doneToday,perDay:perDay.map(x=>x/unit),todayTarget,todayLeft,forecast,state,mustToday,leftDays};
  });
  const sbd=sba[today]||{};
  let sec=0;Object.keys(sbd).forEach(a=>{sec+=sbd[a]});   /* all time you logged counts toward the day, whatever its category */
  const floor={needH:mode.floorH,doneH:sec/H,met:sec>=mode.floorH*H-1e-6,paused:mode.paused||frozenDays[idx],frozen:frozenDays[idx]};
  const order={behind:0,ontrack:1,done:2,missed:3,off:4};
  const focus=goals.filter(g=>g.state!=='done'&&g.state!=='off'&&g.todayLeft>1e-9||g.mustToday).sort((a,b)=>(order[a.state]-order[b.state])||(b.todayLeft-a.todayLeft)).map(g=>g.id);
  return {day:today,week:days,mode,modeWeek:modes.map(m=>m.id),goals,floor,focus};
}
