import test from 'node:test'
import assert from 'node:assert/strict'
import {Workspace} from '../ui/store.mjs'
import {message} from '../ui/model.mjs'
import {Portal} from '../app/portal.cjs'

function workspace(t,call){
  const s=new Workspace({call},{id:18,name:'Тест'},'demo',()=>{})
  t.after(()=>s.dispose())
  return s
}
test('Forwarding uses server message IDs only, and requires a matching confirmation',async()=>{
  const api=Object.create(Portal.prototype)
  const calls=[]
  api.request=async(method,fields)=>{
    calls.push(method)
    assert.equal(fields.dialogId,'chat21')
    const [[key,id]]=Object.entries(fields.fields.forwardIds)
    assert.match(key,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    assert.equal(id,12)
    assert.deepEqual(fields.fields,{forwardIds:{[key]:12}})
    return {id:null,uuidMap:{[key]:32}}
  }
  await assert.rejects(api.run('forwardMessage',{id:0,messageId:12}))
  await assert.rejects(api.run('forwardMessage',{id:'chat21',messageId:-1}))
  assert.deepEqual(await api.run('forwardMessage',{id:'chat21',messageId:12}),{id:32})
  assert.deepEqual(calls,['im.v2.Chat.Message.send'])
  api.request=async()=>({id:42,uuidMap:{unrelated:13}})
  await assert.rejects(api.run('forwardMessage',{id:'chat21',messageId:12}),/Нет подтверждения/)
})
test('Forwarded messages retain the original author and attachments, without source receipts or replies',async t=>{
  const calls=[]
  const s=workspace(t,async(name,args)=>{calls.push([name,args]);return {id:99}})
  const m=message({id:12,author_id:17,params:{FORWARD_USER_ID:19,REPLY_ID:22},text:'Документ',read:true,
    file:{id:37,name:'Файл.pdf',urlDownload:'/file'}})
  const target={id:'chat92',chatId:92,title:'Группа',group:true}
  await assert.rejects(s.forwardMessage('chat92',m,target))
  await assert.rejects(s.forwardMessage('chat81',{...m,deleted:true},target))
  await s.forwardMessage('chat81',m,target)
  assert.deepEqual(calls,[['forwardMessage',{id:target.id,messageId:12}]])
  const sent=s.messages.chat92[0]
  assert.equal(sent.author,18)
  assert.equal(sent.forwardedBy,'19')
  assert(!sent.read&&!sent.reply)
  assert.equal(sent.attachments[0].name,'Файл.pdf')
  assert.equal(sent.attachments[0].messageId,99)
  assert.equal(m.attachments[0].messageId,12)
})
test('Socket delivery before forward confirmation does not duplicate or overwrite a target file',async t=>{
  const m=message({id:11,author_id:8,file:{id:9,name:'Документ.pdf'}})
  const target={id:'20',title:'Тест'}
  const s=workspace(t,async()=>{
    s.chats['20']=target
    s.append('20',message({id:24,author_id:18,file:{id:99,name:'Документ.pdf'}}),false)
    return {id:24}
  })
  await s.forwardMessage('chat51',m,target)
  assert.equal(s.messages['20'].length,1)
  assert.equal(s.messages['20'][0].attachments[0].id,99)
  assert.equal(s.messages['20'][0].forwardedBy,'8')
})
test('Portal search uses title, tag or task ID without the personal role filters',async()=>{
  const api=Object.create(Portal.prototype)
  const requests=[]
  api.request=async(name,{cmd})=>{
    assert.equal(name,'batch')
    const result={}
    for(const [key,command] of Object.entries(cmd)){
      const [method,data]=command.split('?')
      assert.equal(method,'tasks.task.list')
      const params=new URLSearchParams(data)
      requests.push(Object.fromEntries([...params].filter(([k])=>k.startsWith('filter')||k==='start')))
      result[key]={tasks:[{id:15,title:'Смета'}]}
    }
    return {result,result_next:{matches:50}}
  }
  assert.equal((await api.searchTasks('Смета & НДС')).next,50)
  assert.equal((await api.searchTasks('Смета & НДС',50)).next,null)
  await api.searchTasks('#Проект')
  await api.searchTasks('№ 15')
  assert.equal((await api.searchTasks('15')).tasks.length,1)
  assert.deepEqual(requests,[
    {'filter[TITLE]':'Смета & НДС',start:'0'},{'filter[TITLE]':'Смета & НДС',start:'50'},
    {'filter[TAG]':'Проект',start:'0'},{'filter[ID]':'15',start:'0'},
    {'filter[ID]':'15',start:'0'},{'filter[TITLE]':'15',start:'0'}
  ])
  await assert.rejects(api.searchTasks(''))
  await assert.rejects(api.searchTasks('НДС',-1))
})
test('Search ignores stale results, deduplicates pages, preserves the normal list and search state on the board',async t=>{
  const requests=[]
  const s=workspace(t,(name,args)=>new Promise(resolve=>requests.push({name,args,resolve})))
  s.sectionTo('task')
  s.tasks[13]={id:'13',title:'Текущая',status:2}
  s.pages={AUDITOR:50}
  s.setTaskQuery('первый')
  const stale=s.searchTasks()
  s.setTaskQuery('второй')
  const current=s.searchTasks()
  requests[1].resolve({tasks:[{id:123,title:'Второй проект',status:5}],next:50})
  await current
  requests[0].resolve({tasks:[{id:14,title:'Первый проект'}]})
  await stale
  assert(!s.tasks[14])
  assert.equal(s.taskFeed.filter,'all')
  s.change({board:true})
  const next=s.searchTasks()
  assert.deepEqual(requests[2].args,{query:'второй',start:50})
  requests[2].resolve({tasks:[{id:123,title:'Второй проект'},{id:124,title:'Второй макет'}]})
  await next
  assert.deepEqual(s.taskFeed.rows.map(t=>t.id),['123','124'])
  s.setTaskQuery('')
  assert.deepEqual(s.taskFeed.rows.map(t=>t.id),['13'])
  assert.deepEqual(s.taskFeed.next,{AUDITOR:50})
  assert.equal(s.taskFeed.filter,'active')
  s.setTaskQuery('новый')
  const cancelled=s.searchTasks()
  s.sectionTo('chat')
  requests[3].resolve({tasks:[{id:125,title:'Новый'}]})
  await cancelled
  assert(!s.tasks[125])
})
