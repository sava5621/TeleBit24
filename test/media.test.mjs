import assert from 'node:assert/strict'
import test from 'node:test'
import {Workspace} from '../ui/store.mjs'
import {fileKind,voiceNote,showDownload,notice,taskUrl,localReaction,reactions,handleUpdate,ingest} from '../ui/features.mjs'
import {chat,message} from '../ui/model.mjs'
import {Portal} from '../app/portal.cjs'

function state(t,call=async()=>({})){
  const s=new Workspace({call},{id:17,name:'Демо'},'demo.bitrix24.ru',()=>{})
  t.after(()=>s.dispose())
  return s
}
test('MP4 voice notes, unlabelled recordings and videos keep the appropriate controls',()=>{
  for(const file of [
    {name:'Голосовое.MP4',type:'video'},
    {name:'clip.mp4',type:'video',is_voice_note:'Y',image:{width:50,height:50}},
    {name:'note',mime_type:'audio/mp4; codecs=mp4a.40.2'},
    {name:'note.mp4',type:'audio'},
    {name:'voice-001.m4a'}
  ]){
    assert(voiceNote(file))
    assert.equal(fileKind(file),'audio')
    assert.equal(showDownload(file,fileKind(file)),false)
  }
  const ambiguous={name:'001.MP4',type:'video',isVoiceNote:'N'}
  assert.equal(fileKind(ambiguous),'video')
  assert(showDownload(ambiguous,fileKind(ambiguous)))
  assert.equal(fileKind({...ambiguous,video:{width:640,height:480}}),'video')
  assert.equal(fileKind({...ambiguous,size:50*1024*1024}),'video')
  for(const name of ['test.webm','Пример.MOV','test.mkv','Тест.mp4','test.M4V','clip.ogv'])
    assert.equal(fileKind({name}),'video')
  assert.equal(fileKind({type:'video',name:'clip'}),'video')
  assert.equal(fileKind({name:'clip',mimeType:'video/webm'}),'video')
  assert.equal(fileKind({name:'voice-12.webm'}),'audio')
  assert.equal(fileKind({name:'image.png',isVoiceNote:'N'}),'image')
})
test('Media formats and transcript attached to an individual message',()=>{
  assert.equal(fileKind({name:'Voice.M4A'}),'audio')
  assert.equal(fileKind({name:'Описание.MARKDOWN'}),'markdown')
  assert.equal(fileKind({name:'Image.JPEG'}),'image')
  assert.equal(fileKind({name:'Image.svg',type:'image'}),'')
  const m=message({id:23,chat_id:12,params:{FILE_ID:[8],TRANSCRIPTION:'Готово'}},{8:{id:8,name:'record.m4a'}})
  assert.equal(m.attachments[0].transcription,'Готово')
  assert.equal(m.attachments[0].messageId,23)
  assert.equal(m.attachments[0].chatId,12)
})
test('Transcripts accept separate records, nested socket events and a portal refusal',async t=>{
  const s=state(t,async(name,args)=>{
    if(name==='saveTranscript')return
    assert.equal(name,'transcribe')
    assert.deepEqual(args,{messageId:23,chatId:12,fileId:8})
    throw Error('Расшифровка на портале отключена')
  })
  await s.transcribe({id:8,messageId:23,chatId:12})
  assert.equal(s.transcripts[8].error,'Расшифровка на портале отключена')
  ingest(s,{fileTranscriptions:[{file_id:8,transcript_text:'Готовый текст'}]})
  assert.equal(s.transcripts[8].text,'Готовый текст')
  handleUpdate(s,'fileTranscription',{data:{transcription:{fileId:9,text:'Событие'}}})
  assert.equal(s.transcripts[9].text,'Событие')
  s.transcriptResult(10,{result:{transcriptText:'Сразу'}})
  assert.equal(s.transcripts[10].text,'Сразу')
})
test('Transcript completion on the socket outruns a pending response and is never overwritten',async t=>{
  const calls=[]
  const s=state(t,async(name,args)=>{calls.push({name,args});return {status:'Pending'}})
  const pending=s.transcribe({id:9},{chatId:10})
  await s.transcribe({id:9},{chatId:10})
  handleUpdate(s,'fileTranscription',{fileId:9,status:'Success',transcriptText:'Проверка'})
  await pending
  assert.equal(s.transcripts[9].text,'Проверка')
  assert.deepEqual(calls.map(c=>c.name),['transcribe','saveTranscript'])
  assert.equal(calls[1].args.text,'Проверка')
  ingest(s,{files:[{id:7,transcription:{transcriptText:'Текст с портала'}}]})
  assert.equal(s.transcripts[7].text,'Текст с портала')
})
test('Different reaction codes are independent, toggling one removes only that mark',()=>{
  const existing=reactions({reactionCounters:{like:2},ownReactions:['like'],reactionUsers:{like:[17,20]}},17)
  const next=localReaction(existing,'kiss',17,false)
  assert.deepEqual(next.like,{count:2,ids:['17','20'],mine:true})
  assert.deepEqual(localReaction(next,'like',17,true).like,{count:1,ids:['20'],mine:false})
  assert(next.kiss.mine)
  assert(!localReaction(next,'kiss',17,true).kiss)
})
test('Socket reaction echo and REST success produce a single reaction, rejected writes leave it intact',async t=>{
  let count=0
  const s=state(t,async()=>{
    count++
    if(count===2) throw Error('Нет доступа')
    handleUpdate(s,'addReaction',{userId:17,reaction:'like',actualReactions:{reaction:{messageId:90,reactionCounters:{like:1}}}})
  })
  await s.react(90,'like')
  assert.equal(s.reactions[90].like.count,1)
  await s.react(90,'like')
  assert(s.reactions[90].like.mine)
  assert.equal(count,2)
})
test('Read-only list of pins loads older pages and resolves additionalMessages outside the history',async t=>{
  const calls=[]
  const s=state(t,async(name,{last})=>{
    calls.push(name)
    return last?{pins:[{id:2,messageId:8}],additionalMessages:[{id:8,text:'Старое'}]}:
      {pins:Array.from({length:50},(_,i)=>({id:100-i,messageId:200-i}))}
  })
  const c=s.chats.chat6=chat({id:'chat6'})
  await s.loadPins(c)
  await s.loadPins(c)
  assert.equal(s.pins.chat6.length,51)
  assert.equal(s.pins.chat6[50].msg.text,'Старое')
  assert.deepEqual(calls,['pins','pins'])
})
test('Members paginate by LAST_ID, retain participant identity and avoid loading twice',async t=>{
  const cursors=[]
  const s=state(t,async(name,{last})=>{
    cursors.push(last)
    return last?[{id:54,name:'Пользователь'}]:Array.from({length:50},(_,i)=>({id:i+1}))
  })
  const c=s.chats.chat9=chat({id:'chat9'})
  await s.loadMembers(c)
  await s.loadMembers(c)
  await s.loadMembers(c,true)
  assert.deepEqual(cursors,[0,50])
  assert.equal(c.count,51)
  assert.equal(s.users[54].name,'Пользователь')
})
test('Relative, absolute, BBCode and HTML links open the intended task. External links stay external',()=>{
  const path='/company/personal/user/17/tasks/task/view/98/?commentId=24'
  const host='demo.bitrix24.ru'
  assert.equal(taskUrl(path,host),'98')
  assert.equal(taskUrl('https://'+host+path,host),'98')
  assert.equal(taskUrl('https://foreign.invalid'+path,host),'')
  for(const text of ['[URL='+path+']Задача[/URL]','<a href="'+path+'">Задача</a>']){
    const n=notice({id:7,text})
    assert.equal(n.taskId,'98')
    assert(n.text.includes(path))
    assert(!n.text.includes('<a'))
  }
  assert.equal(notice({originalTag:'TASKS|TASK|72',tag:'hash'}).taskId,'72')
})
test('Notification read and delete updates do not send a read request or change a task',async t=>{
  const calls=[]
  const s=state(t,async name=>{calls.push(name);return {notifications:[{id:5,text:'Изменение',notify_read:'N'}]}})
  await s.loadNotices()
  handleUpdate(s,'notifyRead',{list:[5]})
  assert.equal(s.notices[5].unread,false)
  handleUpdate(s,'notifyDelete',{id:{5:true}})
  assert.equal(s.notices[5],undefined)
  assert.deepEqual(calls,['notices'])
})
test('Transcription switches routes only for unknown actions, never for a timeout or a quota failure',async()=>{
  const paths=[]
  let response='UNKNOWN_METHOD'
  const p=new Portal({origin:'https://demo.bitrix24.ru',identity:{user:{id:1},csrf:'fixture'},send(){},session:{fetch:async(url,init)=>{
    paths.push(url)
    if(response==='NETWORK')throw Error('offline')
    if(!url.includes('ajax.php'))return Response.json({result:{fileId:7,status:'Pending'}})
    const body=new URLSearchParams(init.body)
    assert.equal(body.get('fileId'),'7')
    assert.equal(body.get('messageId'),'5')
    assert.equal(body.get('chatId'),'20')
    return Response.json({status:'error',errors:[{code:response}]})
  }}})
  const args={fileId:7,messageId:5,chatId:20}
  assert.equal((await p.run('transcribe',args)).status,'Pending')
  assert.equal(paths.length,2)
  response='LIMIT_IS_EXCEEDED_BAAS'
  await assert.rejects(p.run('transcribe',args),/Лимит расшифровок/)
  assert.equal(paths.length,3)
  response='NETWORK'
  await assert.rejects(p.run('transcribe',args),/Нет ответа от портала/)
  assert.equal(paths.length,4)
  p.close()
})
test('Named action fallback for chat history does not repeat reaction writes',async()=>{
  const paths=[]
  const p=new Portal({origin:'https://demo.bitrix24.ru',identity:{user:{id:1},csrf:'fixture'},send(){},session:{fetch:async url=>{
    paths.push(url)
    return Response.json(url.includes('ajax.php')?{status:'success',data:{messages:[]}}:{error:'ERROR_METHOD_NOT_FOUND'})
  }}})
  await p.run('history',{id:'chat20',chatId:20})
  await p.run('history',{id:'chat20',chatId:20})
  assert.equal(paths.filter(x=>x.includes('ajax.php')).length,2)
  await assert.rejects(p.run('reaction',{messageId:6,reaction:'like'}))
  assert.equal(paths.length,4)
  await assert.rejects(p.run('reaction',{messageId:6,reaction:'invalid'}))
  assert.equal(paths.length,4)
  p.close()
})
