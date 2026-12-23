const {app, BrowserWindow, ipcMain, session, Menu, Tray, Notification, shell, nativeImage, nativeTheme, powerMonitor, utilityProcess, clipboard, ClipboardItem, safeStorage} = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const {Portal} = require('./portal.cjs')
const {updater}=require('./updates.cjs')
const {linkCache}=require('./link-cache.cjs')
const {transcriptStore}=require('./transcripts.cjs')
const {createDownloads}=require('./downloads.cjs')
const {videoStreams}=require('./video.cjs')
const {protocol}=require('electron')
protocol.registerSchemesAsPrivileged([{scheme:'telebit-video',privileges:{standard:true,secure:true,stream:true}}])
const {portalOrigin} = require('./transport.cjs')
const APPID = 'TeleBit24.Bitrix24.Desktop'
const root = path.join(__dirname,'..','out')
const icon = path.join(root,'mark.png')
const titleBar=()=>({height:34,color:nativeTheme.shouldUseDarkColors?'#1d3853':'#d8ecfc',symbolColor:nativeTheme.shouldUseDarkColors?'#e7f4ff':'#173e62'})
const prefsFile = path.join(app.getPath('userData'),'portal.json')
const prefs = (()=>{try { return JSON.parse(fs.readFileSync(prefsFile,'utf8')) } catch {return {}}})()
const savePrefs = ()=>fs.writeFileSync(prefsFile,JSON.stringify(prefs))
const themeBackground = ()=>nativeTheme.shouldUseDarkColors?'#17212b':'#ffffff'
function setTheme(dark) {
  const theme = dark ? 'dark' : 'light'
  fs.writeFileSync(prefsFile,JSON.stringify({...prefs,theme}))
  prefs.theme = theme
  nativeTheme.themeSource = theme
  if(process.platform==='win32')main.setTitleBarOverlay(titleBar())
  main.setBackgroundColor(themeBackground())
}
let main, tray, auth, portal, partition, quitting = false, badge = 0
const toasts = new Set()
const publish = event=>{ if (main && !main.isDestroyed()) main.webContents.send('update',event) }
const updates=updater(app,prefs,savePrefs,publish)
const previews=linkCache(path.join(app.getPath('userData'),'link-previews'),safeStorage)
const transcripts=transcriptStore(path.join(app.getPath('userData'),'transcripts'),safeStorage)
const downloads=createDownloads(app,shell)
const videos=videoStreams((url,options)=>partition.fetch(url,options))
function show() {
  if (!main) return
  if (main.isMinimized()) main.restore()
  main.show()
  main.focus()
}
const secure = {nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,webviewTag:false,allowRunningInsecureContent:false}
const isHTTPS = input=>{try {const u = new URL(input); return u.protocol === 'https:' && !u.username && !u.password} catch {return false}}
function originOf(url) {try {return new URL(url).origin} catch {return ''}}
function denyPermissions(ses) {
  ses.setPermissionRequestHandler((wc,permission,done)=>done(false))
  ses.setPermissionCheckHandler(()=>false)
}
function mediaPermissions(ses) {
  const local=wc=>!!(wc&&wc===main?.webContents&&wc.getURL().startsWith('file:')&&main.isVisible())
  ses.setPermissionCheckHandler((wc,type,origin,d)=>local(wc)&&(type==='fullscreen'||type==='media'&&d.mediaType==='audio'))
  ses.setPermissionRequestHandler((wc,type,done,d)=>{
    done(local(wc)&&d.isMainFrame!==false&&(type==='fullscreen'||type==='media'&&d.mediaTypes?.length===1&&d.mediaTypes[0]==='audio'))
  })
}
function endPortal() {
  downloads.clear()
  videos.clear()
  speechWorker?.kill()
  portal?.close()
  portal = null
  for (const n of toasts) n.close()
  toasts.clear()
  badge = 0
  setTray()
}
function cancelAuth() {
  const w = auth
  auth = null
  if (w && !w.isDestroyed()) w.destroy()
}
function setTray() {
  if (!tray) return
  tray.setToolTip('TeleBit24'+(badge?' · Непрочитанных сообщений — '+badge:''))
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'Открыть TeleBit24',click:show},
    {label:'Уведомления',type:'checkbox',checked:prefs.notify!==false,click:item=>setNotify(item.checked)},
    {type:'separator'},{label:'Выйти из приложения',click:()=>app.quit()}
  ]))
}
function setNotify(value) {
  prefs.notify = !!value
  savePrefs()
  setTray()
  publish({type:'notify',value:prefs.notify})
}
function notify({title,body,section,id}) {
  if (prefs.notify===false || !Notification.isSupported() || !portal) return
  const n = new Notification({title:String(title).slice(0,100),body:String(body).slice(0,200),icon})
  toasts.add(n)
  n.once('click',()=>{show(); publish({type:'open',section,id})})
  n.once('close',()=>toasts.delete(n))
  n.show()
}

