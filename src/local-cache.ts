const PREFIX='our-days-cache-v1-';
const ACTIVE='our-days-cache-account';
const MAX_BYTES=50*1024*1024;
const MAX_AGE=7*86400000;
const VERIFY_AGE=15*60000;
let generation=0;
let writes:Promise<unknown>=Promise.resolve();
const photos=new Map<string,Promise<Blob>>();
function account(){try{return JSON.parse(localStorage.getItem(ACTIVE)||'null')}catch{return null}}
export function activeCacheAccount(){return account()?.id||''}
function supported(){return typeof caches!=='undefined'&&typeof location!=='undefined'}
function key(path:string){return new URL('/__ourdays_cache__/'+encodeURIComponent(path),location.origin).href}
async function cacheFor(id:string){return caches.open(PREFIX+id)}
async function read(path:string){
 const id=activeCacheAccount(),version=generation;
 if(!id||!supported())return null;
 try{
  const cache=await cacheFor(id),response=await cache.match(key(path));
  if(!response)return null;
  if(Date.now()-Number(response.headers.get('x-saved-at'))>MAX_AGE){await cache.delete(key(path));return null}
  const copy=response.clone();
  writes=writes.catch(()=>{}).then(async()=>{
   if(version!==generation||id!==activeCacheAccount())return;
   const headers=new Headers(response.headers);headers.set('x-last-used',String(Date.now()));
   await cache.put(key(path),new Response(copy.body,{headers}));
  }).catch(()=>{});
  return response;
 }catch{return null}
}
async function save(path:string,body:Blob|string,type:string){
 const id=activeCacheAccount(),version=generation;
 if(!id||!supported())return;
 const blob=typeof body==='string'?new Blob([body],{type}):body;
 if(blob.size>MAX_BYTES)return;
 const operation=writes.catch(()=>{}).then(async()=>{
  if(version!==generation||id!==activeCacheAccount())return;
  const cache=await cacheFor(id);
  await cache.delete(key(path));
  await cache.put(key(path),new Response(blob,{headers:{'Content-Type':type,'x-saved-at':String(Date.now()),'x-bytes':String(blob.size),'x-last-used':String(Date.now())}}));
  let total=0;
  const entries=[];
  for(const request of await cache.keys()){
   const response=await cache.match(request);
   const bytes=Number(response?.headers.get('x-bytes'))||0;
   entries.push({request,bytes,at:Number(response?.headers.get('x-last-used')||response?.headers.get('x-saved-at'))||0,savedAt:Number(response?.headers.get('x-saved-at'))||0});total+=bytes;
  }
  entries.sort((a,b)=>a.at-b.at);
  for(const entry of entries){
   if(total<=MAX_BYTES&&Date.now()-entry.savedAt<=MAX_AGE)continue;
   await cache.delete(entry.request);total-=entry.bytes;
  }
 });
 writes=operation;
 try{await operation}catch{try{await caches.delete(PREFIX+id)}catch{}}
}
export async function clearLocalCache(forgetAccount=true){
 generation++;photos.clear();
 if(forgetAccount)try{localStorage.removeItem(ACTIVE)}catch{}
 await writes.catch(()=>{});
 if(supported())for(const name of await caches.keys())if(name.startsWith(PREFIX))await caches.delete(name);
 if(typeof window!=='undefined')window.dispatchEvent(new Event('our-days-cache-cleared'));
}
export async function rememberAccount(id:string){
 if(!/^[A-Za-z0-9_-]{1,80}$/.test(id))return;
 const previous=account();
 if(previous&&previous.id!==id)await clearLocalCache();
 try{localStorage.setItem(ACTIVE,JSON.stringify({id,verifiedAt:Date.now()}))}catch{}
}
export async function rememberOpening(data:any){
 if(!data?.authenticated||!data.me)return;
 if(activeCacheAccount()!==data.me)await rememberAccount(data.me);
 const {fromCache,cacheSavedAt,...safe}=data;
 await save('opening',JSON.stringify(safe),'application/json');
}
export async function readOpeningCache(localOnly=false){
 const session=account(),cached=await read('opening');
 if(!session||!cached)return null;
 try{
  const age=Date.now()-session.verifiedAt;
  if(!Number.isFinite(age)||age<0||age>VERIFY_AGE){
   if(localOnly)return null;
   const response=await fetch('/api/access',{cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(!response.ok)return null;
   const access=await response.json();
   if(!access.authenticated||access.me!==session.id){await clearLocalCache();return null}
   await rememberAccount(session.id);
  }
  const data=await cached.json();
  if(data.me!==session.id||!data.authenticated)return null;
  return {...data,fromCache:true,cacheSavedAt:Number(cached.headers.get('x-saved-at'))};
 }catch{return null}
}
export async function invalidateJournalCache(){
 const id=activeCacheAccount();
 generation++;
 await writes.catch(()=>{});
 if(id&&supported())try{
  const cache=await cacheFor(id);
  for(const request of await cache.keys())if(request.url===key('opening')||isMemoryKey(request.url))await cache.delete(request);
 }catch{}
 if(typeof window!=='undefined')window.dispatchEvent(new Event('our-days-journal-changed'));
}
const MEMORY_AGE=15*60000;
function isMemoryKey(url:string){return decodeURIComponent(new URL(url).pathname).startsWith('/__ourdays_cache__/memory:')}
export function cacheGeneration(){return generation}
export async function readMemoryCache(query:string,viewer:string){
 if(activeCacheAccount()!==viewer)return null;
 const cached=await read('memory:'+query);
 if(!cached||Date.now()-Number(cached.headers.get('x-saved-at'))>MEMORY_AGE)return null;
 try{const data=await cached.json();return data.me===viewer?data:null}catch{return null}
}
export async function rememberMemory(query:string,viewer:string,data:any,version:number){
 if(activeCacheAccount()!==viewer||data.me!==viewer||version!==generation)return;
 await save('memory:'+query,JSON.stringify(data),'application/json');
}
export async function invalidateMemoryCache(){
 generation++;
 await writes.catch(()=>{});
 const id=activeCacheAccount();
 if(!id||!supported())return;
 try{
  const cache=await cacheFor(id);
  for(const request of await cache.keys())if(isMemoryKey(request.url))await cache.delete(request);
 }catch{}
}
export async function removeCachedPhotos(){
 generation++;photos.clear();await writes.catch(()=>{});
 const id=activeCacheAccount();
 if(!id||!supported())return;
 const cache=await cacheFor(id);
 for(const request of await cache.keys())if(request.url!==key('opening'))await cache.delete(request);
}
export async function cachedPhoto(src:string,force=false){
 const id=activeCacheAccount(),version=generation;
 const url=new URL(src,location.origin);url.searchParams.delete('_imageRetry');
 const path='photo:'+url.pathname+url.search;
 const pendingKey=id+' '+path;
 if(!force&&photos.has(pendingKey))return photos.get(pendingKey)!;
 const task=(async()=>{
  const cached=force?null:await read(path);
  if(cached)return cached.blob();
  const response=await fetch(src,{cache:'no-store'});
  if(!response.ok){
   if(response.status===401)await clearLocalCache();
   throw Error('图片暂时无法读取');
  }
  if(!response.headers.get('content-type')?.startsWith('image/'))throw Error('图片格式不正确');
  const blob=await response.blob();
  if(id===activeCacheAccount()&&version===generation)await save(path,blob,blob.type);
  return blob;
 })().finally(()=>photos.delete(pendingKey));
 photos.set(pendingKey,task);return task;
}
export function canCachePhoto(src:string){return supported()&&!!activeCacheAccount()&&src.startsWith('/api/photo/')}
