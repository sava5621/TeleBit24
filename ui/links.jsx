import {useMemo,useState} from 'react'
import {Globe,LoaderCircle,ArrowUpRight} from 'lucide-react'
import {firstLink} from './links.mjs'
import {follow} from './common'
import {taskUrl} from './features.mjs'
import {useOpenUnfurl} from '../app/link-policy.cjs'
export function LinkPreview({s,text,meta}){
  const url=useMemo(()=>firstLink(text)||meta?.url,[text,meta])
  const [result,set]=useState(null)
  if(!url||taskUrl(url,s.host))return null
  const parsed=new URL(url),host=parsed.hostname
  const external=useOpenUnfurl(parsed,s.host)
  const samePage=meta&&meta.url.split('#')[0]===url.split('#')[0]
  const data=(samePage&&meta)||(result?.url===url&&result)||s.linkCache?.get(url)
  const ready=data?.title||data?.description
  async function load(){
    set({url,pending:true})
    try{
      const info={...await window.telebit24.call('linkPreview',{url}),url}
      const cache=s.linkCache??=new Map()
      if(cache.size>=20)cache.delete(cache.keys().next().value)
      cache.set(url,info)
      set(info)
    }catch{set({url,error:true})}
  }
  const hint=external?'Передать ссылку OpenUnfurl. Если сервис недоступен, загрузить страницу напрямую.':'Загрузить с сайта '+host+' без данных аккаунта'
  return <button className="link-card" disabled={data?.pending} title={ready?url:hint} data-source={ready?(data.source||'bitrix24'):undefined}
    onClick={ready?()=>follow(s,url):load}>
    {data?.image&&<img alt="" src={data.image}/>}
    <span><b>{data?.pending?<LoaderCircle className="spin" size={14}/>:<Globe size={14}/>}{host}{ready&&<ArrowUpRight size={14}/>}</b>
    <strong>{ready?data.title||host:data?.error?'Нет описания · Повторить':data?.pending?'Загрузка…':external?'Предпросмотр через OpenUnfurl':'Загрузить предпросмотр'}</strong>
    {data?.description&&<span>{data.description}</span>}</span>
  </button>
}
