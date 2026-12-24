import {_electron as electron} from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import {model} from './speech.mjs'
const profile=path.resolve('.test-profile','media-'+Date.now())
const dir=path.resolve('.impeccable/review')
await fs.mkdir(dir,{recursive:true})
let localText
async function exercise(restarted){
const app=await electron.launch({
  colorScheme:null,executablePath:path.resolve(process.env.TELEBIT24_DIST_DIR||'release/TeleBit24','TeleBit24.exe'),
  args:['--user-data-dir='+profile,'--use-fake-device-for-media-stream'],timeout:22000
})
const page=await app.firstWindow()
const errors=[]
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
page.setDefaultTimeout(7500)
const click=name=>page.getByRole('button',{name,exact:true}).click()
const shot=async key=>page.screenshot({path:path.join(dir,key+'.png')})
try {
 await app.evaluate(({session,clipboard,nativeImage},restarted)=>{
   if(typeof clipboard.write!=='function')throw Error('Missing Electron clipboard.write')
   clipboard.write=async ([item])=>{
     const png=await item.getType('image/png')
     globalThis.imageWidth=nativeImage.createFromBuffer(Buffer.from(await png.arrayBuffer())).getSize().width
   }
   globalThis.photoLoads=0
   const ses=session.fromPartition('persist:telebit24-bitrix')
   globalThis.actions=[]
   globalThis.clip=null
   const date=new Date().toISOString()
   const users=[{id:17,name:'Демо Автор'},{id:18,name:'Демо Коллега',work_position:'Дизайнер'}]
   const messages=[
     {id:200,author_id:17,text:'Согласуем заголовок',date,params:{FILE_ID:[21]}},
     {id:201,author_id:18,text:'Описание для обсуждения',date,params:{FILE_ID:[22]}},
     {id:202,author_id:18,text:'Пожалуйста, посмотрите',date}
   ]
   const files=[
     {id:21,name:'Фото.png',type:'image',urlPreview:'/preview',urlDownload:'/original',image:{width:96,height:55},size:123},
     {id:22,name:'Пример.md',type:'file',urlDownload:'/doc',size:230}
   ]
   if(restarted)for(const id of [77,78]){
     messages.push({id:id+126,author_id:17,date,params:{FILE_ID:[id]}})
     files.push({id,name:id===78?'Голосовое.MP4':'Запись.m4a',type:id===78?'video':'audio',urlDownload:'/speech',isTranscribable:true})
   }
   ses.protocol.handle('https',async request=>{
     const url=new URL(request.url)
     if(url.hostname!=='test-telebit24.bitrix24.ru') return new Response('Unexpected host',{status:400})
     if(url.pathname==='/preview'||url.pathname==='/original'){
       const width=url.pathname==='/preview'?12:96
       if(width===96)globalThis.photoLoads++
       const photo=nativeImage.createFromBitmap(Buffer.alloc(width*55*4,255),{width,height:55})
       return new Response(photo.toJPEG(90),{headers:{'Content-Type':'image/jpeg'}})
     }
     if(url.pathname==='/')return new Response('<!doctype html><meta charset=utf-8><script>window.BX={message:k=>({USER_ID:17,USER_NAME:"Демо Автор"})[k],bitrix_sessid:()=>"test-only"}</script>',{headers:{'Content-Type':'text/html'}})
     if(url.pathname==='/picture')return new Response(Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+XwP5ZgAAAABJRU5ErkJggg=='),x=>x.charCodeAt(0)),{headers:{'Content-Type':'image/png'}})
     if(url.pathname==='/doc')return new Response('# Этапы работ\n\n**Идеи** и сроки\n\n- Съёмка\n- Вёрстка\n\n| Этап | Ответственный |\n| --- | --- |\n| Дизайн | Ирина |\n\n<script>throw Error("bad")</script>\n\n![img](https://example.invalid/a.png)\n\n[Проверка](javascript:alert(1))')
     if(url.pathname==='/audio')return new Response(globalThis.clip,{headers:{'Content-Type':'audio/mp4'}})
     if(url.pathname==='/speech'){
       globalThis.sampleRequests=(globalThis.sampleRequests||0)+1
       return new Response(globalThis.sample,{headers:{'Content-Type':'video/mp4'}})
     }
     const form=new URLSearchParams(await request.text())
     if(request.method!=='POST'||form.get('sessid')!=='test-only')return Response.json({error:'NO_AUTH_FOUND'})
     const web=url.pathname==='/bitrix/services/main/ajax.php'
     const name=web?url.searchParams.get('action'):url.pathname.slice(6,-5)
     globalThis.actions.push(name)
     if(name==='im.message.update'||name==='im.message.delete'){
       const match=form.get('MESSAGE_ID')==='207'&&(name==='im.message.update'?form.get('MESSAGE')==='Исправлено':!form.has('MESSAGE'))
       return Response.json({result:match})
     }
     const task={id:'555',responsibleId:18,createdBy:17,title:'Подготовить каталог',changedDate:date,status:2}
     if(name==='im.v2.File.upload'){
       if(globalThis.rejectClip)return Response.json({error:'UPLOAD_DENIED',error_description:'Отказ тестового сервера'})
       globalThis.clip=Uint8Array.from(atob(form.get('fields[content]')),x=>x.charCodeAt(0))
     }
     const result={
       'user.current':{ID:17,NAME:'Демо Автор'},
       'pull.config.get':{server:{server_enabled:false}},
       'im.recent.list':{items:[{id:'chat41',chat_id:41,title:'Команда дизайна',chat:{user_counter:2},counter:0,message:messages.at(-1)}]},
       'im.dialog.get':{id:41,readed_list:[]},
       'im.dialog.users.list':users,
       'im.v2.Chat.Message.list':{chatId:41,messages,users,files,reactions:[{messageId:202,reactionCounters:{like:1},reactionUsers:{like:[18]}}]},
       'im.v2.Chat.Pin.tail':{additionalMessages:[messages[2],{id:100,author_id:18,date,text:'Предыдущее закрепление'}],pins:[{id:400,messageId:202},{id:399,messageId:100}]},
       'im.v2.Chat.Message.Reaction.add':[],
       'im.v2.Chat.Message.Reaction.delete':[],
       'im.v2.File.upload':{messageId:203,file:{id:77,name:form.get('fields[name]'),type:'audio',chatId:41,isTranscribable:true,urlDownload:'/audio',size:globalThis.clip?.length}},
       'im.v2.Disk.File.transcribe':{fileId:77,status:'Pending'},
       'im.notify.get':{users,notifications:[{id:310,author_id:18,notify_type:2,notify_read:'N',date,text:'Подготовить каталог. Проверить макет [URL=/company/personal/user/17/tasks/task/view/555/]до пятницы[/URL]'}]},
       batch:form.has('cmd[detail]')?{result:{detail:{task},checklist:[]}}:{result:Object.fromEntries(['AUDITOR','CREATED_BY','ACCOMPLICE','RESPONSIBLE_ID'].map(k=>[k,{tasks:[]}]))}
     }
     if(web && name==='im.v2.Disk.File.transcribe'){
       if(form.get('fileId')==='78'&&form.get('messageId')==='204')return Response.json({status:'error',errors:[{code:'TRANSCRIPTION_NOT_ACTIVE'}]})
       if(form.get('fileId')!=='77'||form.get('chatId')!=='41'||form.get('messageId')!=='203')return Response.json({status:'error'})
       return Response.json({status:'success',data:result[name]})
     }
     return Response.json(name in result?{result:result[name]}:{error:'UNEXPECTED_METHOD'})
   })
 },restarted)
 await page.locator('#host').fill('test-telebit24')
 await click('Войти в Битрикс24')
 await page.locator('.chat-row').click()
 if(restarted){
   await page.locator('#msg-203 .transcript').filter({hasText:'Проверяем звук и расшифровку.'}).waitFor()
   const restored=page.locator('#msg-204')
   await restored.locator('.transcript').waitFor()
   assert.equal(await restored.locator('.transcript').innerText(),localText)
   await restored.getByRole('button',{name:'Скрыть текст'}).click()
   await restored.getByRole('button',{name:'Показать текст'}).click()
   assert.equal(await app.evaluate(()=>globalThis.sampleRequests||0),0)
   assert.equal(await app.evaluate(()=>globalThis.actions.includes('im.v2.Disk.File.transcribe')),false)
   await click('Меню')
   await click('Выйти из аккаунта')
   await page.locator('#host').waitFor()
   assert.deepEqual(errors,[])
   return
 }
 await page.locator('.thumbnail img').waitFor()
 await page.locator('.thumbnail').hover()
 await click('Скопировать изображение')
 await page.locator('.copy-photo.copied').waitFor()
 assert.equal(await app.evaluate(()=>globalThis.imageWidth),96)
 assert.equal(await app.evaluate(()=>globalThis.photoLoads),1)
 await click('Открыть Фото.png')
 await page.locator('.image-view img').waitFor()
 await page.waitForFunction(()=>document.querySelector('.image-view img')?.naturalWidth>0)
 await click('Увеличить')
 await page.getByRole('dialog').getByRole('button',{name:'Скопировать изображение'}).click()
 await page.getByText('Изображение скопировано').waitFor()
 assert.equal(await app.evaluate(()=>globalThis.photoLoads),2)
 await page.keyboard.press('Escape')
 await page.getByText('Пример.md').click()
 await page.locator('.md-view table').waitFor()
 assert.equal(await page.locator('.md-view script,.md-view img,.md-view a[href^="javascript:"]').count(),0)
 await shot('md-view')
 await click('Закрыть')
 await page.locator('.dialog-info').click()
 await page.getByPlaceholder('Найти участника').fill('Коллега')
 await page.locator('.members .person').getByText('Демо Коллега').waitFor()
 await shot('members')
 await page.keyboard.press('Escape')
 await click('Закреплённые сообщения')
 await page.getByText('Предыдущее закрепление').waitFor()
 await shot('pins')
 await click('Закрыть')
 await page.locator('#msg-202').getByRole('button',{name:'Поставить реакцию'}).click()
 await click('Люблю')
 await page.locator('#msg-202 .rx-bar [aria-pressed=true]').waitFor()
 await click('Люблю · 1')
 await page.locator('#msg-202 .rx-bar [aria-pressed=true]').waitFor({state:'detached'})
 await click('Записать голосовое')
 await page.locator('.record-label').getByText(/0:01/).waitFor()
 await click('Остановить и прослушать')
 await page.locator('.recording').getByRole('button',{name:'Пауза'}).click()
 await page.locator('.recording').getByRole('button',{name:'Громкость голосовых'}).click()
 await page.locator('.recording .voice-volume').waitFor()
 await page.keyboard.press('Escape')
 await page.locator('.recording .voice-volume').waitFor({state:'hidden'})
 await page.locator('.recording .voice-player').waitFor()
 await shot('recorded')
 await click('Отменить запись')
 await click('Записать голосовое')
 await page.locator('.record-label').getByText(/0:01/).waitFor()
 await page.keyboard.press('Escape')
 await click('Записать голосовое')
 await page.locator('.record-label').getByText(/0:01/).waitFor()
 await shot('recording-direct')
 assert.equal(await app.evaluate(()=>globalThis.clip),null)
 await click('Отправить голосовое')
 await page.locator('#msg-203').waitFor()
 const magic=await app.evaluate(()=>String.fromCharCode(...globalThis.clip.subarray(4,8)))
 assert.equal(magic,'ftyp')
 assert.match(await page.locator('#msg-203').innerText(),/M4A/)
 assert.equal(await page.locator('#msg-203 .save-media').count(),0)
 await click('Воспроизвести')
 await click('Пауза')
 await click('Расшифровать в Битрикс24')
 await page.getByRole('button',{name:'Битрикс24 расшифровывает…'}).waitFor()
 const event=(command,params)=>app.evaluate(({BrowserWindow},p)=>BrowserWindow.getAllWindows()[0].webContents.send('update',{type:'event',module:'im',...p}),{command,params})
 await event('fileTranscription',{fileId:77,status:'Success',transcriptText:'Проверяем звук и расшифровку.'})
 await event('addReaction',{userId:18,reaction:'redHeart',actualReactions:{reaction:{messageId:202,reactionCounters:{redHeart:2},reactionUsers:{redHeart:[18,19]}}}})
 await page.getByText('Проверяем звук и расшифровку.').waitFor()
 await click('Скрыть текст')
 assert.equal(await page.locator('#msg-203 .transcript').count(),0)
 await click('Показать текст')
 assert.equal(await page.locator('#msg-203 .transcript-btn').innerText(),'A')
 await page.getByRole('button',{name:'Люблю · 2'}).waitFor()
 await shot('media')
 await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(760,580))
 await page.waitForFunction(()=>innerWidth<800&&document.querySelector('.history').scrollTop>0)
 await page.locator('#msg-203').scrollIntoViewIfNeeded()
 await shot('media-small')
 await click('Меню')
 await page.getByRole('switch',{name:'Тёмная тема'}).click()
 await page.locator('[role="switch"][aria-checked="false"]').waitFor()
 await click('Закрыть')
 await shot('media-light')
 // Encode the model's speech sample as AAC in an MP4 container, with no speakers or microphone.
 const wave=await fs.readFile(path.join('.tools',model,'test_wavs','0.wav'))
 const encoded=await page.evaluate(async data=>{
   const ctx=new AudioContext()
   const node=ctx.createBufferSource(),out=ctx.createMediaStreamDestination()
   node.buffer=await ctx.decodeAudioData(Uint8Array.from(atob(data),x=>x.charCodeAt(0)).buffer)
   node.connect(out)
   const record=new MediaRecorder(out.stream,{mimeType:'audio/mp4;codecs=mp4a.40.2'})
   const recorded=new Promise(resolve=>record.ondataavailable=ev=>resolve(ev.data))
   node.onended=()=>record.stop()
   await ctx.resume()
   record.start();node.start()
   const blob=await recorded
   await ctx.close()
   return btoa(Array.from(new Uint8Array(await blob.arrayBuffer()),x=>String.fromCharCode(x)).join(''))
 },wave.toString('base64'))
 await app.evaluate((_,data)=>{globalThis.sample=Buffer.from(data,'base64')},encoded)
 await event('messageChat',{chatId:41,dialogId:'chat41',message:{id:204,author_id:17,params:{FILE_ID:[78]},chatId:41},
   files:[{id:78,name:'Голосовое.MP4',type:'video',urlDownload:'/speech',isTranscribable:true}]})
 const clip=page.locator('#msg-204')
 await clip.scrollIntoViewIfNeeded()
 await clip.getByText('Голосовое сообщение').waitFor()
 assert.equal(await clip.getByRole('button',{name:'Скачать файл'}).count(),0)
 await shot('voice-idle')
 await clip.getByRole('button',{name:'Воспроизвести'}).click()
 await clip.getByRole('button',{name:'Пауза'}).click()
 await clip.getByRole('button',{name:'Скорость воспроизведения 1×'}).click()
 assert.equal(await clip.locator('audio').evaluate(el=>el.playbackRate),1.5)
 await clip.getByRole('button',{name:'Громкость голосовых'}).click()
 const volume=clip.getByRole('slider',{name:'Громкость голосовых сообщений'})
 await volume.press('End')
 await volume.press('PageDown')
 await volume.press('PageDown')
 assert.equal(await clip.locator('audio').evaluate(el=>el.volume),.8)
 await shot('voice-volume')
 await clip.getByRole('button',{name:'Выключить звук'}).click()
 assert.equal(await clip.locator('audio').evaluate(el=>el.volume),0)
 await clip.getByRole('button',{name:'Включить звук'}).click()
 assert.equal(await clip.locator('audio').evaluate(el=>el.volume),.8)
 await page.keyboard.press('Escape')
 await volume.waitFor({state:'hidden'})
 await clip.getByRole('slider').press('End')
 await clip.getByRole('slider').press('Home')
 await clip.getByRole('slider').press('PageUp')
 await page.waitForFunction(()=>document.querySelectorAll('#msg-204 .waveform .heard').length>0&&
   new Set(Array.from(document.querySelectorAll('#msg-204 .waveform i'),e=>e.style.height)).size>3)
 await clip.getByRole('button',{name:'Расшифровать в Битрикс24'}).click()
 await clip.locator('.transcript').filter({hasText:/люблю/i}).waitFor({timeout:30000})
 localText=await clip.locator('.transcript').innerText()
 assert(!/На ПК|Скрыть текст/.test(await clip.innerText()))
 assert.equal(await app.evaluate(()=>globalThis.sampleRequests),1)
 await shot('local-speech')
 await click('Меню')
 await page.getByRole('switch',{name:'Тёмная тема'}).click()
 await click('Закрыть')
 await shot('local-speech-dark')
 await event('messageChat',{chatId:41,dialogId:'chat41',message:{id:205,author_id:17,params:{FILE_ID:[79]},chatId:41},
   files:[{id:79,name:'Аудио.m4a',type:'audio',urlDownload:'/speech',isTranscribable:false}]})
 await page.locator('#msg-205').getByRole('button',{name:'Расшифровать на ПК'}).waitFor()
 assert.equal(await page.locator('#msg-205').getByRole('button',{name:'Расшифровать в Битрикс24'}).count(),0)
 assert.equal(await app.evaluate(()=>globalThis.sampleRequests),1)
 const album=[81,82,83].map(id=>({id,name:'Фото-'+id+'.png',type:'image',urlDownload:'/picture',image:{width:580,height:420}}))
 await event('messageChat',{chatId:41,dialogId:'chat41',message:{id:206,author_id:17,params:{FILE_ID:[81,82,83]},chatId:41},files:album})
 const group=page.locator('#msg-206 .album')
 await group.locator('img').nth(2).waitFor()
 assert(await group.evaluate(el=>{
   const [a,b,c]=Array.from(el.querySelectorAll('.thumbnail'),t=>t.getBoundingClientRect())
   return a.height>100&&Math.abs(a.bottom-c.bottom)<1&&Math.abs(a.top-b.top)<1&&Math.abs(a.width+b.width+2-el.clientWidth)<1
 }))
 await shot('photo-album')
 await click('Открыть Фото-82.png')
 await page.locator('.image-view img[alt="Фото-82.png"]').waitFor()
 await page.keyboard.press('Escape')
 await event('messageChat',{chatId:41,dialogId:'chat41',message:{id:207,author_id:17,text:'До правки',chatId:41}})
 const own=page.locator('#msg-207 .bubble')
 await own.click({button:'right'})
 await page.getByRole('menuitem',{name:'Редактировать'}).click()
 await page.locator('textarea').fill('Исправлено')
 await click('Сохранить изменения')
 await own.getByText('Исправлено').waitFor()
 await event('messageChatUpdate',{chatId:41,messageId:207,message:{text:'Обновление с портала'}})
 await own.getByText('Обновление с портала').waitFor()
 await own.click({button:'right'})
 await page.getByRole('menuitem',{name:'Удалить'}).click()
 await page.getByRole('dialog').getByRole('button',{name:'Удалить',exact:true}).click()
 await own.getByText('Сообщение удалено').waitFor()
 // The portal sometimes sends no voice flag and no dimensions.
 await event('messageChat',{chatId:41,dialogId:'chat41',message:{id:208,author_id:17,params:{FILE_ID:[88]},chatId:41},
   files:[{id:88,name:'001.mp4',type:'video',urlDownload:'/audio'}]})
 await page.getByRole('button',{name:'Смотреть видео 001.mp4'}).click()
 await page.locator('dialog.viewer.audio audio').waitFor({state:'attached'})
 await page.locator('dialog.viewer.audio').getByRole('button',{name:'Пауза'}).click()
 assert.equal(await page.locator('dialog.viewer.audio audio').evaluate(el=>el.volume),.8)
 await page.keyboard.press('Escape')
 await app.evaluate(()=>{globalThis.rejectClip=true})
 await click('Записать голосовое')
 await page.locator('.record-label').getByText(/0:01/).waitFor()
 await page.keyboard.press('Enter')
 await page.locator('.recording').getByRole('button',{name:'Воспроизвести'}).waitFor()
 assert(await page.getByRole('button',{name:'Отправить голосовое'}).isEnabled())
 await click('Отменить запись')
 await click('Уведомления')
 await page.getByRole('link',{name:'Задача №555'}).waitFor()
 await shot('notices')
 await page.getByRole('link',{name:'Задача №555'}).click()
 await page.getByRole('heading',{name:'Подготовить каталог'}).waitFor()
 await event('notifyAdd',{id:311,text:'Новая задача /company/personal/user/18/tasks/task/view/556/',date:new Date().toISOString()})
 await click('Уведомления')
 await page.getByRole('link',{name:'Задача №556'}).waitFor()
 const actions=await app.evaluate(()=>globalThis.actions)
 for(const name of ['im.message.update','im.message.delete'])assert.equal(actions.filter(x=>x===name).length,1,name)
 assert.equal(actions.filter(x=>x==='im.v2.File.upload').length,2)
 for(const name of ['im.v2.Chat.Message.Reaction.add','im.v2.Chat.Message.Reaction.delete','im.v2.Chat.Message.list','im.v2.Chat.Pin.tail','im.notify.get'])assert.equal(actions.filter(x=>x===name).length,1,name)
 assert.equal(actions.filter(x=>x==='im.v2.Disk.File.transcribe').length,2)
 assert(!actions.some(name=>name.startsWith('tasks.task.complete')||name.includes('notify.read')))
 assert.deepEqual(errors,[])
 console.log('Isolated media, AAC / M4A / MP4, speed and seek, portal transcript push and local Russian MP4 recognition, photos, Markdown, reactions, notifications, pins and members passed.')
} catch(e) {
 console.log((await page.locator('body').innerText()).slice(-660))
 console.log(await app.evaluate(()=>globalThis.actions))
 await shot('media-failure')
 throw e
} finally {await app.close()}
}
await exercise(false)
const saved=path.join(profile,'transcripts')
const entries=await fs.readdir(saved)
assert.equal(entries.length,2)
for(const name of entries){
  const data=await fs.readFile(path.join(saved,name))
  assert(!data.includes(localText)&&!data.includes('Проверяем звук и расшифровку.'))
}
// Show the login page on the next launch so the isolated portal can be installed before login.
await fs.writeFile(path.join(profile,'portal.json'),'{}')
await exercise(true)
assert.deepEqual(await fs.readdir(saved),[])
console.log('Full restart restored portal and local transcripts offline. Explicit logout cleared both.')
