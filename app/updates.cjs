const {createHash,randomUUID}=require('node:crypto')
const fs=require('node:fs/promises')
const path=require('node:path')
const {spawn}=require('node:child_process')

const repo='sava5621/TeleBit24'
const assetName='TeleBit24-Setup-x64.exe'
const latest='https://api.github.com/repos/'+repo+'/releases/latest'
const versionRE=/^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/
function isNewer(version,current){
  if(!versionRE.test(version)||!versionRE.test(current))return false
  const a=version.split('.').map(Number),b=current.split('.').map(Number)
  for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i]
  return false
}
function releaseInfo(data,current){
  if(!data||data.draft||data.prerelease||!data.tag_name?.startsWith('v'))return null
  const version=data.tag_name.slice(1)
  if(!isNewer(version,current))return null
  const asset=data.assets?.find(a=>a.name===assetName)
  const url='https://github.com/'+repo+'/releases/download/v'+version+'/'+assetName
  if(!asset||asset.state!=='uploaded'||asset.browser_download_url!==url||
    !Number.isSafeInteger(asset.size)||asset.size<=0||asset.size>512*1024*1024||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest))throw Error('Для релиза нет проверяемого установщика Windows')
  return {version,size:asset.size,digest:asset.digest,url}
}
async function request(url,signal,get=fetch){
  for(let redirects=0;redirects<5;redirects++){
    const u=new URL(url)
    if(u.protocol!=='https:'||u.port||u.username||u.password||
       !['api.github.com','github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(u.hostname))throw Error('Недопустимый адрес загрузки')
    const response=await get(u,{headers:{'User-Agent':'TeleBit24-Updater'},redirect:'manual',credentials:'omit',signal})
    if(![301,302,303,307,308].includes(response.status))return response
    await response.body?.cancel()
    url=new URL(response.headers.get('location'),u).href
  }
  throw Error('Не удалось получить релиз')
}
async function download(info,dir,progress,get=fetch){
  const res=await request(info.url,AbortSignal.timeout(600000),get)
  if(!res.ok||!res.body)throw Error('Загрузка обновления не удалась')
  await fs.mkdir(dir,{recursive:true})
  const dest=path.join(dir,randomUUID()+'.exe'),temp=dest+'.part'
  const hash=createHash('sha256')
  let size=0,last=-1
  const out=await fs.open(temp,'wx')
  try{
    try{
      for await(const chunk of res.body){
        size+=chunk.length
        if(size>info.size)throw Error('Неверный размер обновления')
        hash.update(chunk)
        await out.writeFile(chunk)
        const percent=Math.floor(100*size/info.size)
        if(percent!==last){last=percent;progress(percent)}
      }
      if(size!==info.size||'sha256:'+hash.digest('hex')!==info.digest)throw Error('Не совпала контрольная сумма обновления')
    }finally{await out.close()}
    await fs.rename(temp,dest)
    return dest
  }catch(e){await fs.unlink(temp).catch(()=>{});throw e}
}
function updater(app,prefs,save,publish){
  const dir=path.join(app.getPath('userData'),'updates')
  const current=app.getVersion()
  let state={current,auto:prefs.autoUpdates!==false,phase:'idle'},info=null,locked=false
  const set=patch=>{state={...state,...patch};publish({type:'updates',state});return state}
  async function check(){
    if(locked)return state
    locked=true
    set({phase:'checking',error:''})
    try{
      const response=await request(latest,AbortSignal.timeout(18000))
      if(!response.ok)throw Error('GitHub недоступен')
      const data=await response.json()
      info=releaseInfo(data,current)
      prefs.checked=Date.now();save()
      return set({phase:info?'available':'latest',version:info?.version,size:info?.size})
    }catch{
      return set({phase:info?'available':'error',error:'Не удалось проверить релиз GitHub. Повторите позже.'})
    }finally{locked=false}
  }
  async function install(){
    if(locked||!info||!app.isPackaged)throw Error('Сначала проверьте обновления')
    locked=true
    set({phase:'downloading',progress:0,error:''})
    try{
      const exe=await download(info,dir,progress=>set({progress}))
      const child=spawn(exe,['/UPDATE'],{detached:true,stdio:'ignore',cwd:dir,windowsHide:false})
      await new Promise((ok,no)=>{child.once('spawn',ok);child.once('error',no)})
      child.unref()
      app.quit()
    }catch{
      locked=false
      return set({phase:'available',error:'Установка остановлена. Проверьте соединение и место на диске. Повреждённые файлы не запускаются.'})
    }
  }
  function start(){
    if(!app.isPackaged||app.commandLine.hasSwitch('user-data-dir'))return
    fs.readdir(dir).then(names=>Promise.allSettled(names.filter(n=>/^[a-f0-9-]{36}\.exe(?:\.part)?$/.test(n)).map(n=>fs.unlink(path.join(dir,n))))).catch(()=>{})
    const daily=()=>{if(state.auto&&(!prefs.checked||Date.now()-prefs.checked>=86400000))check()}
    setTimeout(daily,12000).unref()
    setInterval(daily,86400000).unref()
  }
  return {start,check,install,status:()=>state,automatic(value){prefs.autoUpdates=!!value;save();return set({auto:!!value})}}
}
module.exports={updater,releaseInfo,request,download,isNewer,assetName,repo}
