import {_electron as electron} from 'playwright-core'
import path from 'node:path'
import assert from 'node:assert/strict'

// All traffic from the sign-in partition is handled by the fixture. The real
// WebSocket is disabled. A successful config read is the end of this smoke test.
const profile=path.resolve('.test-profile','session-'+Date.now())
const app=await electron.launch({colorScheme:null,
  executablePath:path.resolve(process.env.TELEBIT24_DIST_DIR||'release/TeleBit24','TeleBit24.exe'),
  args:['--user-data-dir='+profile],timeout:22000})
try{
  const page=await app.firstWindow()
  page.setDefaultTimeout(7500)
  await app.evaluate(({session,app})=>{
    const partition=session.fromPartition('persist:telebit24-bitrix')
    const m=globalThis.fixture={opens:0,version:1,configs:0,writes:0,visible:0,expired:false,busy:false}
    app.on('browser-window-created',(_,win)=>win.on('show',()=>m.visible++))
    const html=(body,status=200)=>new Response(body,{status,headers:{'Content-Type':'text/html;charset=UTF-8'}})
    partition.protocol.handle('https',async request=>{
      const u=new URL(request.url)
      if(u.origin==='https://auth2.bitrix24.net')return html('<script>location.replace("https://test-telebit24.bitrix24.ru/return/")</script>')
      if(u.hostname!=='test-telebit24.bitrix24.ru')return html('Unexpected origin',403)
      if(u.pathname==='/'||u.pathname==='/return/'){
        if(u.pathname==='/')m.opens++
        if(m.expired)return html('<!doctype html><input type="password">')
        if(u.pathname==='/'&&m.version===2)return html('<script>location.replace("https://auth2.bitrix24.net/")</script>')
        return html('<!doctype html><script>window.BX={message:k=>({USER_ID:17,USER_NAME:"Test"})[k],bitrix_sessid:()=>"demo-'+m.version+'"}</script>')
      }
      const method=u.pathname.slice(6,-5)
      const form=new URLSearchParams(await request.text())
      if(method==='im.message.add'||method.startsWith('tasks.task.'))m.writes++
      if(method==='pull.config.get'&&m.busy){m.busy=false;return html('Service unavailable',503)}
      if(form.get('sessid')!=='demo-'+m.version||m.expired)return Response.json({error:'NO_AUTH_FOUND'},{status:401})
      if(method==='pull.config.get')m.configs++
      const result={
        'pull.config.get':{server:{server_enabled:false}},
        'user.current':{ID:17,NAME:'Test'},
        'im.recent.list':{items:[{id:20,chat_id:12,title:'Коллега',counter:0,user:{id:20,name:'Коллега'}}]},
        'im.dialog.get':{id:12},
        'im.v2.Chat.Message.list':{chatId:12,messages:[{id:30,author_id:20,text:'Пример',date:new Date().toISOString()}]},
        'im.v2.Chat.Pin.tail':{pins:[]},
        batch:{result:Object.fromEntries(['AUDITOR','CREATED_BY','ACCOMPLICE','RESPONSIBLE_ID'].map(k=>[k,{tasks:[]}]))}
      }
      return Response.json(method in result?{result:result[method]}:{error:'UNEXPECTED_METHOD'})
    })
  })
  const stats=()=>app.evaluate(()=>globalThis.fixture)
  const waitConfig=async count=>{
    for(let i=0;i<100;i++){
      if((await stats()).configs>=count)return
      await page.waitForTimeout(100)
    }
    assert.fail('Config was not restored: '+JSON.stringify(await stats())+' '+await page.locator('.connection').innerText())
  }
  await page.locator('#host').fill('test-telebit24')
  await page.getByText('Войти в Битрикс24').click()
  await page.locator('.chat-row').click()
  await page.getByText('Пример',{exact:true}).first().waitFor()
  await waitConfig(1)
  await page.locator('textarea').fill('Мой черновик')
  await app.evaluate(()=>{globalThis.fixture.version++;globalThis.fixture.visible=0})
  await page.evaluate(()=>window.telebit24.call('reconnect'))
  if(process.argv.includes('--baseline')){
    await page.getByText('Сессия истекла.',{exact:false}).first().waitFor()
    assert.equal((await stats()).opens,1)
    console.log('Reproduced 1.8.0 expiry on stale session with valid portal sign-in')
  }else{
    await waitConfig(2)
    assert.equal((await stats()).opens,2)
    assert.equal((await stats()).visible,0)
    assert.equal(await page.locator('textarea').inputValue(),'Мой черновик')
    assert.equal(await page.getByText('Сессия истекла.',{exact:false}).count(),0)
    await app.evaluate(({powerMonitor})=>{globalThis.fixture.busy=true;powerMonitor.emit('resume')})
    await waitConfig(3)
    assert.equal((await stats()).opens,2)
    await app.evaluate(()=>{globalThis.fixture.expired=true})
    await page.evaluate(()=>window.telebit24.call('reconnect'))
    await page.getByText('Сессия истекла.',{exact:false}).first().waitFor()
    assert.equal((await stats()).opens,3)
    assert.equal((await stats()).visible,0)
    assert.equal((await stats()).writes,0)
    assert.equal(await page.locator('textarea').inputValue(),'Мой черновик')
    console.log('Session recovered without showing login or dropping the draft. Resume, 503 retry and real logout passed.')
  }
}finally{await app.close()}
