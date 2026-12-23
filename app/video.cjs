const {randomUUID}=require('node:crypto')
const path=require('node:path')
const types={
  mp4:'video/mp4',m4v:'video/mp4',mov:'video/quicktime',webm:'video/webm',mkv:'video/x-matroska',
  ogv:'video/ogg',avi:'video/x-msvideo',mpg:'video/mpeg',mpeg:'video/mpeg','3gp':'video/3gpp'
}

// Only the app's local player receives these temporary handles. Cookies stay in the portal partition.
function videoStreams(fetch){
  const active=new Map()
  function open(url,name){
    const src='telebit-video://media/'+randomUUID()
    const ext=path.extname(String(name||'')).slice(1).toLowerCase()
    active.set(src,{url,mime:types[ext],controller:new AbortController()})
    return src
  }
  function close(src){
    active.get(src)?.controller.abort()
    active.delete(src)
  }
  async function handle(request){
    const stream=active.get(request.url)
    if(!stream||request.method!=='GET')return new Response(null,{status:404})
    const range=request.headers.get('range')
    if(range&&!/^bytes=(?:\d+-\d*|-\d+)$/.test(range))return new Response(null,{status:416})
    try{
      const response=await fetch(stream.url,{
        signal:AbortSignal.any([stream.controller.signal,request.signal]),
        credentials:'include',headers:range?{Range:range}:{}
      })
      const type=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()||''
      if(![200,206].includes(response.status)||!response.body||/^(?:text\/|application\/(?:json|xml|xhtml))/.test(type)){
        await response.body?.cancel()
        return new Response(null,{status:response.status===416?416:502})
      }
      const headers=new Headers({
        'Content-Type':stream.mime||(/^video\/[\w.+-]+$/.test(type)?type:'application/octet-stream'),
        'Cache-Control':'no-store'
      })
      for(const field of ['content-range','accept-ranges','content-length']){
        if(field==='content-length'&&response.headers.has('content-encoding'))continue
        const value=response.headers.get(field)
        if(value)headers.set(field,value)
      }
      return new Response(response.body,{status:response.status,headers})
    }catch{return new Response(null,{status:502})}
  }
  return {open,close,handle,clear:()=>{for(const src of active.keys())close(src)}}
}
module.exports={videoStreams}
