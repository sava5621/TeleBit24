const {Pull} = require('./transport.cjs')
const {randomUUID}=require('node:crypto')
const reactions = require('./reactions.json')

function encode(obj, form = new URLSearchParams(), path = '') {
  for (const [k,v] of Object.entries(obj)) {
    if (v == null) continue
    const name = path ? path+'['+k+']' : k
    if (typeof v === 'object') encode(v,form,name)
    else form.append(name,String(v))
  }
  return form
}
const roleKeys = ['RESPONSIBLE_ID','CREATED_BY','ACCOMPLICE','AUDITOR']
const select = ['ID','TITLE','DESCRIPTION','DEADLINE','STATUS','PRIORITY','CHANGED_DATE',
 'CREATED_BY','RESPONSIBLE_ID','ACCOMPLICES','AUDITORS','GROUP_ID','CHAT_ID','CREATED_DATE','ALLOW_CHANGE_DEADLINE','STATUS_CHANGED_BY',
 'UF_TASK_WEBDAV_FILES','CLOSED_DATE','TAGS','START_DATE_PLAN','END_DATE_PLAN','PARENT_ID',
 'TASK_CONTROL','TIME_ESTIMATE','ALLOW_TIME_TRACKING','MATCH_WORK_TIME']
function num(id) {
  if (!/^[1-9]\d{0,14}$/.test(String(id))) throw Error('Неверный номер записи')
  return Number(id)
}
function dialog(id) {
  if (!/^(chat|sg)?[1-9]\d{0,14}$/.test(String(id))) throw Error('Неверный диалог')
  return String(id)
}
const failure = (message,code)=>Object.assign(Error(message),{code})
const loginRequired=()=>failure('Войдите на портал ещё раз','AUTH')
const unavailable=()=>failure('Нет ответа от портала. Проверьте соединение.','NETWORK')
const authErrors=new Set([
  'NO_AUTH','NO_AUTH_FOUND','NOT_AUTHORIZED','UNAUTHORIZED','AUTHORIZATION_REQUIRED','AUTHORIZATION_ERROR',
  'WRONG_AUTH','WRONG_AUTH_TYPE','INVALID_CREDENTIALS','TOKEN_EXPIRED','EXPIRED_TOKEN','INVALID_TOKEN',
  'SESSION','SESSION_EXPIRED','SESSION_INVALID','SESSION_ERROR','EXPIRED_SESSION','INVALID_SESSION','BAD_SESSION',
  'MAIN_SESSION','MAIN_INVALID_SESSION','MAIN_SESSION_EXPIRED','INVALID_SESSID','BAD_SESSID','EXPIRED_SESSID',
  'INVALID_CSRF','INVALID_CSRF_TOKEN','BAD_CSRF','CSRF_INVALID','CSRF_EXPIRED','CSRF_TOKEN_INVALID','CSRF_TOKEN_EXPIRED'
])
const needsLogin=code=>authErrors.has(String(code).toUpperCase().replace(/^ERROR_/,''))
const reads=new Set(['pull.config.get','user.current','im.recent.list','im.dialog.get',
  'im.v2.Chat.Message.list','im.v2.Chat.Message.tail','im.dialog.messages.get','im.dialog.users.list',
  'im.notify.get','im.v2.Chat.Pin.tail','im.dialog.messages.search','user.search','sonet_group.get',
  'tasks.task.list','tasks.task.get','task.checklistitem.getlist','disk.attachedObject.get','disk.file.get'])
function readOnly(method,data){
  if(method!=='batch')return reads.has(method)
  const commands=Object.values(data.cmd||{})
  return commands.length>0&&commands.every(cmd=>reads.has(String(cmd).split('?')[0]))
}

