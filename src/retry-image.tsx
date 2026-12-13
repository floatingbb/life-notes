import {useEffect,useRef,useState} from 'react';
import {cachedPhoto,canCachePhoto} from './local-cache';
type Props={src:string,alt:string,onOpen?:()=>void,className?:string,loading?:'lazy'|'eager',version?:number};
export function versionedImage(src:string,version=0){return src.startsWith('/api/photo/')&&version?src+(src.includes('?')?'&':'?')+'revision='+version:src}
export default function RetryImage(props:Props){const src=versionedImage(props.src,props.version);
 const [allowed,allow]=useState('');
 const [saving,toggle]=useState(()=>{try{return localStorage.getItem('days-tap-photo')==='1'}catch{return false}});
 useEffect(()=>{const changed=()=>{try{toggle(localStorage.getItem('days-tap-photo')==='1')}catch{}};window.addEventListener('days-photo',changed);return()=>window.removeEventListener('days-photo',changed)},[]);
 if(saving&&props.loading!=='eager'&&src.startsWith('/api/photo/')&&allowed!==src)return <button type="button" className="tap-photo" onClick={()=>allow(src)}>点按查看 · {props.alt}</button>;
 return <ImageAttempt key={src} {...props} src={src}/>}
function ImageAttempt({src,alt,onOpen,className='',loading='lazy'}:Props){
 const [state,setState]=useState('loading'),[retry,setRetry]=useState(0);
 const actual=retry&&!src.startsWith('data:')?src+(src.includes('?')?'&':'?')+'_imageRetry='+retry:src;
 const image=useRef<HTMLImageElement>(null),[cachedUrl,setCachedUrl]=useState('');
 const useCache=canCachePhoto(src);
 useEffect(()=>{
  if(!useCache)return;
  let cancelled=false,objectUrl='',started=false;
  const load=async()=>{
   if(started)return;started=true;
   try{
    const blob=await cachedPhoto(actual,!!retry);
    if(cancelled)return;
    objectUrl=URL.createObjectURL(blob);setCachedUrl(objectUrl);
   }catch{if(!cancelled)setState('error')}
  };
  let observer:IntersectionObserver|undefined;
  if(loading==='eager'||typeof IntersectionObserver==='undefined')void load();
  else{observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){observer?.disconnect();void load()}},{rootMargin:'0px'});if(image.current)observer.observe(image.current)}
  return()=>{cancelled=true;observer?.disconnect();if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[actual,useCache,loading,retry]);
 const picture=<img ref={image} src={useCache?(cachedUrl||undefined):actual} alt={alt} loading={loading} onLoad={()=>setState('ready')} onError={()=>setState('error')} draggable={false}/>;
 return <span className={'retry-image '+className+' is-'+state}>
  {onOpen?<button type="button" className="image-open" aria-label="查看大图" disabled={state!=='ready'} onClick={onOpen}>{picture}</button>:picture}
  {state==='loading'&&<span className="image-status" role="status">图片加载中…</span>}
  {state==='error'&&<span className="image-failure"><span>这张图片暂时没加载出来</span><button type="button" className="image-retry" onClick={e=>{e.stopPropagation();setState('loading');setRetry(Date.now())}}>重新加载这张</button></span>}
 </span>;
}
