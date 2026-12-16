/* Words for numbers. Pure functions, so they are testable. */
export const clock=sec=>{sec=Math.max(0,Math.floor(+sec||0));const h=Math.floor(sec/3600),m=Math.floor(sec%3600/60),s=sec%60,p=n=>n<10?'0'+n:''+n;return h+':'+p(m)+':'+p(s)};
export const dur=hours=>{const m=Math.round(Math.max(0,+hours||0)*60);if(m<=0)return'0m';const h=Math.floor(m/60),r=m%60;return h?(r?h+'h '+r+'m':h+'h'):r+'m'};
export const num1=x=>{const v=Math.round((+x||0)*10)/10;return Number.isInteger(v)?''+v:v.toFixed(1)};
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],DAY=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export const longDate=d=>DAY[d.getDay()]+' '+d.getDate()+' '+MON[d.getMonth()];
export const hhmm=ms=>{const d=new Date(ms),p=n=>n<10?'0'+n:''+n;return p(d.getHours())+':'+p(d.getMinutes())};
