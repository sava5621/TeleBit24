const https=require('node:https')
const dns=require('node:dns/promises')
const ip=require('ipaddr.js')
const {Parser}=require('htmlparser2')
const {useOpenUnfurl}=require('./link-policy.cjs')

function address(value){
  const u=new URL(value)
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.href.length>3000||
     !u.hostname.includes('.')||/\.(local|internal|localhost|home|lan)\.?$/i.test(u.hostname)||ip.isValid(u.hostname))
    throw Error('Для этой ссылки предпросмотр недоступен')
  u.hash=''
  return u
}
function publicIP(value){
  const a=ip.parse(value)
  return a.range()==='unicast'&&(a.kind()==='ipv4'||a.match(ip.parse('2000::'),3))
}
function resolveTarget(ips){
  if(ips.length&&ips.every(i=>publicIP(i.address)))return ips[0]
  // Some DNS proxies map public hosts to paired synthetic benchmark addresses.
  // Require both families, a single pair and normal hostname-verified TLS.
  const v4=ips.find(i=>i.family===4),v6=ips.find(i=>i.family===6)
  if(ips.length===2&&v4&&v6&&ip.parse(v4.address).match(ip.parse('198.18.0.0'),15)&&
    ip.parse(v6.address).match(ip.parse('2001:2::'),48))return v4
  throw Error('Недоступный адрес')
}
async function target(value,lookup=dns.lookup){
  const u=address(value)
  const ips=await lookup(u.hostname,{all:true,order:'ipv4first'})
  return {u,chosen:resolveTarget(ips)}
}
async function resource({u,chosen},image,signal,hops=0){
  if(hops>3)throw Error('Слишком много перенаправлений')
  // Pin the validated address for this request, including each redirect. Never pass portal headers.
  const response=await new Promise((ok,no)=>{
    https.get(u,{agent:false,signal,family:chosen.family,autoSelectFamily:false,rejectUnauthorized:true,
      lookup:(_host,_options,done)=>done(null,chosen.address,chosen.family),
      headers:{Accept:image?'image/png,image/jpeg,image/webp':'text/html','Accept-Encoding':'identity','User-Agent':'TeleBit24-LinkPreview'}},ok).on('error',no)
  })
  const {statusCode:status,headers}=response
  if([301,302,303,307,308].includes(status)&&headers.location){
    response.destroy()
    return resource(await target(new URL(headers.location,u)),image,signal,hops+1)
  }
  const type=headers['content-type']?.split(';')[0].trim().toLowerCase()
  if(status!==200||(image?!['image/png','image/jpeg','image/webp'].includes(type):type!=='text/html')){
    response.destroy()
    throw Error('Неподдерживаемый тип содержимого')
  }
  const limit=image?1024*1024:256*1024
  let size=0
  const chunks=[]
  for await(const part of response){
    if(signal.aborted)throw Error('Таймаут')
    chunks.push(part.subarray(0,limit-size))
    size+=part.length
    if(size>=limit){if(image)throw Error('Слишком большой файл');break}
  }
  return {url:u.href,type,body:Buffer.concat(chunks)}
}
function clean(s,n){
  return typeof s==='string'?s.replace(/\s+/g,' ').trim().slice(0,n):''
}
function metadata(html,url){
  const tags=Object.create(null)
  let inTitle=false,title=''
  const parser=new Parser({
    onopentag(name,attrs){
      if(name==='body')parser.pause()
      if(name==='title')inTitle=true
      if(name==='meta'&&attrs.content){
        const id=(attrs.property||attrs.name||'').toLowerCase()
        if(id)tags[id]??=attrs.content
      }
    },
    ontext(str){if(inTitle)title+=str},
    onclosetag(name){if(name==='title')inTitle=false}
  })
  parser.end(html)
  let image=''
  const src=tags['og:image:secure_url']||tags['og:image']||tags['twitter:image']
  if(src)try{image=address(new URL(src,url)).href}catch{}
  return {title:clean(tags['og:title']||tags['twitter:title']||title,160),description:clean(tags['og:description']||tags.description||tags['twitter:description'],340),image}
}
async function openUnfurl(url,get){
  const endpoint=new URL('https://openunfurl.vercel.app/api/unfurl')
  endpoint.searchParams.set('url',url.href)
  const res=await get(endpoint,{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(4000),
    headers:{Accept:'application/json','User-Agent':'TeleBit24-LinkPreview'}})
  const limit=64*1024
  if(!res.ok||!/^application\/json\b/i.test(res.headers.get('content-type')||'')||Number(res.headers.get('content-length'))>limit){
    await res.body?.cancel()
    return null
  }
  const parts=[]
  let bytes=0
  for await(const part of res.body){
    bytes+=part.byteLength
    if(bytes>limit)return null
    parts.push(part)
  }
  const data=JSON.parse(Buffer.concat(parts).toString('utf8'))
  if(!data||data.error||data.success===false)return null
  const title=clean(data.title,160),description=clean(data.description,340)
  if(!title&&!description)return null
  return {title,description,image:typeof data.image==='string'?data.image:''}
}
async function preview(value,{portalHost='',get=fetch,lookup=dns.lookup,read=resource}={}){
  try{
    const page=await target(value,lookup)
    let card
    if(useOpenUnfurl(page.u,portalHost)){
      try{card=await openUnfurl(page.u,get)}catch{ /* Direct preview below has an independent timeout. */ }
    }
    const signal=AbortSignal.timeout(10000)
    const source=card?'openunfurl':'direct'
    if(!card){
      const {url,body}=await read(page,false,signal)
      card=metadata(body.toString('utf8'),url)
    }
    const {image,...result}=card
    if(!result.title&&!result.description)throw Error('Нет описания')
    if(image)try{
      const data=await read(await target(image,lookup),true,signal)
      result.image='data:'+data.type+';base64,'+data.body.toString('base64')
    }catch{}
    return {...result,source}
  }catch{throw Error('Сайт не предоставил предпросмотр')}
}
module.exports={preview,address,publicIP,resolveTarget,metadata}
