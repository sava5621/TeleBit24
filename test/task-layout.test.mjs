import assert from 'node:assert/strict'
import test from 'node:test'
import {Workspace} from '../ui/store.mjs'

function example(t) {
  const calls=[]
  const s=new Workspace({call:async(name,p)=>{
    calls.push({name,p})
    if(name==='history')return {messages:[{id:90,author_id:8,params:{FILE_ID:[24]}}],files:[{id:24,name:'Эскиз.png'}]}
    if(name==='send')return {id:91}
    if(name==='pins')return {pins:[]}
    return {}
  }},{id:1,name:'Я'},'demo.bitrix24.ru',()=>{})
  s.section='task'
  s.taskId='5'
  s.dialog='8'
  s.tasks[5]={id:'5',title:'Проект',chatId:15}
  t.after(()=>s.dispose())
  return {s,calls}
}
test('An embedded discussion loads once, shares its files, and preserves the previous dialog',async t=>{
  const {s,calls}=example(t)
  const open=()=>s.prepareDiscussion('chat15',s.tasks[5])
  open()
  open()
  await new Promise(resolve=>setImmediate(resolve))
  open()
  assert.equal(s.dialog,'8')
  assert.equal(s.section,'task')
  assert.equal(calls.filter(x=>x.name==='history').length,1)
  assert.equal(calls.filter(x=>x.name==='pins').length,1)
  assert.equal(s.chatFiles.chat15[24].name,'Эскиз.png')
  assert.equal(s.messages.chat15[0].attachments[0].name,'Эскиз.png')
  assert(s.chats.chat15.taskOnly)
  assert(!calls.some(x=>x.name==='read'))
  await s.send('chat15','Тест')
  assert.equal(calls.find(x=>x.name==='send').p.id,'chat15')
  assert.equal(s.messages.chat15.at(-1).text,'Тест')
  assert(!s.chats.chat15.taskOnly)
  assert.equal(s.dialog,'8')
})
test('Task overview, offscreen composer and switching tasks do not acknowledge chat messages',async t=>{
  const {s,calls}=example(t)
  const id='chat15'
  s.chats[id]={id,chatId:15,group:true,counter:1}
  s.prepareDiscussion(id,s.tasks[5])
  await new Promise(resolve=>setImmediate(resolve))
  await s.markRead()
  const element={getBoundingClientRect:()=>({top:890,bottom:925})}
  const doc=globalThis.document,win=globalThis.window
  t.after(()=>{globalThis.document=doc;globalThis.window=win})
  globalThis.document={activeElement:element,hasFocus:()=>true}
  globalThis.window={innerHeight:740}
  s.taskEditor={id,element}
  await s.markRead()
  element.getBoundingClientRect=()=>({top:550,bottom:585})
  s.taskId='6'
  await s.markRead()
  assert.equal(calls.filter(x=>x.name==='read').length,0)
  s.taskId='5'
  await s.markRead()
  assert.deepEqual(calls.filter(x=>x.name==='read').map(x=>x.p),[{id,message:90}])
})
test('A task without a linked chat never requests a conversation',t=>{
  const {s,calls}=example(t)
  s.prepareDiscussion('',{id:6,title:'Задача без чата'})
  assert.deepEqual(calls,[])
})
