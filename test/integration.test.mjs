import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {WebSocketServer, WebSocket} from 'ws'
import {portalOrigin,socketUrl,decodeFrames,Pull,expiresIn} from '../app/transport.cjs'
import {encode,Portal,roleKeys} from '../app/portal.cjs'
import {pushMessage,message,mergeMessages,participating,task,taskEvent} from '../ui/model.mjs'
import {Workspace} from '../ui/store.mjs'

const origin='https://team.bitrix24.ru'
const config={server:{websocket_secure:'wss://rtc-cloud-ms1.bitrix24.tech/subws/',version:4},
  channels:{private:{id:'private:signature'},shared:{id:'shared'}},clientId:'client'}
const frame={mid:'14898028711758750024258888',text:{module_id:'im',command:'messageChat',params:{
  message:{id:135,chatId:51,dialogId:'chat51',senderId:3,text:'Привет!',date:'2025-12-24T11:00:00+03:00'},
  chat:{51:{id:51,name:'Альфа',type:'chat'}},users:{3:{id:3,name:'Иван'}}}}}

test('Only cloud HTTPS portal names can be used for authentication',()=>{
  assert.equal(portalOrigin('team'),origin)
  assert.equal(portalOrigin('https://TEAM.bitrix24.ru/stream/'),origin)
  for(const name of ['http://team.bitrix24.ru','bad.invalid','team.bitrix24.ru.evil.org','x@team.bitrix24.ru','../','file:///c:/','']) assert.throws(()=>portalOrigin(name))
})
test('Signed channels, TLS, history cursor and rotation',()=>{
  const url=new URL(socketUrl(config,{mid:frame.mid}))
  assert.equal(url.protocol,'wss:')
  assert.equal(url.searchParams.get('CHANNEL_ID'),'private:signature/shared')
  assert.equal(url.searchParams.get('format'),'json')
  assert.equal(url.searchParams.get('clientId'),'client')
  assert.equal(url.searchParams.get('mid'),frame.mid)
  assert.equal(new URL(socketUrl({...config,jwt:'token'})).searchParams.has('CHANNEL_ID'),false)
  for(const url of ['ws://test.bitrix24.ru','wss://evil.test','wss://bitrix24.tech.evil.test']) {
    assert.throws(()=>socketUrl({...config,server:{websocket_secure:url}}))
  }
  assert(expiresIn({...config,exp:(Date.now()/1000)+3600})>3500000)
})
test('JSON arrays, text framing, pings and broken input',()=>{
  assert.equal(decodeFrames(JSON.stringify([frame,frame])).length,2)
  assert.equal(decodeFrames('#!NGINXNMS!#'+JSON.stringify(frame)+'#!NGINXNME!#')[0].params.message.id,135)
  assert.deepEqual(decodeFrames('ping'),[])
  assert.deepEqual(decodeFrames('malformed'),[])
})
test('WebSocket receives changes without polling, deduplicates replay and resumes with mid', {timeout:8000},async t=>{
  const wss=new WebSocketServer({host:'127.0.0.1',port:0})
  await once(wss,'listening')
  const events=[],urls=[]
  let requests=0
  const stream=new Pull({origin,getConfig:async()=>{requests++;return config},send:e=>events.push(e),
    open:url=>{urls.push(new URL(url));return new WebSocket('ws://127.0.0.1:'+wss.address().port)}})
  t.after(()=>{stream.stop(); for(const ws of wss.clients) ws.terminate();wss.close()})
  const first=once(wss,'connection')
  await stream.start()
  const [one]=await first
  const receive=once(stream.ws,'message')
  one.send(JSON.stringify([frame,frame]))
  await receive
  const next=once(wss,'connection')
  one.close()
  const [two]=await next
  const receiveAgain=once(stream.ws,'message')
  two.send(JSON.stringify([frame,{mid:'222',text:{module_id:'tasks',command:'taskUpdate',params:{taskId:33}}}]))
  await receiveAgain
  assert.equal(urls[1].searchParams.get('mid'),frame.mid)
  assert.deepEqual(events.filter(e=>e.type==='event').map(e=>e.module),['im','tasks'])
  assert.equal(requests,1)
  assert.equal(events.filter(e=>e.state==='online').length,2)
})
test('Direct and group push payloads, REST echo and duplicates',()=>{
  const event=pushMessage(frame.text.params,2,{})
  assert.equal(event.id,'chat51')
  assert.equal(event.entry.title,'Альфа')
  assert.equal(event.msg.author,3)
  const direct=pushMessage({message:{chatId:14,id:91,senderId:6,recipientId:2,text:'x'}},2,{})
  assert.equal(direct.id,'6')
  const echo=message({id:135,author_id:3,text:'Привет!',date:frame.text.params.message.date})
  assert.equal(mergeMessages([echo],[event.msg]).length,1)
})
test('All four roles are paged in one request and task IDs are deduplicated',async()=>{
  let requests=0
  const api=new Portal({origin,session:{fetch:async(url,init)=>{
    requests++
    assert.equal(url,origin+'/rest/batch.json')
    const form=new URLSearchParams(init.body)
    for (const role of roleKeys) {
      const command=form.get('cmd['+role+']')
      assert.equal(new URLSearchParams(command.split('?')[1]).get('filter['+role+']'),'42')
    }
    return Response.json({result:{result:Object.fromEntries(roleKeys.map(key=>[key,{tasks:[{id:'77'}]}])),result_next:{AUDITOR:50}}})
  }},identity:{csrf:'test',user:{id:42}},send:()=>{}})
  const [a,b]=await Promise.all([api.run('tasks'),api.run('tasks')])
  assert.equal(requests,1)
  assert.equal(a.tasks.length,1)
  assert.deepEqual(b.pages,{AUDITOR:50})
  assert.equal(encode({fields:{TITLE:'ё & +'}}).get('fields[TITLE]'),'ё & +')
  assert(participating(task({id:1,accomplices:['42']}),42))
  assert(participating(task({id:1,auditors:['42']}),42))
  assert(participating(task({id:1,responsibleId:42}),42))
  assert(participating(task({id:1,createdBy:42}),42))
  assert(!participating(task({id:1,createdBy:43}),42))
  assert.equal(taskEvent('taskDelete',{fields:{TASK_ID:1}}).remove,true)
})
test('No calls on repeated chat open or duplicate push. One desktop alert for a new message',async t=>{
  const requests=[]
  const store=new Workspace({call:async action=>{
    requests.push(action)
    return {messages:[],users:[]}
  }},{id:2,name:'Я'},'team',()=>{})
  t.after(()=>store.dispose())
  store.openChat('14')
  await new Promise(resolve=>setImmediate(resolve))
  store.openChat('14')
  for (const event of decodeFrames(JSON.stringify([frame,frame]))) store.handle({...event,type:'event'})
  assert.deepEqual(requests,['history','bell'])
  assert.equal(store.chats.chat51.counter,1)
  assert.equal(store.messages.chat51.length,1)
})
test('Expired sessions stop the stream and do not replay outgoing calls',async()=>{
  const events=[]
  const api=new Portal({origin,session:{fetch:async()=>Response.json({error:'NO_AUTH_FOUND'},{status:401})},identity:{csrf:'test',user:{id:2}},send:e=>events.push(e)})
  await assert.rejects(api.run('send',{id:'3',text:'Hi'}),{code:'AUTH'})
  assert.deepEqual(events,[{type:'expired'}])
  await assert.rejects(api.run('send',{id:'../test',text:'Hi'}))
})
