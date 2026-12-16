import test from 'node:test'
import assert from 'node:assert/strict'
import {Workspace} from '../ui/store.mjs'
import {message,mergeMessages} from '../ui/model.mjs'
import {Portal} from '../app/portal.cjs'

test('Bitrix24 receives separate update and delete commands and never receives a blank edit',async()=>{
  const calls=[]
  const api=Object.create(Portal.prototype)
  api.request=async(method,params)=>{calls.push({method,params});return true}
  await assert.rejects(api.run('editMessage',{messageId:11,text:'  '}))
  await assert.rejects(api.run('editMessage',{messageId:11,text:'x'.repeat(20001)}))
  await assert.rejects(api.run('deleteMessage',{messageId:0}))
  await api.run('editMessage',{messageId:11,text:'**Текст**'})
  await api.run('deleteMessage',{messageId:11})
  assert.deepEqual(calls,[
    {method:'im.message.update',params:{MESSAGE_ID:11,MESSAGE:'**Текст**'}},
    {method:'im.message.delete',params:{MESSAGE_ID:11}}
  ])
})

function fixture(t){
  const calls=[],s=new Workspace({call:async(name,p)=>{calls.push([name,p]);return true}},{id:1},'demo',()=>{})
  const m=message({id:11,author_id:1,text:'[USER=2]Автор[/USER] текст',file:{id:3,name:'Фото.jpg'}})
  s.messages.chat4=[m]
  s.chats.chat4={id:'chat4',chatId:4,last:{...m}}
  s.pins.chat4=[{mid:11,msg:{...m}}]
  s.reactions[11]={like:{count:1}}
  t.after(()=>s.dispose())
  return {s,m,calls}
}
test('Only the author can edit or remove, errors keep the message intact',async t=>{
  const {s,m,calls}=fixture(t)
  const other=message({id:21,author_id:2,text:'Test'})
  for(const action of ['editMessage','deleteMessage'])await assert.rejects(s.changeMessage('chat4',other,action,'text'))
  await assert.rejects(s.changeMessage('chat4',m,'editMessage','  '))
  assert.equal(calls.length,0)
  s.api.call=async()=>false
  await assert.rejects(s.changeMessage('chat4',m,'deleteMessage'))
  assert.equal(m.raw,'[USER=2]Автор[/USER] текст')
  assert.equal(m.attachments.length,1)
})
test('Own edits keep attachments, update previews and pins, and a deletion cannot be resurrected',async t=>{
  const {s,m}=fixture(t)
  const stale={...m}
  await s.changeMessage('chat4',m,'editMessage','Новая подпись')
  assert.equal(m.edited,true)
  assert.equal(m.attachments.length,1)
  assert.equal(m.raw,undefined)
  assert.equal(s.chats.chat4.last.text,'Новая подпись')
  assert.equal(s.pins.chat4[0].msg.text,'Новая подпись')
  await s.changeMessage('chat4',m,'deleteMessage')
  assert.equal(m.deleted,true)
  assert.equal(s.chats.chat4.last.deleted,true)
  assert.equal(m.attachments.length,0)
  assert.equal(s.pins.chat4.length,0)
  assert.equal(s.reactions[11],undefined)
  assert.equal(mergeMessages([stale],[m])[0].attachments.length,0)
  assert.equal(mergeMessages([m],[stale])[0].text,'Сообщение удалено')
  await assert.rejects(s.changeMessage('chat4',m,'editMessage','1'))
})
test('WebSocket edits and removals from another client update the same views',t=>{
  const {s,m}=fixture(t)
  const emit=(command,params)=>s.handle({type:'event',module:'im',command,params:{chatId:4,messageId:11,...params}})
  emit('messageChatUpdate',{message:{text:'Новое сообщение'}})
  assert.equal(m.text,'Новое сообщение')
  assert.equal(s.chats.chat4.last.edited,true)
  emit('messageChatDelete',{})
  assert.equal(m.deleted,true)
  assert.deepEqual(s.pins.chat4,[])
  emit('messageChatUpdate',{text:'Старый текст'})
  assert.equal(m.text,'Сообщение удалено')
})
