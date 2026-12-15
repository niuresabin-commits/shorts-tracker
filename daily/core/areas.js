/* Categories are the owner's words ("Making Shorts", "Gym"). Areas are the few big buckets the dashboard shows. */
export const AREAS=[{id:'dev',n:'Development'},{id:'study',n:'Study'},{id:'content',n:'Content'},{id:'gym',n:'Gym'},{id:'work',n:'Outreach & work'},{id:'other',n:'Other'}];
export function guessArea(name,id){
  const s=String(name||'').toLowerCase();
  if(/\b(dev|develop|developing|coding|code|build|building|programming|terminal)\b/.test(s))return'dev';
  if(/\b(study|studying|learn|learning|read|reading|revision|exam|lecture|college|uni)\b/.test(s))return'study';
  if(/\b(gym|workout|run|running|lift|training|exercise|swim|walk)\b/.test(s))return'gym';
  if(/\b(short|shorts|edit|editing|clip|clips|video|youtube|content|brand|post|posting)\b/.test(s)||id==='mk'||id==='ed'||id==='ch'||id==='pb')return'content';
  if(/\b(outreach|client|sales|dm|dms|email|network|networking|work)\b/.test(s)||id==='ou')return'work';
  if(id==='st')return'study';
  return'other';
}
