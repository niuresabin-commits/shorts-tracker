/* End-to-end encryption. The passphrase never leaves the device; the server only ever sees scrambled bytes.
   Key: PBKDF2-SHA-256 (600,000 rounds) from passphrase + a random salt -> AES-256-GCM. Each message has its own random IV,
   and the row name is bound in as "additional data", so a scrambled row cannot be swapped into another row's place. */
const enc=new TextEncoder(),dec=new TextDecoder();
export const ITER=600000;
export const b64=u8=>{let s='';for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(s)};
export const unb64=s=>{const bin=atob(s),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u};
const sub=()=>{const c=globalThis.crypto;if(!c||!c.subtle)throw new Error('This browser cannot encrypt.');return c};
export const newSalt=()=>b64(sub().getRandomValues(new Uint8Array(16)));
export async function deriveKey(passphrase,saltB64,iter=ITER){
  if(typeof passphrase!=='string'||passphrase.length<8)throw new Error('Use a passphrase of at least 8 characters.');
  const c=sub(),base=await c.subtle.importKey('raw',enc.encode(passphrase.normalize('NFKC')),'PBKDF2',false,['deriveKey']);
  return c.subtle.deriveKey({name:'PBKDF2',salt:unb64(saltB64),iterations:iter,hash:'SHA-256'},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function seal(key,rowId,value){
  const c=sub(),iv=c.getRandomValues(new Uint8Array(12));
  const ct=new Uint8Array(await c.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(String(rowId))},key,enc.encode(JSON.stringify(value))));
  return JSON.stringify({v:1,iv:b64(iv),ct:b64(ct)});
}
/* returns the value, or throws 'bad key or damaged data' (never partial output) */
export async function open(key,rowId,envelope){
  try{
    const e=JSON.parse(envelope);if(!e||e.v!==1)throw 0;
    const pt=await sub().subtle.decrypt({name:'AES-GCM',iv:unb64(e.iv),additionalData:enc.encode(String(rowId))},key,unb64(e.ct));
    return JSON.parse(dec.decode(pt));
  }catch(x){throw new Error('bad key or damaged data')}
}