class Portal {
  constructor({origin,session,identity,send,restore}) {
    this.origin = origin
    this.session = session
    this.user = {...identity.user,id:num(identity.user.id)}
    this.csrf = identity.csrf
    this.restore = restore
    this.lifetime = new AbortController()
    this.generation = 0
    this.rejected = new Map()
    this.lastAccess = Date.now()
    this.send = send
    this.pending = new Map()
    this.webMethods = new Set()
    this.taskDownloads = new Map()
    this.pull = new Pull({origin,send,getConfig:()=>this.request('pull.config.get',{CACHE:'N'})})
    if (identity.config?.channels?.private?.id) this.pull.config = identity.config
  }
  close() {
    this.closed = true
    this.lifetime.abort()
    this.pull.stop()
    this.taskDownloads.clear()
    this.csrf = null
  }
  active(){
    if (this.closed) throw Error('Сеанс завершён')
    if (this.expired) throw loginRequired()
  }
  expire(){
    this.active()
    this.expired=true
    this.csrf=null
    this.pull.stop()
    this.send({type:'expired'})
    throw loginRequired()
  }
  reconnect(delay=0){
    if(!this.closed&&!this.expired)this.pull.retry(true,delay)
  }
  async refresh(){
    if(!this.restore)return this.expire()
    let identity
    try {identity=await this.restore(this.lifetime.signal)}
    catch {this.active();throw unavailable()}
    this.active()
    if(!identity?.csrf||Number(identity.user?.id)!==this.user.id)return this.expire()
    // Validate the same account before releasing queued requests, including writes.
    try{
      const profile=await this.exchange('user.current',{},false,identity)
      this.active()
      if(!profile?.ID)throw unavailable()
      this.generation++
      this.csrf=identity.csrf
      this.lastAccess=Date.now()
      return profile
    }catch(error){
      if(error.code==='REAUTH')return this.expire()
      if(error.code==='HTML')throw unavailable()
      throw error
    }
  }
  async request(method, data={},web=this.webMethods.has(method)) {
    this.active()
    const safe=readOnly(method,data)
    if(this.refreshing)await this.refreshing
    // No periodic HTTP pings. After a long idle period, check before the first write.
    if(!safe&&this.restore&&Date.now()-this.lastAccess>=15*60*1000){
      this.checking??=this.request('user.current').then(user=>{
        if(!user?.ID)throw unavailable()
      }).finally(()=>{this.checking=null})
      await this.checking
    }
    this.active()
    const generation=this.generation
    try{return await this.exchange(method,data,web)}
    catch(error){
      if(!['REAUTH','HTML'].includes(error.code))throw error
      this.active()
      if(!this.refreshing&&this.generation===generation){
        // A single unsupported endpoint must not continually reload a valid session.
        if(Date.now()-(this.rejected.get(method)||0)<15000)throw failure('Портал отклонил этот запрос. Повторите позже.','METHOD_ERROR')
        this.refreshing=this.refresh().finally(()=>{this.refreshing=null})
      }
      const profile=await this.refreshing
      this.active()
      if(!safe)throw failure('Соединение восстановлено. Проверьте результат перед повтором действия.','NOT_REPLAYED')
      if(method==='user.current'&&profile)return profile
      try{return await this.exchange(method,data,web)}
      catch(retry){
        if(retry.code==='HTML')throw unavailable()
        if(retry.code==='REAUTH'){
          this.rejected.set(method,Date.now())
          throw failure('Портал отклонил этот запрос. Повторите позже.','METHOD_ERROR')
        }
        throw retry
      }
    }
  }
  async exchange(method,data,web,candidate) {
    this.active()
    const generation=this.generation
    const csrf=candidate?.csrf||this.csrf
    const form = encode(data)
    form.set('sessid',csrf)
    const route=web?'/bitrix/services/main/ajax.php?action='+encodeURIComponent(method):'/rest/'+method+'.json'
    const result = await this.session.fetch(this.origin+route,{
      method:'POST', credentials:'include', redirect:'manual',
      headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8','X-Requested-With':'XMLHttpRequest',
        ...(web&&csrf?{'X-Bitrix-Csrf-Token':csrf}:{})},
      body:form.toString(),signal:AbortSignal.any([this.lifetime.signal,AbortSignal.timeout(method==='im.v2.File.upload'?120000:25000)])
    }).catch(()=>{throw unavailable()})
    this.active()
    if(result.status>=500||result.status===408||result.status===429){
      await result.body?.cancel().catch(()=>{})
      throw unavailable()
    }
    const payload = await result.json().catch(()=>null)
    this.active()
    if(result.status===401)throw failure('Требуется проверка входа','REAUTH')
    if(!payload||typeof payload!=='object'){
      if(result.status===403)throw failure('Нет доступа к этой записи на портале','ACCESS_DENIED')
      if(result.type==='opaqueredirect'||(result.status>=300&&result.status<400)||result.headers.get('content-type')?.includes('text/html'))
        throw failure('Портал вернул страницу вместо данных','HTML')
      throw failure('Некорректный ответ портала','FORMAT')
    }
    if(web&&payload.status==='error') {
      payload.error=payload.errors?.[0]?.code||'METHOD_ERROR'
      payload.error_description=payload.errors?.[0]?.message
    }
    if(method==='batch'&&!Object.keys(payload.result?.result||{}).length){
      const failures=Object.values(payload.result?.result_error||{})
      if(failures.length&&failures.every(row=>needsLogin(row?.error)))throw failure('Требуется проверка входа','REAUTH')
    }
    // A missing method cannot have executed. Never repeat a write on a transport or permission failure.
    if(!web && /^(ERROR_)?(METHOD_NOT_FOUND|UNKNOWN_METHOD)$/i.test(String(payload.error)) &&
       ['im.v2.Chat.Message.list','im.v2.Chat.Message.tail','im.v2.Chat.Pin.tail','im.v2.Chat.Message.send'].includes(method)) {
      this.webMethods.add(method)
      return this.request(method,data,true)
    }
    if (payload.error || !result.ok) {
      const code = String(payload.error || result.status)
      if (needsLogin(code)) throw failure('Требуется проверка входа','REAUTH')
      if (/QUERY_LIMIT|OVERLOAD/.test(code)) throw Error('Портал временно ограничил запросы. Повторите позже.')
      if (/ACCESS|DENIED|FORBIDDEN/.test(code)) throw Error('Нет доступа к этой записи на портале')
      const reason=method==='im.v2.Disk.File.transcribe'&&({
        FILE_NOT_TRANSCRIBABLE:'Битрикс24 не поддерживает расшифровку этого файла',
        TRANSCRIPTION_NOT_ACTIVE:'Расшифровка на портале отключена',
        LIMIT_IS_EXCEEDED_BAAS:'Лимит расшифровок Битрикс24 исчерпан',
        TRANSCRIPTION_SERVICE_ERROR:'Сервис расшифровки Битрикс24 временно недоступен',
        FILE_SIZE_EXCEEDED:'Запись слишком большая для расшифровки в Битрикс24'
      })[code]
      throw failure(String(reason || payload.error_description || 'Портал не выполнил запрос ('+code+')').slice(0,200),code)
    }
    const value=web?payload.data:payload.result
    if(method==='user.current'&&value?.ID&&Number(value.ID)!==this.user.id)return this.expire()
    if(candidate&&typeof payload.sessid==='string'&&payload.sessid)candidate.csrf=payload.sessid
    if(!candidate&&!this.refreshing&&generation===this.generation){
      if(typeof payload.sessid==='string'&&payload.sessid&&payload.sessid!==this.csrf){
        this.csrf=payload.sessid
        this.generation++
      }
      this.lastAccess=Date.now()
    }
    return value
  }
  async searchTasks(query,start=0) {
    if(!query||!Number.isSafeInteger(start)||start<0)throw Error('Проверьте параметры поиска')
    const number=query.match(/^(?:№|#)?\s*([1-9]\d{0,14})$/)
    const tag=!number&&query.match(/^#\s*(.+)$/)
    const command=filter=>'tasks.task.list?'+encode({order:{CHANGED_DATE:'desc',ID:'desc'},filter,select,start})
    // Deliberately omit the four role filters. Portal permissions delimit search results.
    const cmd={}
    if(number&&!start)cmd.number=command({ID:num(number[1])})
    if(!number||/^\d/.test(query))cmd.matches=command(tag?{TAG:tag[1]}:{TITLE:query})
    if(!Object.keys(cmd).length)throw Error('Неверная страница поиска')
    const response=await this.request('batch',{halt:0,cmd})
    const rows=new Map()
    for(const key of Object.keys(cmd)){
      const tasks=response?.result?.[key]?.tasks
      if(!Array.isArray(tasks))throw Error('Не удалось выполнить поиск задач в Битрикс24')
      for(const row of tasks)rows.set(String(row.id??row.ID),row)
    }
    const next=Number(response.result_next?.matches)
    return {tasks:[...rows.values()],next:Number.isSafeInteger(next)&&next>start?next:null}
  }
  async taskList(pages) {
    const cmd = {}
    for (const role of roleKeys) {
      const start = pages ? pages[role] : 0
      if (!Number.isInteger(start) || start<0) continue
      cmd[role] = 'tasks.task.list?'+encode({order:{CHANGED_DATE:'desc'}, filter:{[role]:this.user.id},select,start})
    }
    const result = await this.request('batch',{halt:0,cmd})
    const tasks = new Map(), next = {}
    for (const role of Object.keys(cmd)) {
      const rows = result?.result?.[role]?.tasks
      if (!Array.isArray(rows)) throw Error('Не удалось получить задачи. Проверьте доступ к модулю задач.')
      for (const t of rows) tasks.set(String(t.id),t)
      const more = Number(result.result_next?.[role])
      if (more>0) next[role] = more
    }
    return {tasks:[...tasks.values()],pages:Object.keys(next).length?next:null}
  }
  async taskDetails(id) {
    const taskId=num(id)
    const pack=await this.request('batch',{halt:0,cmd:{
      detail:'tasks.task.get?'+encode({taskId,select}),
      checklist:'task.checklistitem.getlist?TASKID='+taskId
    }})
    const task=pack.result?.detail?.task
    if (!task?.id) throw Error('Не удалось получить подробности задачи. Проверьте права доступа.')
    const values=x=>x&&typeof x==='object'?Object.values(x):[]
    const ids=[...new Set(values(task.ufTaskWebdavFiles||task.UF_TASK_WEBDAV_FILES).map(x=>String(x.id||x.ID||x)).filter(x=>/^[1-9]\d*$/.test(x)))]
    const files=[]
    const add=(raw,key,label)=>{
      const name=raw?.NAME||raw?.name
      const url=raw?.DOWNLOAD_URL||raw?.urlDownload
      const object=raw?.OBJECT_ID||raw?.objectId
      const fileKey=taskId+':'+key
      if (name && (url||object)) this.taskDownloads.set(fileKey,{url,object})
      else this.taskDownloads.delete(fileKey)
      files.push({id:fileKey,name:name||'Вложение №'+key,size:Number(raw?.SIZE||raw?.size)||0,label,
        taskFile:fileKey,unavailable:!this.taskDownloads.has(fileKey)})
    }
    for (let i=0;i<ids.length;i+=50) {
      const chunk=ids.slice(i,i+50)
      const cmd=Object.fromEntries(chunk.map(key=>['file'+key,'disk.attachedObject.get?id='+num(key)]))
      const response=await this.request('batch',{halt:0,cmd})
      for (const key of chunk) add(response.result?.['file'+key],key,'Задача')
    }
    const checklist=values(pack.result?.checklist).map(row=>{
      const attachments=values(row.ATTACHMENTS||row.attachments)
      attachments.forEach((file,i)=>add(file,'item'+row.ID+'-'+i,row.TITLE||'Чек-лист'))
      return {id:String(row.ID||row.id),title:row.TITLE||row.title,done:row.IS_COMPLETE==='Y'||row.isComplete===true,
        parent:Number(row.PARENT_ID??row.parentId??-1)}
    })
    return {task,files,checklist,checklistError:!!pack.result_error?.checklist}
  }
  async fileLocation(key) {
    const file=this.taskDownloads.get(key)
    if (!file) throw Error('Вложение недоступно. Откройте задачу заново.')
    if (file.url) return file.url
    const raw=await this.request('disk.file.get',{id:num(file.object)})
    if (!raw.DOWNLOAD_URL) throw Error('Нет доступа к файлу')
    return raw.DOWNLOAD_URL
  }
  async run(action,p={}) {
    // Limit IPC to the actions the two screens support. Never retry a write.
    if (!['recent','history','tasks','searchTasks','getTask','taskDetails','people','find','dialog','pins','members','notices'].includes(action)) return this.command(action,p)
    const key = JSON.stringify([action,p])
    if (!this.pending.has(key)) this.pending.set(key,this.command(action,p).finally(()=>this.pending.delete(key)))
    return this.pending.get(key)
  }
  async command(action,p) {
    const call = (method,params)=>this.request(method,params)
    const search = ()=>String(p.query||'').trim().slice(0,160)
    switch (action) {
      case 'recent': return call('im.recent.list',{LIMIT:50,OFFSET:Math.max(Number(p.offset)||0,0),GET_ORIGINAL_TEXT:'Y'})
      case 'dialog': return call('im.dialog.get',{DIALOG_ID:dialog(p.id)})
      case 'receipts': {
        const ids=[...new Set(p.ids.map(dialog))].slice(0,50)
        const cmd=Object.fromEntries(ids.map(id=>['chat_'+id,'im.dialog.get?DIALOG_ID='+id]))
        const batch=await call('batch',{cmd,halt:0})
        const output={}
        for (const id of ids) {
          const d=batch.result?.['chat_'+id]
          if (d) output[id]={readed_list:d.readed_list||d.readedList,last_message_views:d.last_message_views||d.lastMessageViews}
        }
        return output
      }
      case 'history': {
        if (p.chatId && !this.legacyHistory) {
          const page=p.before||p.after
          try {
            const data=await call('im.v2.Chat.Message.'+(page?'tail':'list'),{chatId:num(p.chatId),limit:50,
              ...(page?{filter:{lastId:num(page)},order:{id:p.after?'ASC':'DESC'}}:{ignoreMark:'N'})})
            if (data?.messages) return data
          } catch(e) {
            if (e.code==='AUTH'||e.code==='NETWORK') throw e
            if (/METHOD_NOT_FOUND|UNKNOWN_METHOD|method not found/i.test(e.message)) this.legacyHistory=true
          }
        }
        return call('im.dialog.messages.get',{DIALOG_ID:dialog(p.id),LIMIT:50,
          LAST_ID:p.before?num(p.before):undefined,FIRST_ID:p.after?num(p.after):undefined})
      }
      case 'members': return call('im.dialog.users.list',{DIALOG_ID:dialog(p.id),LIMIT:50,LAST_ID:p.last?num(p.last):0})
      case 'notices': return call('im.notify.get',{LIMIT:30,CONVERT_TEXT:'N',...(p.last?{LAST_ID:num(p.last),LAST_TYPE:p.type===1?1:3}:{})})
      case 'reaction': {
        if (typeof p.reaction!=='string'||!Object.hasOwn(reactions,p.reaction)) throw Error('Нет такой реакции')
        try {return await call('im.v2.Chat.Message.Reaction.'+(p.remove?'delete':'add'),{messageId:num(p.messageId),reaction:p.reaction})}
        catch(e){
          if(!p.remove&&e.code==='REACTION_NOT_FOUND')throw Error('Ваш портал пока не поддерживает эту реакцию')
          throw e
        }
      }
      case 'transcribe': {
        const fields={chatId:num(p.chatId),fileId:num(p.fileId)}
        if(p.messageId)fields.messageId=num(p.messageId)
        try {return await this.request('im.v2.Disk.File.transcribe',fields,true)}
        catch(e){
          if(!/^(ERROR_)?(METHOD_NOT_FOUND|UNKNOWN_METHOD)$/i.test(e.code||''))throw e
          return this.request('im.v2.Disk.File.transcribe',fields,false)
        }
      }
      case 'pins': return call('im.v2.Chat.Pin.tail',{chatId:num(p.chatId),limit:50,order:{id:'DESC'},filter:p.last?{lastId:num(p.last)}:undefined})
      case 'find': return call('im.dialog.messages.search',{CHAT_ID:num(p.chatId),SEARCH_MESSAGE:search(),LIMIT:50})
      case 'people': return search().length>=2 ? call('user.search',{FIND:search(),ACTIVE:'Y'}) : []
      case 'projects': return call('sonet_group.get',{ORDER:{NAME:'ASC'},FILTER:{ACTIVE:'Y',...(search()?{'%NAME':search()}:{})}})
      case 'createGroup': {
        const title=String(p.title||'').trim().slice(0,128)
        const users=[...new Set((p.users||[]).map(num))].filter(id=>id!==this.user.id)
        if(!title||!users.length)throw Error('Введите название и добавьте участников')
        return num(await call('im.chat.add',{TYPE:'CHAT',TITLE:title,USERS:users}))
      }
      case 'read': return call('im.dialog.read',{DIALOG_ID:dialog(p.id),MESSAGE_ID:num(p.message)})
      case 'editMessage': {
        // Bitrix24 interprets an empty MESSAGE as a deletion.
        if(typeof p.text!=='string'||!p.text.trim())throw Error('Введите текст сообщения')
        if(p.text.length>20000)throw Error('Сократите сообщение до 20 000 символов')
        return call('im.message.update',{MESSAGE_ID:num(p.messageId),MESSAGE:p.text})
      }
      case 'deleteMessage': return call('im.message.delete',{MESSAGE_ID:num(p.messageId)})
      case 'forwardMessage': {
        const uuid=randomUUID()
        const result=await call('im.v2.Chat.Message.send',{
          dialogId:dialog(p.id),fields:{forwardIds:{[uuid]:num(p.messageId)}}
        })
        const id=result?.uuidMap?.[uuid]
        if(!id)throw Error('Нет подтверждения пересылки. Проверьте чат перед повтором.')
        return {id:num(id)}
      }
      case 'send': {
        const message = String(p.text||'')
        if (message.length>20000) throw Error('Сократите сообщение до 20 000 символов')
        if (p.file) {
          const {name,content} = p.file
          if (!name || typeof content!=='string' || content.length>28e6 || !/^[a-zA-Z0-9+/=]+$/.test(content)) throw Error('Файл недоступен или больше 20 МБ')
          const result = await call('im.v2.File.upload',{dialogId:dialog(p.id),fields:{name:String(name).slice(0,255),content,message}})
          return {id:num(result.messageId),file:result.file}
        }
        if (!message.trim()) throw Error('Введите сообщение')
        const id = await call('im.message.add',{DIALOG_ID:dialog(p.id),MESSAGE:message,REPLY_ID:p.reply?num(p.reply):undefined})
        return {id:num(id)}
      }
      case 'tasks': return this.taskList(p.pages)
      case 'searchTasks': return this.searchTasks(search(),p.start)
      case 'taskDetails': return this.taskDetails(p.id)
      case 'getTask': return (await call('tasks.task.get',{taskId:num(p.id),select})).task
      case 'complete':
      case 'start':
      case 'pause':
      case 'defer':
      case 'approve':
      case 'disapprove':
      case 'renew': return call('tasks.task.'+action,{taskId:num(p.id)})
      case 'saveTask': {
        const title = String(p.title||'').trim().slice(0,255)
        if (!title) throw Error('Введите название задачи')
        const fields = {TITLE:title,DESCRIPTION:String(p.description||'').slice(0,50000),
          RESPONSIBLE_ID:num(p.responsible),PRIORITY:p.important?2:1,DEADLINE:p.deadline?new Date(p.deadline).toISOString():''}
        for(const [key,field] of [['helpers','ACCOMPLICES'],['watchers','AUDITORS'],['tags','TAGS']]){
          if(!Array.isArray(p[key]))continue
          const values=[...new Set(p[key].map(v=>key==='tags'?String(v).trim().slice(0,100):num(v)).filter(Boolean))]
          if(values.length||p.id)fields[field]=values.length?values:''
        }
        for(const [key,field] of [['control','TASK_CONTROL'],['flexible','ALLOW_CHANGE_DEADLINE'],['workTime','MATCH_WORK_TIME']]){
          if(typeof p[key]==='boolean')fields[field]=p[key]?'Y':'N'
        }
        if(p.projectId!=null)fields.GROUP_ID=p.projectId?num(p.projectId):0
        if(p.parentId!=null){
          if(p.id&&String(p.parentId)===String(p.id))throw Error('Выберите другую родительскую задачу')
          fields.PARENT_ID=p.parentId?num(p.parentId):0
        }
        if(p.startPlan!=null||p.endPlan!=null){
          if((p.startPlan||p.endPlan)&&!(Date.parse(p.startPlan)<Date.parse(p.endPlan)))throw Error('Проверьте даты плана')
          fields.START_DATE_PLAN=p.startPlan?new Date(p.startPlan).toISOString():''
          fields.END_DATE_PLAN=p.endPlan?new Date(p.endPlan).toISOString():''
        }
        if(p.minutes!=null){
          if(!Number.isSafeInteger(p.minutes)||p.minutes<0||p.minutes>10000000)throw Error('Проверьте оценку времени')
          fields.TIME_ESTIMATE=p.minutes*60
          if(p.minutes)fields.ALLOW_TIME_TRACKING='Y'
        }
        const result = await call(p.id?'tasks.task.update':'tasks.task.add',{taskId:p.id?num(p.id):undefined,fields})
        return result.task || await this.command('getTask',{id:p.id||result.id})
      }
      default: throw Error('Неизвестная команда')
    }
  }
}

module.exports = {Portal,encode,roleKeys}
