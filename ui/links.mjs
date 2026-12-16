import {chatTokens} from './format.mjs'

export function webLink(value){
  try{
    const u=new URL(value)
    return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=3000?u.href:''
  }catch{return ''}
}
export function firstLink(text){
  if(!/https:\/\//i.test(text))return ''
  function walk(items,depth=0){
    if(!Array.isArray(items)||depth>32)return ''
    for(const t of items){
      if(t.type==='link'&&webLink(t.href))return webLink(t.href)
      const inner=walk(t.tokens||t.items,depth+1)
      if(inner)return inner
    }
    return ''
  }
  return walk(chatTokens(text))
}
export function portalLink(m,urls={}){
  const p=m.params||m.PARAMS||{}
  const id=p.URL_ID||p.urlId||p.url_id||m.urlId||m.url_id
  const ref=urls[Array.isArray(id)?id[0]:id]
  const attach=[p.ATTACH||p.attach].flat().flatMap(a=>a?.BLOCKS||a?.blocks||[]).flatMap(b=>b.LINK||b.link||[])
  const options=[m.url,m.urlPreview,m.richLink,m.linkPreview,m.link,p.URL,p.URL_PREVIEW,p.urlPreview,ref,...attach].flat()
  for(const entry of options){
    if(!entry||typeof entry!=='object')continue
    const raw=entry.url||entry.URL||entry.link||entry.LINK||entry.href
    const url=raw?webLink(raw):firstLink(m.text||m.message||'')
    if(!url)continue
    const clean=(v,n)=>typeof v==='string'?v.replace(/<[^>]*>/g,'').trim().slice(0,n):''
    const title=clean(entry.title||entry.TITLE||entry.NAME||entry.name,160)
    const description=clean(entry.description||entry.DESCRIPTION||entry.desc||entry.DESC,340)
    if(title||description)return {url,title,description}
  }
}