// Evaluated only on the chosen HTTPS portal in our own sign-in partition.
// Passwords, one-time codes and cookies stay in the standard browser flow.
function getIdentity() {
  const b = window.BX
  if (!b?.message || !b.bitrix_sessid) return null
  const id = Number(b.message('USER_ID'))
  const csrf = b.bitrix_sessid()
  if (!(id > 0) || !csrf) return null
  const user = {id, name:b.message('USER_NAME') || b.message('USER_LOGIN') || 'Мой профиль'}
  let config=null
  try {
    const c=b.PULL?.getConfig?.()
    if (c?.server?.websocket_secure && c?.channels?.private?.id) config=JSON.parse(JSON.stringify(c))
  } catch { /* An older portal can still issue configuration via pull.config.get. */ }
  return {user,csrf,config}
}
function checkIdentity(read){
  const identity=read()
  const signedOut=String(window.BX?.message?.('USER_ID'))==='0'||
    !!document.querySelector('input[type="password"], form[name="form_auth"], [name="AUTH_FORM"]')
  return {identity,signedOut}
}
// Use the original login partition. Never expose session data to the chat UI.
function restoreIdentity(origin,signal){
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted()
    const w=new BrowserWindow({show:false,skipTaskbar:true,focusable:false,paintWhenInitiallyHidden:false,
      webPreferences:{...secure,session:partition,disableDialogs:true}})
    const wc=w.webContents
    let done=false,settle
    const passport='https://auth2.bitrix24.net'
    const allowed=url=>isHTTPS(url)&&[origin,passport].includes(originOf(url))
    function finish(value){
      if(done)return
      done=true
      clearTimeout(timer)
      clearTimeout(settle)
      signal.removeEventListener('abort',cancel)
      if(!w.isDestroyed())w.destroy()
      if(value===undefined)reject(Error('Портал временно недоступен'))
      else resolve(value)
    }
    const cancel=()=>finish()
    const timer=setTimeout(cancel,20000)
    signal.addEventListener('abort',cancel,{once:true})
    wc.setWindowOpenHandler(()=>({action:'deny'}))
    const guard=event=>{
      if(!event.isMainFrame||allowed(event.url))return
      event.preventDefault()
      if(isHTTPS(event.url))finish(null)
      else cancel()
    }
    wc.on('will-navigate',guard)
    wc.on('will-redirect',guard)
    wc.on('did-start-navigation',event=>{if(event.isMainFrame)clearTimeout(settle)})
    wc.on('did-navigate',(_e,url,status)=>{
      if(status>=500||status===429||!allowed(url))cancel()
      else if(status===401)finish(null)
    })
    wc.on('render-process-gone',cancel)
    w.on('closed',cancel)
    async function inspect(loaded){
      if(done)return
      // Passport may return automatically. Never inspect a page outside the selected portal.
      if(originOf(wc.getURL())!==origin){
        if(loaded&&originOf(wc.getURL())===passport)settle=setTimeout(()=>finish(null),4000)
        return
      }
      const read='('+checkIdentity.toString()+')('+getIdentity.toString()+')'
      const result=await wc.executeJavaScript(read).catch(()=>null)
      if(done||originOf(wc.getURL())!==origin)return
      if(result?.identity)finish(result.identity)
      else if(loaded){
        // A landing page can redirect after load when a saved login is available.
        settle=setTimeout(()=>result?.signedOut?finish(null):cancel(),1500)
      }
    }
    wc.on('dom-ready',()=>inspect(false))
    wc.on('did-finish-load',()=>inspect(true))
    wc.loadURL(origin+'/',{extraHeaders:'Cache-Control: no-cache\r\n'}).catch(error=>{
      if(error.code!=='ERR_ABORTED'&&error.errno!==-3)cancel()
    })
  })
}
function login(input,restore=false) {
  const origin = portalOrigin(input)
  if (auth) {auth.show(); return}
  endPortal()
  const w = auth = new BrowserWindow({width:980,height:790,minWidth:480,minHeight:540,show:false,
    title:'Вход · '+origin,icon,autoHideMenuBar:true,webPreferences:{...secure,session:partition}})
  const wc = w.webContents
  const children = new Set()
  function guard(browser, child) {
    const view = browser.webContents
    const title = ()=>{ if (!browser.isDestroyed()) browser.setTitle('Вход · '+originOf(view.getURL())) }
    browser.on('page-title-updated',e=>{ e.preventDefault(); title() })
    view.on('did-navigate',title)
    view.on('will-navigate',(e,url)=>{ if (!isHTTPS(url)) e.preventDefault() })
    view.setWindowOpenHandler(({url})=> isHTTPS(url) && !child ?
      {action:'allow',overrideBrowserWindowOptions:{autoHideMenuBar:true,webPreferences:{...secure,session:partition}}}
      : {action:'deny'})
    view.on('did-create-window',popup=>{
      children.add(popup)
      guard(popup,true)
      popup.on('closed',()=>{children.delete(popup); if (auth===w) inspect()})
    })
  }
  guard(w,false)
  const reveal = ()=>{if (auth===w && !w.isVisible()) w.show()}
  const timeout = setTimeout(reveal,restore?5000:1200)
  function fail(message) {
    if (auth!==w) return
    cancelAuth()
    publish({type:'cancel',message})
  }
  async function inspect() {
    if (auth!==w || wc.isDestroyed()) return
    if (originOf(wc.getURL())!==origin) {reveal(); return}
    const identity = await wc.executeJavaScript('('+getIdentity.toString()+')()').catch(()=>null)
    if (auth!==w || originOf(wc.getURL())!==origin) return
    if (!identity) { reveal(); return }
    try {
      const current = new Portal({origin,session:partition,identity,restore:signal=>restoreIdentity(origin,signal),send:event=>{
        if (portal===current) publish(event)
      }})
      portal = current
      prefs.host = new URL(origin).hostname
      savePrefs()
      cancelAuth()
      show()
      publish({type:'ready',host:prefs.host,user:current.user})
      current.pull.start()
      current.request('user.current').then(profile=>{
        if (portal===current && Number(profile?.ID)===current.user.id) {
          current.user.name = [profile.NAME,profile.LAST_NAME].filter(Boolean).join(' ') || current.user.name
          current.user.photo = profile.PERSONAL_PHOTO || ''
          publish({type:'profile',user:current.user})
        }
      }).catch(()=>{})
    } catch {fail('Не удалось открыть сеанс на этом портале.')}
  }
  wc.on('dom-ready',inspect)
  wc.on('did-finish-load',inspect)
  wc.on('did-navigate-in-page',(_e,_url,top)=>{if(top) inspect()})
  wc.on('did-fail-load',(_e,code,_desc,_url,top)=>{ if (top && code!==-3) fail('Не удалось открыть портал. Проверьте адрес и подключение.') })
  w.on('closed',()=>{
    clearTimeout(timeout)
    for (const child of children) if (!child.isDestroyed()) child.destroy()
    if (auth===w) { auth=null; publish({type:'cancel'}) }
  })
  w.loadURL(origin+'/').catch(err=>{ if (err.code!=='ERR_ABORTED' && err.errno!==-3) fail('Портал недоступен. Проверьте адрес и попробуйте ещё раз.') })
}

