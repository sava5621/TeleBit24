const https=require('node:https')
const dns=require('node:dns/promises')
const ip=require('ipaddr.js')
const {Parser}=require('htmlparser2')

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
async function resource(value,image,signal,hops=0){
  const u=address(value)
  if(hops>3)throw Error('Слишком много перенаправлений')
  const ips=await dns.lookup(u.hostname,{all:true,order:'ipv4first'})
  const chosen=resolveTarget(ips)
  // Pin the validated address for this request, including each redirect. Never pass portal headers.
  const response=await new Promise((ok,no)=>{
    https.get(u,{agent:false,signal,family:chosen.family,autoSelectFamily:false,rejectUnauthorized:true,
      lookup:(_host,_options,done)=>done(null,chosen.address,chosen.family),
      headers:{Accept:image?'image/png,image/jpeg,image/webp':'text/html','Accept-Encoding':'identity','User-Agent':'TeleBit24-LinkPreview'}},ok).on('error',no)
  })
  const {statusCode:status,headers}=response
  if([301,302,303,307,308].includes(status)&&headers.location){
    response.destroy()
    return resource(new URL(headers.location,u),image,signal,hops+1)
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
  const clean=(s,n)=>String(s||'').replace(/\s+/g,' ').trim().slice(0,n)
  let image=''
  const src=tags['og:image:secure_url']||tags['og:image']||tags['twitter:image']
  if(src)try{image=address(new URL(src,url)).href}catch{}
  return {title:clean(tags['og:title']||tags['twitter:title']||title,160),description:clean(tags['og:description']||tags.description||tags['twitter:description'],340),image}
}
async function preview(value){
  const signal=AbortSignal.timeout(10000)
  try{
    const {url,body}=await resource(value,false,signal)
    const {image,...result}=metadata(body.toString('utf8'),url)
    if(!result.title&&!result.description)throw Error('Нет описания')
    if(image)try{
      const data=await resource(image,true,signal)
      result.image='data:'+data.type+';base64,'+data.body.toString('base64')
    }catch{}
    return result
  }catch{throw Error('Сайт не предоставил предпросмотр')}
}
module.exports={preview,address,publicIP,resolveTarget,metadata}
