type ReadMark={entry:string,until:string};
export function createReadQueue(account:string,send:(payload:any)=>Promise<any>,onResult:(data:any)=>void,onError:()=>void){
 const key='our-days-read-queue-'+account;
 let pending:Record<string,string>={};
 try{const saved=JSON.parse(localStorage.getItem(key)||'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved))pending=saved}catch{}
 let timer:ReturnType<typeof setTimeout>|undefined,running:Promise<void>|null=null;
 function persist(){try{localStorage.setItem(key,JSON.stringify(pending))}catch{}}
 function schedule(){clearTimeout(timer);timer=setTimeout(()=>void flush(),15000)}
 async function flush():Promise<void>{
  if(running)return running;
  clearTimeout(timer);
  const entries:ReadMark[]=Object.entries(pending).filter(([entry,until])=>/^[A-Za-z0-9_-]{1,80}$/.test(entry)&&Number.isFinite(Date.parse(until))).slice(0,30).map(([entry,until])=>({entry,until}));
  if(!entries.length)return;
  running=(async()=>{
   try{
    const result=await send({action:'activitySeenBatch',entries});
    for(const mark of entries)if(pending[mark.entry]<=mark.until)delete pending[mark.entry];
    persist();onResult(result);
    if(Object.keys(pending).length)schedule();
   }catch{onError()}finally{running=null}
  })();
  return running;
 }
 function add(entry:string,until:string){
  if(!pending[entry]||pending[entry]<until)pending[entry]=until;
  persist();schedule();
 }
 function covers(entry:string,until:string){return !!pending[entry]&&pending[entry]>=until}
 function discardBefore(until:string){for(const [entry,at]of Object.entries(pending))if(at<=until)delete pending[entry];persist()}
 return {add,flush,covers,discardBefore,stop(){clearTimeout(timer)}};
}