let speechWorker=null
async function localSpeech(samples) {
  if(!(samples instanceof Float32Array)||samples.length<1600||samples.length>16000*900)throw Error('Для распознавания нужна запись до 15 минут')
  if(speechWorker)throw Error('Подождите окончания предыдущей расшифровки')
  const dir=app.isPackaged?path.join(process.resourcesPath,'speech'):path.resolve(__dirname,'../.tools/speech')
  return new Promise((resolve,reject)=>{
    const worker=speechWorker=utilityProcess.fork(path.join(dir,'recognize.cjs'),[],{cwd:dir,serviceName:'Распознавание речи',stdio:'ignore'})
    const finish=(error,text)=>{
      if(speechWorker!==worker)return
      speechWorker=null
      clearTimeout(timer)
      worker.kill()
      if(error)reject(Error(error))
      else resolve(text)
    }
    const timer=setTimeout(()=>finish('Распознавание заняло слишком много времени'),240000)
    worker.once('exit',()=>finish('Модуль локальной расшифровки недоступен'))
    worker.once('message',result=>finish(result?.text?null:'Не удалось разобрать речь в записи',result?.text))
    worker.once('spawn',()=>worker.postMessage(samples))
  })
}
async function action(name,p) {
  switch(name) {
    case 'init': return {host:prefs.host||'',notify:prefs.notify!==false,user:portal?.user}
    case 'updateState': return updates.status()
    case 'updateCheck': return updates.check()
    case 'updateInstall': return updates.install()
    case 'updateAuto': return updates.automatic(p.value)
    case 'login': return login(p.host,!!p.restore)
    case 'cancel': cancelAuth(); return
    case 'logout':
      cancelAuth()
      endPortal()
      delete prefs.host
      savePrefs()
      await Promise.all([partition.clearStorageData(),transcripts.clear()])
      await partition.clearCache()
      await partition.clearAuthCache()
      await previews.clear()
      await session.defaultSession.clearCache()
      return
    case 'quit': app.quit(); return
    case 'theme': setTheme(p.dark===true); return
    case 'preference': setNotify(p.value); return
    case 'editDraft': {
      if(!['undo','redo','cut','copy','paste','selectAll'].includes(p.command))throw Error('Неизвестная команда')
      main.webContents[p.command]()
      return
    }
    case 'bell': return notify(p)
    case 'badge': badge=Number(p.count); setTray(); return
    case 'reconnect': portal?.reconnect(); return
    case 'localSpeech': return localSpeech(p.samples)
    case 'loadTranscript':
    case 'saveTranscript': {
      if(!portal||p.host!==prefs.host||String(p.user)!==String(portal.user.id))throw Error('Аккаунт изменился')
      const ref={host:prefs.host,user:portal.user.id,id:p.id}
      return name==='loadTranscript'?transcripts.get(ref):transcripts.put(ref,p)
    }
    case 'copyText':
    case 'copyCode':
      if(typeof p.text!=='string'||p.text.length>200000)throw Error('Не удалось скопировать текст')
      return clipboard.writeText(p.text)
    case 'copyImage': {
      const {bytes}=p
      if(!(bytes instanceof Uint8Array)||bytes.length<33||bytes.length>96*1024*1024)throw Error('Не удалось скопировать изображение')
      const png=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength)
      if(png.toString('hex',0,8)!=='89504e470d0a1a0a'||png.toString('ascii',12,16)!=='IHDR'||
        png.readUInt32BE(16)*png.readUInt32BE(20)>64_000_000)throw Error('Недопустимое изображение')
      const image=nativeImage.createFromBuffer(png)
      if(image.isEmpty())throw Error('Не удалось прочитать изображение')
      const item=new ClipboardItem({'image/png':new Blob([png],{type:'image/png'})})
      try{await clipboard.write([item])}
      catch{throw Error('Не удалось записать изображение в буфер обмена. Повторите попытку.')}
      return
    }
    case 'link':
      if (!isHTTPS(p.url)) throw Error('Разрешены только ссылки HTTPS')
      return shell.openExternal(p.url)
    case 'linkPreview': return previews.get(p.url,prefs.host||'',portal?.user.id||'demo',p.automatic===true)
    case 'revealDownload': return downloads.reveal(p.id)
    case 'downloadDemo':
      if(portal||!(p.bytes instanceof Uint8Array)||p.bytes.length>20*1024*1024)throw Error('Вложение недоступно')
      return downloads.save(new Response(p.bytes),p.name)
    case 'closeVideo': return videos.close(p.src)
    case 'openVideo':
    case 'preview':
    case 'download': {
      const current=portal
      if (!current) throw Error('Войдите на портал')
      const url = new URL(p.taskFile ? await current.fileLocation(p.taskFile) : p.url,current.origin)
      if(current!==portal)throw Error('Сеанс завершён')
      if (!isHTTPS(url.href)||url.origin!==portal.origin) throw Error('Ссылка на файл ведёт за пределы портала')
      if(name==='openVideo')return videos.open(url.href,p.name)
      if (name==='preview') {
        const max=(p.kind==='markdown'||p.kind==='poster'?2:p.kind==='sheet'?12:p.kind==='image'?24:48)*1024*1024
        const cancel=new AbortController()
        const timer=setTimeout(()=>cancel.abort(),60000)
        try {
          const response=await partition.fetch(url.href,{credentials:'include',signal:cancel.signal})
          if(p.kind==='poster'&&!/^image\/(?:png|webp|jpeg|gif|avif)\b/i.test(response.headers.get('content-type')))throw Error('Нет обложки')
          if (!response.ok || !response.body || /text\/html|application\/json/i.test(response.headers.get('content-type'))) throw Error('Нет доступа к файлу')
          let size=0
          const chunks=[]
          for await (const chunk of response.body) {
            size+=chunk.length
            if (size>max || Number(response.headers.get('content-length'))>max) throw Error(p.kind==='audio'?'Аудиозапись больше 48 МБ':'Файл слишком большой для просмотра. Сохраните его на компьютер.')
            chunks.push(chunk)
          }
          if (!size) throw Error('Файл пуст')
          const content=Buffer.concat(chunks)
          if(p.kind==='markdown') return content.toString('utf8')
          return new Uint8Array(content)
        } finally {clearTimeout(timer);cancel.abort()}
      }
      const response=await partition.fetch(url.href,{credentials:'include',signal:AbortSignal.timeout(120000)})
        .catch(()=>{throw Error('Не удалось скачать файл. Проверьте подключение.')})
      return downloads.save(response,p.name)
    }
    default:
      if (!portal) throw Error('Сначала войдите на портал')
      return portal.run(name,p)
  }
}
function createMain() {
  nativeTheme.themeSource = prefs.theme==='light'?'light':'dark'
  Menu.setApplicationMenu(null)
  partition = session.fromPartition('persist:telebit24-bitrix')
  session.defaultSession.protocol.handle('telebit-video',videos.handle)
  denyPermissions(partition)
  // Only the isolated sign-in session talks to the portal. Avatar requests are
  // the sole remote resources in the local renderer.
  session.defaultSession.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(details,done)=>{
    const url=new URL(details.url)
    const trusted=portal && (url.origin===portal.origin||/(^|\.)(bitrix24\.(ru|com|by|kz|eu|de|pl|in|fr|es|it|ae|vn|cn|jp)|bitrix24public\.com|bitrix\.info|1c-bitrix\.ru)$/.test(url.hostname))
    done({cancel:!(details.resourceType==='image'&&trusted&&isHTTPS(url.href))})
  })
  mediaPermissions(session.defaultSession)
  const spelling=session.defaultSession
  spelling.setSpellCheckerEnabled(true)
  if(process.platform!=='darwin'){
    const languages=['ru','en-US'].filter(lang=>spelling.availableSpellCheckerLanguages.includes(lang))
    if(languages.length)spelling.setSpellCheckerLanguages(languages)
  }
  main = new BrowserWindow({width:1240,height:830,minWidth:740,minHeight:550,show:false,icon,
    ...(process.platform==='win32'?{titleBarStyle:'hidden',titleBarOverlay:titleBar()}:{}),
    title:'TeleBit24',backgroundColor:themeBackground(),autoHideMenuBar:true,
    webPreferences:{...secure,preload:path.join(__dirname,'preload.cjs'),spellcheck:true,backgroundThrottling:false}})
  main.webContents.on('context-menu',(_event,params)=>{
    if(!params.isEditable)return
    const {x,y,misspelledWord,dictionarySuggestions,editFlags}=params
    main.webContents.send('draft-menu',{x,y,word:misspelledWord,suggestions:dictionarySuggestions||[],flags:editFlags})
  })
  if(process.platform==='win32'&&app.isPackaged){
    main.setAppDetails({appId:APPID,appIconPath:path.join(process.resourcesPath,'TeleBit24-1.8.ico'),appIconIndex:0,
      relaunchCommand:'"'+process.execPath+'"',relaunchDisplayName:'TeleBit24'})
  }
  main.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  main.webContents.on('did-start-navigation',e=>{if(e.isMainFrame&&!e.isSameDocument)videos.clear()})
  main.webContents.on('render-process-gone',videos.clear)
  main.webContents.on('will-navigate',e=>e.preventDefault())
  main.once('ready-to-show',show)
  main.on('close',e=>{
    if (!quitting && portal && tray) {e.preventDefault(); main.hide()}
    else cancelAuth()
  })
  main.on('closed',()=>{ main=null })
  ipcMain.handle('action',async(event,name,p={})=>{
    if (event.senderFrame!==main?.webContents.mainFrame) return {error:'Нет доступа'}
    try { return {value:await action(name,p)} }
    catch (e) {return {error:String(e.message||'Ошибка').replace(/(?:wss?|https?):\/\/\S+/gi,'…').slice(0,250)}}
  })
  try {
    tray = new Tray(nativeImage.createFromPath(icon).resize({width:24,height:24}))
    tray.on('click',show)
    setTray()
  } catch {tray=null}
  powerMonitor.on('resume',()=>portal?.reconnect(250))
  main.loadFile(path.join(root,'index.html'))
  updates.start()
}

app.setAppUserModelId(APPID)
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance',show)
  app.on('before-quit',()=>{quitting=true; cancelAuth(); endPortal()})
  app.on('window-all-closed',()=>app.quit())
  app.whenReady().then(createMain)
}
