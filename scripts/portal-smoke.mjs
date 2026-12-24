import {_electron as electron} from 'playwright-core'
import path from 'node:path'
import {testDownloads} from './test-downloads.mjs'
import {makeVideos,checkVideo} from './test-video.mjs'
import assert from 'node:assert/strict'
const profile=path.resolve('.test-profile','portal-'+Date.now())
const app = await electron.launch({
  colorScheme:null,
  executablePath:path.resolve(process.env.TELEBIT24_DIST_DIR||'release/TeleBit24','TeleBit24.exe'),
  args:['--user-data-dir='+profile],
  timeout:22000
})
try {
 const page=await app.firstWindow()
 page.setDefaultTimeout(7000)
 const checkDownload=await testDownloads(app,profile)
 const videos=await makeVideos(page)
 await app.evaluate(({session},videos)=>{
   const ses=session.fromPartition('persist:telebit24-bitrix')
   globalThis.mockRequests=[]
   globalThis.destinations=[]
   const when=new Date().toISOString()
   globalThis.videoRequests=[]
   globalThis.forwarded=[]
   const task={id:'555',responsibleId:20,createdBy:17,title:'Тестовая задача',deadline:when,changedDate:when,status:2,ufTaskWebdavFiles:['101','102'],chatId:13}
   ses.protocol.handle('https',async request=>{
     const url=new URL(request.url)
     if (url.hostname!=='test-telebit24.bitrix24.ru') return new Response('Unexpected host',{status:400})
     if(url.pathname==='/wide'||url.pathname==='/tall'){
       const bytes=Uint8Array.from(videos[url.pathname==='/wide'?0:1])
       const range=request.headers.get('range')
       globalThis.videoRequests.push(range)
       const start=Number(range?.match(/^bytes=(\d+)/)?.[1])||0
       const headers={'Content-Type':'application/octet-stream','Accept-Ranges':'bytes','Content-Length':String(bytes.length-start)}
       if(range)headers['Content-Range']='bytes '+start+'-'+(bytes.length-1)+'/'+bytes.length
       return new Response(bytes.slice(start),{headers,status:range?206:200})
     }
     if (url.pathname==='/mock') return new Response(new Uint8Array([37,80,68,70,0,254,255]),{headers:{'Content-Type':'application/pdf'}})
     if (url.pathname==='/') return new Response('<!doctype html><meta charset=utf-8><script>window.BX={message:k=>({USER_ID:17,USER_NAME:"Тест"})[k],bitrix_sessid:()=>"test-only"}</script>',{headers:{'Content-Type':'text/html'}})
     const form=new URLSearchParams(await request.text())
     if(request.method!=='POST'||form.get('sessid')!=='test-only') return Response.json({error:'NO_AUTH_FOUND'})
     const name=url.pathname.slice(6,-5)
     globalThis.mockRequests.push(name)
     if(name==='batch'&&form.has('cmd[matches]')){
       const cmd=new URLSearchParams(form.get('cmd[matches]').split('?')[1])
       if(cmd.get('filter[TITLE]')!=='Смета'||cmd.has('filter[RESPONSIBLE_ID]'))return Response.json({error:'WRONG_FILTER'})
       const second=cmd.get('start')==='50'
       return Response.json({result:{result:{matches:{tasks:[{
         id:second?'891':'890',title:second?'Смета стройки':'Смета архива',status:second?2:5,changedDate:when,responsibleId:81
       }]}},result_next:second?{}:{matches:50}}})
     }
     if(name==='im.v2.Chat.Message.send'){
       const key=Array.from(form.keys()).find(k=>/^fields\[forwardIds\]\[[0-9a-f-]{36}\]$/.test(k))
       const destination=form.get('dialogId')
       if(!key||form.get(key)!=='345'||!['chat13','25'].includes(destination)||form.has('MESSAGE'))return Response.json({error:'WRONG_FORWARD'})
       globalThis.forwarded.push(destination)
       if(destination==='25'&&globalThis.forwarded.length===2)return Response.json({error:'ACCESS_DENIED'})
       return Response.json({result:{id:null,uuidMap:{[key.split('[').at(-1).slice(0,-1)]:destination==='25'?703:702}}})
     }
     if(name==='im.message.add') {
       globalThis.destinations.push(form.get('DIALOG_ID'))
       globalThis.sentText=form.get('MESSAGE')
     }
     const result={
       'user.current':{ID:17,NAME:'Тест'},
       'user.search':[{ID:25,NAME:'Новый коллега'}],
       'pull.config.get':{server:{server_enabled:false}},
       'im.recent.list':{items:[{id:20,chat_id:12,title:'Коллега',counter:0,user:{id:20,name:'Коллега',status:'online',last_activity_date:'2020-01-01T10:00:00Z'},message:{id:345,author_id:17,text:'Привет!',date:when}}]},
       batch:form.has('cmd[chat_20]')?{result:{chat_20:{readed_list:[{user_id:20,message_id:345}]}}}:
         form.has('cmd[detail]')?{result:{detail:{task},checklist:[{ID:'37',TITLE:'Шаг один',IS_COMPLETE:'Y',PARENT_ID:2}]}}:
         form.has('cmd[file101]')?{result:{file101:{ID:'101',NAME:'Образец.pdf',SIZE:100,DOWNLOAD_URL:'/mock'},
           file102:{ID:'102',NAME:'Вертикальное.webm',SIZE:videos[1].length,DOWNLOAD_URL:'/tall'}}}:
         {result:Object.fromEntries(['AUDITOR','CREATED_BY','ACCOMPLICE','RESPONSIBLE_ID'].map(key=>[key,{tasks:[task]}]))},
       'im.dialog.get':{id:13,readed_list:[]},
       'im.v2.Chat.Pin.tail':{pins:[]},
       'im.v2.Chat.Message.list':form.get('chatId')==='13'?{chatId:13,messages:[{id:700,author_id:20,text:'Обсудим задачу?',date:when}]}:null,
       'im.dialog.messages.get':{chat_id:12,messages:[{id:345,author_id:17,text:'Привет!',date:when,params:{FILE_ID:[94,95]}}],
         files:[{id:94,name:'Презентация.MP4',type:'video',urlDownload:'/wide',size:videos[0].length},
           {id:95,name:'Неверный формат.mov',type:'video',urlDownload:'/mock'}],users:[{id:20,name:'Коллега'}]},
       'im.dialog.read':true,'im.message.add':form.get('DIALOG_ID')==='chat13'?701:346,'tasks.task.complete':{task:{...task,status:5}}
     }
     return Response.json(name in result?{result:result[name]}:{error:'UNEXPECTED_METHOD'})
   })
 },videos)
 await page.locator('#host').fill('test-telebit24')
 await page.getByText('Войти в Битрикс24').click()
 await page.locator('.chat-row [aria-label="Прочитано"]').waitFor()
 await page.locator('.chat-row').click()
 await page.locator('.bubble').getByText('Привет!').waitFor()
 assert.equal(await page.locator('.chat-row .avatar i').count(),0)
 await page.locator('.chat-row [aria-label="Прочитано"]').waitFor()
 await page.locator('.bubble [aria-label="Прочитано"]').waitFor()
 await page.screenshot({path:'.impeccable/review/video-tile.png'})
 await checkVideo(page,app)
 await page.getByRole('button',{name:'Смотреть видео Неверный формат.mov'}).click()
 const dialog=page.getByRole('dialog')
 await dialog.locator('.video-error').waitFor()
 await dialog.getByRole('button',{name:'Скачать файл'}).click()
 await checkDownload(dialog,'Неверный формат.mov',Buffer.from([37,80,68,70,0,254,255]))
 await page.keyboard.press('Escape')
 await page.getByRole('button',{name:'Меню'}).click()
 await page.getByRole('switch',{name:'Тёмная тема'}).click()
 await page.locator('[role="switch"][aria-checked="false"]').waitFor()
 await page.getByRole('button',{name:'Закрыть',exact:true}).click()
 const markdown='**Проверка отправки на локальный сервер**\n\n```js\n  items[i] = "<br>";\n```'
 await page.locator('textarea').fill(markdown)
 await page.locator('textarea').press('Enter')
 await page.locator('.bubble').getByText('Проверка отправки на локальный сервер').waitFor()
 assert.equal(await app.evaluate(()=>globalThis.sentText),markdown)
 assert.equal(await page.locator('.snippet pre').textContent(),'  items[i] = "<br>";')
 await page.locator('.chat-row [aria-label^="Отправлено"]').waitFor()
 await page.locator('.bubble').last().locator('[aria-label^="Отправлено"]').waitFor()
 await page.getByRole('button',{name:'Задачи'}).click()
 const search=page.getByPlaceholder('Поиск задач')
 await search.fill('Смета')
 await page.locator('.task-row').getByText('Смета архива').waitFor()
 await page.getByRole('button',{name:'Ещё результаты'}).click()
 await page.locator('.task-row').getByText('Смета стройки').waitFor()
 assert.equal(await page.locator('.task-row').count(),2)
 await page.screenshot({path:'.impeccable/review/task-remote.png'})
 await page.getByRole('button',{name:'Доска задач'}).click()
 assert.equal(await page.locator('.board-open').count(),2)
 await page.getByRole('button',{name:'К списку задач'}).click()
 await search.fill('')
 assert.equal(await page.locator('.task-row').count(),1)
 await page.locator('.task-row').click()
 await page.getByText('Образец.pdf').click()
 const pdf=Buffer.from([37,80,68,70,0,254,255])
 await page.getByText('Файл скачан').waitFor()
 await page.screenshot({path:'.impeccable/review/download-light.png',animations:'disabled'})
 await checkDownload(page,'Образец.pdf',pdf)
 await page.getByText('Образец.pdf').click()
 await checkDownload(page,'Образец (1).pdf',pdf)
 await checkVideo(page,app,true)
 await page.getByText('Шаг один').waitFor()
 await page.locator('.task-thread').getByText('Обсудим задачу?').waitFor()
 await page.locator('.task-thread textarea').fill('Ответ по задаче')
 await page.locator('.task-thread textarea').press('Enter')
 await page.locator('.task-thread .bubble').getByText('Ответ по задаче').waitFor()
 assert.deepEqual(await app.evaluate(()=>globalThis.destinations),['20','chat13'])
 await page.getByText('Завершить',{exact:true}).click()
 await page.getByText('Возобновить',{exact:true}).waitFor()
 await page.getByRole('button',{name:'Чаты',exact:true}).click()
 await page.locator('.chat-row').filter({hasText:'Коллега'}).click()
 await page.locator('#msg-345 .bubble').click({button:'right'})
 await page.getByRole('menuitem',{name:'Переслать'}).click()
 await page.getByRole('checkbox',{name:/Тестовая задача/}).click()
 await page.getByPlaceholder('Чат или коллега').fill('Новый коллега')
 await page.getByRole('checkbox',{name:/Новый коллега/}).click()
 await page.getByRole('button',{name:'Переслать · 2'}).click()
 await page.locator('.forward-error').filter({hasText:'Нет доступа'}).waitFor()
 assert.deepEqual(await app.evaluate(()=>globalThis.forwarded),['chat13','25'])
 await page.getByRole('button',{name:'Переслать · 1'}).click()
 await page.getByRole('dialog').waitFor({state:'detached'})
 assert.deepEqual(await app.evaluate(()=>globalThis.forwarded),['chat13','25','25'])
 const methods=await app.evaluate(()=>globalThis.mockRequests)
 console.log('Isolated fixture requests',methods)
 assert.equal(methods.filter(m=>m==='im.dialog.messages.get').length,1)
 assert.equal(methods.filter(m=>m==='im.recent.list').length,1)
 assert.equal(methods.filter(m=>m==='batch').length,6)
 assert.equal(methods.filter(m=>m==='im.v2.Chat.Message.send').length,3)
 assert.equal(methods.filter(m=>m==='im.dialog.get').length,1)
 assert.equal(methods.filter(m=>m==='im.message.add').length,2)
 assert.equal(methods.filter(m=>m==='im.v2.Chat.Message.list').length,2)
 assert.equal(methods.filter(m=>m==='tasks.task.complete').length,1)
 await page.getByRole('button',{name:'Меню'}).click()
 await page.getByText('Выйти из аккаунта',{exact:true}).click()
 await page.locator('#host').waitFor()
 await page.getByRole('button',{name:'Включить тёмную тему'}).waitFor()
 console.log('Mock portal sign-in, read, send, download, complete, cache and logout passed')
} catch(e) {
 await app.windows()[0].screenshot({path:'.impeccable/review/video-failure.png'})
 console.log(await app.evaluate(()=>globalThis.videoRequests))
 console.log((await app.windows()[0].locator('body').innerText()).slice(0,400))
 console.log(await app.evaluate(()=>globalThis.mockRequests))
 throw e
} finally { await app.close() }
