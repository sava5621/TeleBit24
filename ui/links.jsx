import {useEffect,useMemo,useRef,useState} from 'react'
import {Globe,LoaderCircle,ArrowUpRight} from 'lucide-react'
import {firstLink} from './links.mjs'
import {follow} from './common'
import {taskUrl} from './features.mjs'
import {useOpenUnfurl} from '../app/link-policy.cjs'
export function LinkPreview({s,text,meta,automatic=false}){
  const url=useMemo(()=>firstLink(text)||meta?.url,[text,meta])
  if(!url||taskUrl(url,s.host))return null
  return <LinkCard key={url} {...{s,url,meta,automatic}}/>
}
function LinkCard({s,url,meta,automatic}){
  const card=useRef()
  const [result,set]=useState(null)
  const parsed=new URL(url),host=parsed.hostname
  const external=useOpenUnfurl(parsed,s.host)
  const key=url.split('#')[0]
  const supplied=meta?.url?.split('#')[0]===key&&meta
  const cached=s.linkCache?.get(key)
  const data=supplied||result||(cached?.until>Date.now()&&cached)
  const ready=data?.title||data?.description
  const auto=automatic&&external&&s.autoLinks
  async function load(visible=false){
    set({pending:true})
    try{
      const info=await window.telebit24.call('linkPreview',{url,automatic:visible})
      if(s.closed)return
      const cache=s.linkCache??=new Map()
      if(cache.size>=20)cache.delete(cache.keys().next().value)
      cache.set(key,{...info,until:Date.now()+3600000})
      set(info)
    }catch{set({error:true})}
  }
  const observe=auto&&!data
  useEffect(()=>{
    if(!observe)return
    let visible=false,timer
    function schedule(){
      clearTimeout(timer)
      if(visible&&!document.hidden)timer=setTimeout(()=>{if(!s.closed)load(true)},140)
    }
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule()})
    observer.observe(card.current.closest('.bubble')||card.current)
    document.addEventListener('visibilitychange',schedule)
    return ()=>{clearTimeout(timer);observer.disconnect();document.removeEventListener('visibilitychange',schedule)}
  },[observe,url,s])
  const hint=external?'Предпросмотр через OpenUnfurl с резервной загрузкой с сайта':'Загрузить с сайта '+host+' без данных аккаунта'
  const loading=data?.pending||observe
  const label=data?.error?'Нет описания · Повторить':loading?'Загрузка…':external?'Предпросмотр через OpenUnfurl':'Загрузить предпросмотр'
  return <button ref={card} className="link-card" disabled={!!loading} aria-busy={!!loading} title={ready?url:hint}
    data-source={ready?(data.source||'bitrix24'):undefined} onClick={ready?()=>follow(s,url):()=>load()}>
    <span><b>{loading?<LoaderCircle className="spin" size={14}/>:<Globe size={14}/>}{host}{ready&&<ArrowUpRight size={14}/>}</b>
    <strong>{ready?data.title||host:label}</strong>
    {data?.description&&<span>{data.description}</span>}</span>
    {data?.image&&<img alt="" src={data.image}/>}
  </button>
}
