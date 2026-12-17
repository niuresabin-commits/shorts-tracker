/* Remembers ONE file you chose (the Mac helper's calendar file) so you do not have to pick it again.
   Only a reference to the file is kept in this browser (IndexedDB), never its contents. The browser, not this app, decides
   whether it may be read: it asks you, and you can take it back any time (Settings -> Disconnect, or the browser's site settings).
   Works where the browser offers file access (Chrome on a computer). Elsewhere the app simply picks the file by hand. */
const DB='dt1-link',ST='h',MAX=2e6;
export const linkSupported=()=>typeof window!=='undefined'&&typeof window.showOpenFilePicker==='function'&&typeof indexedDB!=='undefined';
const idb=()=>new Promise((res,rej)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(ST);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const tx=async(mode,f)=>{const d=await idb();try{return await new Promise((res,rej)=>{const t=d.transaction(ST,mode),q=f(t.objectStore(ST));t.oncomplete=()=>res(q&&q.result);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)})}finally{d.close()}};
export const hasLink=async()=>{try{return !!(await tx('readonly',s=>s.get('file')))}catch(e){return false}};
export const forgetLink=async()=>{try{await tx('readwrite',s=>s.delete('file'));return true}catch(e){return false}};
/* ask the browser to let you choose the file (needs a tap). Returns {ok,name} or {ok:false,error} */
export async function chooseLink(){
  try{
    const [h]=await window.showOpenFilePicker({multiple:false,excludeAcceptAllOption:true,types:[{description:'Calendar file (.ics)',accept:{'text/calendar':['.ics']}}]});
    return{ok:true,handle:h};
  }catch(e){return e&&e.name==='AbortError'?{ok:false,cancelled:true}:{ok:false,error:'The browser would not open that file.'}}
}
export async function saveLink(handle){try{await tx('readwrite',s=>s.put(handle,'file'));return true}catch(e){return false}}
/* read the remembered file. withTap=true only from a tap (that is when the browser may ask permission).
   state: none | ask (needs a tap) | denied | missing | big | ok */
export async function readLink({withTap=false}={}){
  let h;try{h=await tx('readonly',s=>s.get('file'))}catch(e){return{state:'none'}}
  if(!h)return{state:'none'};
  try{
    let p=await h.queryPermission({mode:'read'});
    if(p==='prompt'){if(!withTap)return{state:'ask'};p=await h.requestPermission({mode:'read'})}
    if(p!=='granted')return{state:p==='prompt'?'ask':'denied'};
    const f=await h.getFile();
    if(f.size>MAX)return{state:'big'};
    return{state:'ok',text:await f.text(),mod:f.lastModified,name:f.name};
  }catch(e){return{state:'missing'}}
}
