const fs=require('node:fs/promises')
const path=require('node:path')
const {createHash}=require('node:crypto')

// File IDs are scoped to a portal. A task attachment and a chat file may have the same number.
function transcriptStore(dir,storage){
  let pending=Promise.resolve()
  const enqueue=operation=>{
    const next=pending.then(operation)
    pending=next.catch(()=>{})
    return next
  }
  function key({host,user,id}){
    if(!host||!user||!id||typeof id!=='string'||id.length>256)throw Error('Не указан аудиофайл')
    return createHash('sha256').update(JSON.stringify([host,String(user),id])).digest('hex')
  }
  async function get(ref){
    const hash=key(ref)
    await pending
    try{
      const data=await fs.readFile(path.join(dir,hash+'.voice'))
      const row=JSON.parse(storage.decryptString(data))
      if(row.key===hash&&typeof row.text==='string'&&row.text.trim())return {text:row.text,source:row.source}
    }catch{ /* Missing or damaged entries can be transcribed again. */ }
    return null
  }
  function put(ref,{text,source}){
    const hash=key(ref)
    if(typeof text!=='string'||!text.trim()||text.length>500000||!['local','portal'].includes(source))
      throw Error('Нет готовой расшифровки')
    return enqueue(async()=>{
      if(!storage.isEncryptionAvailable())throw Error('Недоступно шифрование Windows')
      const data=storage.encryptString(JSON.stringify({key:hash,text,source}))
      await fs.mkdir(dir,{recursive:true})
      const file=path.join(dir,hash+'.voice')
      await fs.writeFile(file+'.tmp',data)
      await fs.rename(file+'.tmp',file)
    })
  }
  function clear(){
    return enqueue(async()=>{
      const files=await fs.readdir(dir).catch(e=>{if(e.code!=='ENOENT')throw e;return []})
      for(const file of files)if(/^[a-f0-9]{64}\.voice(?:\.tmp)?$/.test(file))await fs.unlink(path.join(dir,file))
    })
  }
  return {get,put,clear}
}
module.exports={transcriptStore}
