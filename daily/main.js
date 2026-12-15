import {firstRun,saveLog} from './core/store.js';
const out=document.getElementById('out');
try{
  const r=firstRun(localStorage);
  const s=r.meta.summary;
  out.textContent=r.meta.source==='legacy'?`Imported ${r.log.live('span').length} work sessions and ${r.log.live('legacyday').length} days. Carried-over streak: ${s.streak} days (best ${s.best}). Level ${s.level}.`:'Starting fresh: no old tracker data found on this device.';
  window.__dt={log:r.log,meta:r.meta,saved:saveLog};
}catch(e){out.textContent='Something went wrong while opening your data. Nothing was changed.';console.error(e)}
