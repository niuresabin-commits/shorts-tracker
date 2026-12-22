/* Words for numbers. Pure functions, so they are testable. */
export const clock=sec=>{sec=Math.max(0,Math.floor(+sec||0));const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60,p=n=>n<10?'0'+n:''+n;return h+':'+p(m)+':'+p(s)};
export const dur=hours=>{const m=Math.round(Math.max(0,+hours||0)*60);if(m<=0)return'0m';const h=Math.floor(m/60),r=m%60;return h?(r?h+'h '+r+'m':h+'h'):r+'m'};
export const num1=x=>{const v=Math.round((+x||0)*10)/10;return Number.isInteger(v)?''+v:v.toFixed(1)};
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],DAY=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export const longDate=d=>DAY[d.getDay()]+' '+d.getDate()+' '+MON[d.getMonth()];
export const hhmm=ms=>{const d=new Date(ms),p=n=>n<10?'0'+n:''+n;return p(d.getHours())+':'+p(d.getMinutes())};
/* times as people say them: "1:38 am", "6 pm", "noon", "midnight". x = minutes since midnight */
export const say=x=>{const q=((Math.round(x)%1440)+1440)%1440,h=Math.floor(q/60),m=q%60;if(!m&&h===0)return'midnight';if(!m&&h===12)return'noon';return(h%12||12)+(m?':'+(m<10?'0':'')+m:'')+(h<12?' am':' pm')};
export const sayMs=ms=>{const d=new Date(ms);return say(d.getHours()*60+d.getMinutes())};
export const sayRange=(a,b)=>sayMs(a)+' – '+sayMs(b);
/* which day, in words: "Last night", "This morning", "Yesterday afternoon", "Monday evening". Hours before 5 am belong to the night before. */
export function dayWords(ms,now){
  const d=new Date(ms),n=new Date(now),h=d.getHours(),late=h<5,mid=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate());
  const own=mid(d),cur=mid(n);if(late)own.setDate(own.getDate()-1);if(n.getHours()<5)cur.setDate(cur.getDate()-1);
  const back=Math.round((cur-own)/864e5),part=late||h>=21?'night':h<12?'morning':h<17?'afternoon':'evening';
  if(back===0)return part==='night'?'Tonight':'This '+part;if(back===1)return part==='night'?'Last night':'Yesterday '+part;
  return DAY[own.getDay()]+' '+part;
}
