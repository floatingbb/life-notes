import assert from 'node:assert/strict';
import {build} from 'esbuild';
const memory=new Map(),buckets=new Map();
globalThis.localStorage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)};
globalThis.window=new EventTarget();globalThis.location=new URL('https://days.test');
const cache=()=>{
 const rows=new Map();return {rows,async match(key){return rows.get(typeof key==='string'?key:key.url)?.clone()},async put(key,response){rows.set(typeof key==='string'?key:key.url,response.clone())},async delete(key){return rows.delete(typeof key==='string'?key:key.url)},async keys(){return [...rows.keys()].map(url=>({url}))}};
};
globalThis.caches={async open(name){if(!buckets.has(name))buckets.set(name,cache());return buckets.get(name)},async keys(){return [...buckets.keys()]},async delete(name){return buckets.delete(name)}};
const built=await build({entryPoints:['src/local-cache.ts'],bundle:true,platform:'node',format:'esm',write:false});
const local=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const opening=id=>({authenticated:true,admin:false,me:id,members:[{id,name:'synthetic'}],posts:[{id:'example',body:'synthetic'}],activity:{items:[],newPosts:0,newReplies:0}});
let requests=0;globalThis.fetch=async()=>{requests++;return new Response(new Blob(['jpeg'],{type:'image/jpeg'}),{headers:{'Content-Type':'image/jpeg'}})};
await local.rememberOpening(opening('one'));assert.equal((await local.readOpeningCache()).me,'one');assert.equal(requests,0,'A recently validated opening cache avoids network');
await Promise.all([local.cachedPhoto('/api/photo/example/0?revision=1'),local.cachedPhoto('/api/photo/example/0?revision=1')]);assert.equal(requests,1,'Same-photo concurrent reads coalesce');
await local.cachedPhoto('/api/photo/example/0?revision=1');assert.equal(requests,1,'Photo survives another render');
await local.cachedPhoto('/api/photo/example/0?revision=2');assert.equal(requests,2,'An edited image revision gets its own cache entry');
await local.rememberAccount('two');assert.equal(await local.readOpeningCache(),null);await local.cachedPhoto('/api/photo/example/0?revision=1');assert.equal(requests,3,'Another account cannot reuse private photos');
await local.rememberOpening(opening('two'));const session=JSON.parse(memory.get('our-days-cache-account'));memory.set('our-days-cache-account',JSON.stringify({...session,verifiedAt:Date.now()-16*60000}));
assert.equal(await local.readOpeningCache(true),null,'Expired private content stays hidden on the cover');
assert.equal(requests,3,'The cover does not wake the database');
globalThis.fetch=async()=>{requests++;return Response.json({authenticated:true,me:'two'})};assert.equal((await local.readOpeningCache()).me,'two');assert.equal(requests,4,'After fifteen minutes revalidate membership without rereading the journal');
memory.set('our-days-cache-account',JSON.stringify({...session,verifiedAt:Date.now()-16*60000}));globalThis.fetch=async()=>Response.json({authenticated:false});assert.equal(await local.readOpeningCache(),null);assert.equal(local.activeCacheAccount(),'');assert.equal(buckets.size,0,'Revoked sessions clear private copies');
await local.rememberOpening(opening('one'));memory.set('our-days-draft-one','unsent');await local.clearLocalCache(false);assert.equal(memory.get('our-days-draft-one'),'unsent');assert.equal(local.activeCacheAccount(),'one');assert.equal(await local.readOpeningCache(),null);
const bucket=await caches.open('our-days-cache-v1-one');await bucket.put('https://days.test/__ourdays_cache__/old',new Response('old',{headers:{'x-bytes':String(50*1024*1024),'x-saved-at':String(Date.now()-1000)}}));
globalThis.fetch=async()=>new Response('jpeg',{headers:{'Content-Type':'image/jpeg'}});await local.cachedPhoto('/api/photo/new/0');assert.equal(await bucket.match('https://days.test/__ourdays_cache__/old'),undefined,'Oldest cache data is evicted at the 50 MB limit');
const oldNow=Date.now;try{Date.now=()=>oldNow()+8*86400000;let fetched=0;globalThis.fetch=async()=>{fetched++;return new Response('jpeg',{headers:{'Content-Type':'image/jpeg'}})};await local.cachedPhoto('/api/photo/new/0');assert.equal(fetched,1,'Seven-day-old cached photos expire')}finally{Date.now=oldNow}
await local.clearLocalCache();assert.equal(local.activeCacheAccount(),'');assert.equal(buckets.size,0);assert.equal(memory.get('our-days-draft-one'),'unsent');
console.log('PASS: account isolation, bounded cache, seven-day expiry, fifteen-minute identity revalidation, image revision/deduplication, revocation, and clearing preserve drafts.');

await local.rememberAccount("one");const query="view=memory&month=2026-01";const result={me:"one",posts:[{id:"example",body:"synthetic"}],months:["2026-01"],nextCursor:""};let version=local.cacheGeneration();await local.rememberMemory(query,"one",result,version);assert.deepEqual(await local.readMemoryCache(query,"one"),result);assert.equal(await local.readMemoryCache(query,"two"),null);assert.equal(await local.readMemoryCache("view=memory&month=2026-02","one"),null);const time=Date.now;try{Date.now=()=>time()+16*60000;assert.equal(await local.readMemoryCache(query,"one"),null)}finally{Date.now=time}await local.invalidateMemoryCache();assert.equal(await local.readMemoryCache(query,"one"),null);await local.rememberMemory(query,"one",result,version);assert.equal(await local.readMemoryCache(query,"one"),null,"An old in-flight response cannot refill an invalidated cache");version=local.cacheGeneration();await local.rememberMemory(query,"one",result,version);await local.invalidateJournalCache();assert.equal(await local.readMemoryCache(query,"one"),null,"Mutations invalidate saved filters including favorites");await local.clearLocalCache();assert.equal(memory.get("our-days-draft-one"),"unsent");
