/* A tiny private box in this browser (IndexedDB) for things that must not sit in plain storage: the sync key.
   The key is stored as a browser CryptoKey that cannot be read back out, only used. Nothing here leaves the device. */
const DB='dt1-vault',ST='k';
const idb=()=>new Promise((res,rej)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(ST);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
const tx=async(mode,f)=>{const d=await idb();try{return await new Promise((res,rej)=>{const t=d.transaction(ST,mode),q=f(t.objectStore(ST));t.oncomplete=()=>res(q&&q.result);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)})}finally{d.close()}};
export const vaultGet=async k=>{try{return await tx('readonly',s=>s.get(k))}catch(e){return null}};
export const vaultSet=async(k,v)=>{try{await tx('readwrite',s=>s.put(v,k));return true}catch(e){return false}};
export const vaultDel=async k=>{try{await tx('readwrite',s=>s.delete(k));return true}catch(e){return false}};
