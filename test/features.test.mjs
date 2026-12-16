import test from 'node:test'
import assert from 'node:assert/strict'
import {Workspace} from '../ui/store.mjs'
import {chat,message,person,presence,presenceWindow,readThrough,wasRead} from '../ui/model.mjs'
import {inFolder,setMembership,settingsKey} from '../ui/preferences.mjs'
import {Portal} from '../app/portal.cjs'

function session(t,reply=()=>({})) {
  const calls=[]
  const s=new Workspace({call:async(name,params)=>{
    calls.push({name,params})
    return reply(name,params)
  }},{id:1,name:'Я'},'example.bitrix24.ru',()=>{})
  t.after(()=>s.dispose())
  return {s,calls}
}
const push=(s,command,params,module='im')=>s.handle({type:'event',module,command,params})

test('Presence requires a fresh signal. Profile preferences never imply an active session',()=>{
  const now=Date.now()
  assert.equal(person({status:'online'}).online,false)
  assert.equal(presence({status:'online',last_activity_date:now-presenceWindow},now).online,false)
  assert.equal(presence({status:'online',last_activity_date:now-120000},now).online,true)
  assert.equal(presence({status:'online',last_activity_date:now,IS_ONLINE:'N'},now).online,false)
  assert.equal(presence({status:'offline',lastActivityDate:now},now).online,false)
  assert.equal(presence({IS_ONLINE:'Y'},now).online,true)
  assert.equal(presence({status:'online',active:false,lastActivityDate:now},now).online,false)
  assert.equal(chat({id:'chat31',user:{online:true}}).online,false)
})
test('Online and offline push events, expiry and disconnection change the chat in place without requests',t=>{
  const {s,calls}=session(t)
  const c=s.chats[4]=chat({id:4,user:{id:4,status:'online'}})
  push(s,'online',{userId:4},'online')
  assert(c.online)
  push(s,'offline',{userId:4},'online')
  assert(!c.online)
  push(s,'userOnline',{id:4})
  c.until=Date.now()-1
  s.expirePresence()
  assert(!c.online)
  push(s,'userOnline',{id:4})
  s.connection='online'
  s.handle({type:'connection',state:'retry'})
  assert(!c.online)
  assert.deepEqual(calls,[])
})
test('Receipt requires another reader, is monotonic, and applies to both preview and history',t=>{
  const {s}=session(t)
  const c=s.chats['4']=chat({id:4,chat_id:12,last_id:999,message:{id:123,author_id:1,status:'received'}})
  assert(!wasRead(c,c.last))
  assert.equal(readThrough({readed_list:[{user_id:1,message_id:500},{user_id:42,message_id:400}]},c,1),0)
  assert.equal(readThrough({readed_list:[{user_id:4,message_id:122}]},c,1),122)
  s.mergeHistory('4',{messages:[{id:122,author_id:1},{id:123,author_id:1}],readed_list:[{user_id:4,message_id:122}]})
  assert(wasRead(c,s.messages['4'][0]))
  assert(!wasRead(c,c.last))
  assert(!wasRead(c,s.messages['4'][1]))
  push(s,'readMessage',{userId:1,chatId:12,messageId:123,counter:0})
  assert(!wasRead(c,c.last))
  push(s,'readMessageOpponent',{userId:4,chatId:12,messageId:123})
  push(s,'readMessageOpponent',{userId:4,chatId:12,messageId:122})
  assert(wasRead(c,c.last))
  assert(wasRead(c,s.messages['4'][1]))
  s.append('4',message({id:124,author_id:1,text:'новое'}),false)
  assert(!wasRead(c,c.last))
  assert(!wasRead(c,s.messages['4'][2]))
})
test('A reconnect checks all pages of outgoing previews once and skips unsupported dialogs',async t=>{
  const {s,calls}=session(t,(_,p)=>Object.fromEntries(p.ids.map(id=>[id,{readed_list:[{user_id:id,message_id:7}]}])))
  for(let id=2;id<=53;id++) s.chats[id]=chat({id,message:{id:7,author_id:1}})
  s.chats.special=chat({id:'special',message:{id:8,author_id:1}})
  await s.recentReceipts(Object.values(s.chats))
  await s.recentReceipts(Object.values(s.chats))
  assert.deepEqual(calls.map(x=>x.params.ids.length),[50,2])
  assert(wasRead(s.chats[53],s.chats[53].last))
})
test('A group read by the author alone has a single check',t=>{
  const {s}=session(t)
  const c=s.chats.chat23=chat({id:'chat23',chat_id:23,message:{id:50,author_id:1}})
  push(s,'readMessageChat',{userId:1,messageId:50,chatId:23})
  assert(!wasRead(c,c.last))
  push(s,'readMessageChatOpponent',{userId:2,messageId:50,chatId:23})
  assert(wasRead(c,c.last))
  assert.equal(readThrough({last_message_views:{message_id:53,first_viewers:[{id:1},{id:3}]}},c,1),53)
})
test('Folder filters allow automatic membership and manual exclusions, scoped to origin and account',()=>{
  const f={id:'a',ids:[],groups:true}, c={id:'chat16',group:true}, peer={id:'4',group:false}
  assert(inFolder(f,c))
  assert(!inFolder(f,peer))
  const next=setMembership(setMembership(f,c,false),peer,true)
  assert(!inFolder(next,c))
  assert(inFolder(next,peer))
  assert(inFolder(setMembership(next,c,true),c))
  assert.notEqual(settingsKey('a',1),settingsKey('b',1))
  assert.notEqual(settingsKey('a',1),settingsKey('a',2))
})
test('Mute only affects the selected conversation, retains unread count and survives restart',t=>{
  const data=new Map()
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}})
  t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage})
  const {s,calls}=session(t)
  const group=s.chats.chat16=chat({id:'chat16'})
  const other=s.chats.chat17=chat({id:'chat17'})
  s.toggleMute(group)
  s.preferences([{id:'folder',ids:['chat16'],name:'Проект'}],s.muted)
  s.append(group.id,message({id:6,author_id:2,text:'x'}))
  s.append(other.id,message({id:7,author_id:2,text:'y'}))
  assert.equal(group.counter,1)
  assert.deepEqual(calls.map(x=>x.params.id),['chat17'])
  const second=session(t).s
  assert(second.isMuted(group))
  assert.equal(second.folders[0].name,'Проект')
  s.toggleMute(group)
  s.append(group.id,message({id:8,author_id:2,text:'z'}))
  assert.deepEqual(calls.map(x=>x.params.id),['chat17','chat16'])
})
test('Opening the attachment tab caches history and never acknowledges the task chat',async t=>{
  const {s,calls}=session(t,action=>action==='history'?{files:[{id:8,name:'test.pdf'}],messages:[{id:10,author_id:2,params:{FILE_ID:[8]}}]}:{})
  s.section='task'
  s.dialog='chat3'
  s.chats.chat3=chat({id:'chat3',chat_id:3,counter:2})
  await s.history('chat3')
  assert.equal(s.chatFiles.chat3[8].name,'test.pdf')
  assert.equal(s.chats.chat3.counter,2)
  assert.equal(calls.filter(x=>x.name==='read').length,0)
})
test('Task files use attachment IDs, not Disk object IDs. Failed items stay visible and URLs remain in main',async()=>{
  const p=new Portal({origin:'https://test.bitrix24.ru',session:{},identity:{user:{id:1}},send(){}})
  const calls=[]
  p.request=async(method,params)=>{
    calls.push(method)
    if(params.cmd.detail) return {result:{detail:{task:{id:'17',ufTaskWebdavFiles:['81','82']}},checklist:[
      {ID:'101',TITLE:'Договор',IS_COMPLETE:'Y',ATTACHMENTS:[{NAME:'check.txt',DOWNLOAD_URL:'/check'}]}]}}
    assert.equal(params.cmd.file81,'disk.attachedObject.get?id=81')
    return {result:{file81:{OBJECT_ID:'36',NAME:'brief.pdf',SIZE:'800',DOWNLOAD_URL:'/files/brief-private'}}}
  }
  const result=await p.run('taskDetails',{id:17})
  assert.equal(result.files.length,3)
  assert(result.checklist[0].done)
  assert.equal(result.files[0].size,800)
  assert(result.files[1].unavailable)
  assert.equal(await p.fileLocation(result.files[0].taskFile),'/files/brief-private')
  assert(!JSON.stringify(result).includes('brief-private'))
  assert.deepEqual(calls,['batch','batch'])
  p.close()
  await assert.rejects(p.fileLocation(result.files[0].taskFile))
})
