const fs=require('node:fs/promises')
const path=require('node:path')
const {pipeline}=require('node:stream/promises')
const {randomUUID}=require('node:crypto')

function attachmentName(value){
  let name=path.win32.basename(String(value||'')).normalize('NFC')
    .replace(/[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_').trim().replace(/[. ]+$/,'')
  if(!name)return 'Вложение'
  if(/^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i.test(name)||/^desktop\.ini$/i.test(name))name='_'+name
  const ext=path.extname(name).slice(0,32)
  if(name.length>190)name=name.slice(0,190-ext.length).replace(/[\ud800-\udbff]$/,'')+ext
  return name
}

// Both operations fail if another download won the same name.
async function finish(temp,dir,name){
  const {name:base,ext}=path.parse(name)
  for(let i=0;;i++){
    const dest=path.join(dir,i?base+' ('+i+')'+ext:name)
    try{
      try{await fs.link(temp,dest)}
      catch(e){
        if(!['EPERM','ENOTSUP','EOPNOTSUPP','ENOSYS','EXDEV','EINVAL'].includes(e.code))throw e
        await fs.copyFile(temp,dest,fs.constants.COPYFILE_EXCL)
      }
      return dest
    }catch(e){if(e.code!=='EEXIST')throw e}
  }
}

function createDownloads(app,shell){
  const recent=new Map()
  async function save(response,filename){
    if(!response.ok||!response.body||response.status===206||/^text\/html\b/i.test(response.headers.get('content-type')||'')){
      await response.body?.cancel().catch(()=>{})
      throw Error('Нет доступа к файлу')
    }
    const dir=path.join(app.getPath('downloads'),'Битрикс')
    const id=randomUUID(),temp=path.join(dir,'.'+id+'.part')
    let handle
    try{
      await fs.mkdir(dir,{recursive:true})
      handle=await fs.open(temp,'wx')
      const out=handle.createWriteStream()
      await pipeline(response.body,out)
      const length=response.headers.get('content-length')
      if(length!==null&&!response.headers.has('content-encoding')&&Number(length)!==out.bytesWritten)
        throw Error('Incomplete file')
      // Mark downloaded attachments as internet files where the volume supports Windows streams.
      if(process.platform==='win32')await fs.writeFile(temp+':Zone.Identifier','[ZoneTransfer]\r\nZoneId=3\r\n')
        .catch(e=>{if(!['EINVAL','ENOTSUP','EOPNOTSUPP','ENOENT','ENOSYS'].includes(e.code))throw e})
      const dest=await finish(temp,dir,attachmentName(filename))
      if(recent.size>=64)recent.delete(recent.keys().next().value)
      recent.set(id,dest)
      return {id,name:path.basename(dest)}
    }catch(e){
      if(e.code==='ENOSPC')throw Error('Недостаточно места в папке загрузок')
      if(e.code==='EACCES'||e.code==='EPERM')throw Error('Нет доступа к папке «Загрузки\\Битрикс»')
      throw Error('Не удалось скачать файл. Повторите попытку.')
    }finally{
      if(!handle)await response.body.cancel().catch(()=>{})
      if(handle){
        await handle.close().catch(()=>{})
        await fs.unlink(temp).catch(()=>{})
      }
    }
  }
  async function reveal(id){
    const target=recent.get(id)
    if(!target||!(await fs.stat(target).catch(()=>null))?.isFile())throw Error('Файл перемещён или удалён')
    shell.showItemInFolder(target)
  }
  return {save,reveal,clear:()=>recent.clear()}
}
module.exports={attachmentName,createDownloads}
