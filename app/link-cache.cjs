const fs=require('node:fs/promises')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {address,preview}=require('./links.cjs')
const {useOpenUnfurl}=require('./link-policy.cjs')

const lifetime=7*24*3600*1000
const hash=value=>createHash('sha256').update(value).digest('hex')

function linkCache(dir,storage,fetchPreview=preview){
  const requests=new Map()
  let generation=0,writing=Promise.resolve()
  const enqueue=work=>writing=writing.then(work).catch(()=>{})
  async function files(){
    const names=(await fs.readdir(dir)).filter(n=>/^[a-f0-9]{64}\.card$/.test(n))
    return Promise.all(names.map(async name=>{
      const file=path.join(dir,name)
      const {size,mtimeMs}=await fs.stat(file)
      return {file,size,mtimeMs}
    }))
  }
  async function prune(){
    let total=0,count=0
    for(const entry of (await files()).sort((a,b)=>b.mtimeMs-a.mtimeMs)){
      total+=entry.size
      if(++count>128||total>32*1024*1024||Date.now()-entry.mtimeMs>=lifetime)await fs.unlink(entry.file)
    }
  }
  async function load(url,host,file,epoch){
    try{
      const info=await fs.stat(file)
      if(Date.now()-info.mtimeMs<lifetime&&info.size<4*1024*1024){
        const card=JSON.parse(storage.decryptString(await fs.readFile(file)))
        if(card.title||card.description)return card
      }
    }catch{ /* Missing or unreadable cache entries are replaced on success. */ }
    const card=await fetchPreview(url,{portalHost:host})
    await enqueue(async()=>{
      if(epoch!==generation||!storage.isEncryptionAvailable())return
      await fs.mkdir(dir,{recursive:true})
      await fs.writeFile(file,storage.encryptString(JSON.stringify(card)))
      await prune()
    })
    return card
  }
  return {
    async get(value,host,user,automatic=false){
      const url=address(value)
      if(!useOpenUnfurl(url,host)){
        if(automatic)throw Error('Для этой ссылки требуется подтверждение')
        return fetchPreview(url.href,{portalHost:host})
      }
      const key=hash(JSON.stringify([host,user,url.href]))
      if(!requests.has(key)){
        const request=load(url.href,host,path.join(dir,key+'.card'),generation).finally(()=>{
          if(requests.get(key)===request)requests.delete(key)
        })
        requests.set(key,request)
      }
      return requests.get(key)
    },
    clear(){
      generation++
      requests.clear()
      return enqueue(async()=>{
        for(const entry of await files())await fs.unlink(entry.file)
      })
    }
  }
}
module.exports={linkCache}
