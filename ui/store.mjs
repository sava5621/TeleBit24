import {plain,messageContent,removedMessage,arr,chat,person,message,mergeMessages,byId,task,finished,participating,pushMessage,taskEvent,notificationTask,readThrough,presence} from './model.mjs'
import {createDemo} from './demo.mjs'
import {patternSeed,taskReference} from './discussions.mjs'
import {portalLink} from './links.mjs'
import {needsReview} from './board.mjs'
import {summary} from './format.mjs'
import {settingsKey,readSettings,inFolder} from './preferences.mjs'
import {ingest,handleUpdate,notice,localReaction,pinsFrom,getTranscript} from './features.mjs'

export class Workspace {
  constructor(api,user,host,render,demo=false) {
    this.api=api
    this.me=person(user)
    this.host=host
    this.render=render
    this.demo=demo
    this.settingsKey=settingsKey(host,this.me.id)
    this.autoLinks=true
    try {this.autoLinks=globalThis.localStorage?.getItem(this.settingsKey+':autoLinks')!=='off'}catch{}
    const prefs=readSettings(this.settingsKey)
    this.folders=prefs.folders
    this.patterns={}
    try {this.patterns=JSON.parse(globalThis.localStorage?.getItem(this.settingsKey+':patterns')||'{}')||{}}catch{}
    this.muted=prefs.muted
    this.folderId=''
    this.details={}
    this.dialogLoaded={}
    this.reactions={}
    this.reacting={}
    this.pins={}
    this.members={}
    this.transcripts=Object.create(null)
    this.notices={}
    this.newNotices=new Set()
    this.receipts={}
    this.section='chat'
    this.connection=demo?'demo':'connecting'
    this.chats={}
    this.users={[this.me.id]:this.me}
    this.tasks={}
    this.searchOnly=new Set()
    this.taskSearch=null
    this.messages={}
    this.chatFiles={}
    this.loaded={}
    this.loading={}
    this.errors={}
    this.drafts={}
    this.more={}
    this.typing={}
    this.timers={}
    this.reading={}
    this.query=''
    this.filter='active'
    this.seen=new Set()
    this.dialog=''
    this.taskId=''
    this.closed=false
    this.bottom=true
  }
  static demo(render) {
    const data=createDemo()
    return new Workspace(data,data.user,'Деморежим',render,true)
  }
  call(name,data={}) {return this.closed?Promise.reject(Error('Сеанс завершён')):this.api.call(name,data)}
  change(values={}) {
    if (this.closed) return
    Object.assign(this,values)
    if(this.taskSearch&&(this.section!=='task'||this.query.trim()!==this.taskSearch.query)){
      this.taskSearch=null
      clearTimeout(this.timers.taskSearch)
    }
    this.render()
  }
  dispose() {
    this.closed=true
    for (const timer of Object.values(this.timers)) clearTimeout(timer)
  }
  toggleAutoLinks(){
    const autoLinks=!this.autoLinks
    try{localStorage.setItem(this.settingsKey+':autoLinks',autoLinks?'on':'off')}
    catch{this.toast('Не удалось сохранить настройку предпросмотра')}
    this.change({autoLinks})
  }
  later(key,fn,ms) {
    clearTimeout(this.timers[key])
    if (!this.closed) this.timers[key]=setTimeout(fn,ms)
  }
  toast(err) {
    this.change({notice:String(err?.message||err)})
    this.later('notice',()=>this.change({notice:''}),5000)
  }
  async load(key,fn) {
    if (this.loading[key]) return
    this.loading[key]=true
    this.errors[key]=''
    this.change()
    try { await fn() }
    catch (e) { this.errors[key]=e.message }
    finally { this.loading[key]=false; this.change() }
  }
  start() {
    this.recent()
    this.taskList()
  }
  preferences(folders,muted,folderId=this.folderId) {
    try {globalThis.localStorage?.setItem(this.settingsKey,JSON.stringify({folders,muted}))}
    catch {this.toast('Не удалось сохранить настройки чатов');return false}
    this.change({folders,muted,folderId})
    return true
  }
  isMuted(c) {return this.muted[c.id]??!!c.muted}
  toggleMute(c) {
    const value=!this.isMuted(c)
    if (this.preferences(this.folders,{...this.muted,[c.id]:value})) {
      this.toast(value?'Уведомления чата отключены':'Уведомления чата включены')
    }
  }
  get folder(){return this.folderId==='task-chats'?{id:'task-chats'}:this.folders.find(f=>f.id===this.folderId)}
  identify(c,t){
    if(!c||!c.group||!(c.isTask||t))return
    c.isTask=true
    if(t)c.taskId=t.id
    if(!t&&c.unknown)return
    const key='chat'+c.chatId
    if(!Number.isInteger(this.patterns[key])){
      this.patterns[key]=patternSeed(t?.title||c.title)
      try{globalThis.localStorage?.setItem(this.settingsKey+':patterns',JSON.stringify(this.patterns))}catch{}
    }
    c.pattern=this.patterns[key]
    if(t){
      t.pattern=c.pattern
      if(c.taskOnly||c.unknown)c.title=t.title
    }
  }
  linkDiscussion(t){
    if(!(t?.chatId>0))return
    const id='chat'+t.chatId
    const c=Object.values(this.chats).find(c=>c.group&&c.chatId===t.chatId)||
      (this.chats[id]??={id,chatId:t.chatId,title:t.title,group:true,counter:0,taskOnly:true})
    this.identify(c,t)
  }
  removeTask(id){
    const key='chat'+this.tasks[id]?.chatId,c=this.chats[key]
    if(c?.taskId===String(id)){
      if(c.taskOnly)delete this.chats[key]
      else delete c.taskId
    }
    delete this.tasks[id]
    this.searchOnly.delete(String(id))
    delete this.details[id]
  }
  updatePresence(id,info) {
    if (!id || !/^\d+$/.test(id)) return
    const state=presence(info)
    for (const target of [this.users[id],this.chats[id]]) {
      if (target) Object.assign(target,state,{activity:state.activity||target.activity})
    }
    this.expirePresence()
  }
  expirePresence() {
    let next=Infinity
    const now=Date.now()
    for (const c of [...Object.values(this.chats),...Object.values(this.users)]) {
      if (!c.online || !c.until) continue
      if (c.until<=now) c.online=false
      else next=Math.min(next,c.until)
    }
    clearTimeout(this.timers.presence)
    if (Number.isFinite(next)) this.later('presence',()=>{this.expirePresence();this.change()},next-now+10)
  }
  receipt(c,mid) {
    if (!c || !Number.isSafeInteger(+mid) || +mid<=0) return
    this.receipts[c.id]=c.readThrough=Math.max(this.receipts[c.id]||0,c.readThrough||0,+mid)
  }
  async dialogInfo(id) {
    if (this.dialogLoaded[id] || this.demo || this.closed) return
    this.dialogLoaded[id]=true
    try {
      const data=await this.call('dialog',{id})
      const c=this.chats[id]
      if (!data || !c) return
      if (data.id && !c.chatId && +data.id>0) c.chatId=+data.id
      if (data.name && c.unknown) {c.title=plain(data.name); c.photo=data.avatar; c.unknown=false}
      const ref=taskReference(data)
      if(ref.isTask||c.isTask){c.isTask=true;c.taskId=ref.taskId||c.taskId;this.identify(c)}
      if(this.dialog===id && this.section==='chat')this.loadPins(c)
      this.receipt(c,readThrough(data,c,this.me.id))
      this.change()
    } catch {delete this.dialogLoaded[id]}
  }
  async recentReceipts(chats) {
    // On reconnect there can be more than one page of unconfirmed previews.
    const ids=[...new Set(chats.filter(c=>c.last?.author==this.me.id && c.last.id>(c.readThrough||0) &&
      !this.dialogLoaded[c.id] && /^(chat|sg)?[1-9]\d{0,14}$/.test(c.id)).map(c=>c.id))]
    if (this.demo || !ids.length) return
    for (const id of ids) this.dialogLoaded[id]=true
    for (let i=0;i<ids.length && !this.closed;i+=50) {
      const batch=ids.slice(i,i+50)
      const result=await this.call('receipts',{ids:batch}).catch(()=>null)
      for (const id of batch) {
        const c=this.chats[id]
        if (!c || !result?.[id]) {delete this.dialogLoaded[id];continue}
        this.receipt(c,readThrough(result[id],c,this.me.id))
      }
      this.change()
    }
  }
  sectionTo(section) {
    this.change({section,query:'',form:null,menu:false,notice:''})
    if(section==='notices'){
      this.newNotices.clear()
      if(!this.noticesLoaded) this.loadNotices()
    }
  }
  async loadNotices(more=false) {
    await this.load('notices',async()=>{
      const data=await this.call('notices',more?this.noticePage:{})
      const rows=arr(data.notifications||data.items||data).map(notice)
      ingest(this,data)
      for (const n of rows) if(n.id)this.notices[n.id]=n
      const tail=rows.at(-1)
      this.noticePage=rows.length>=30 && tail?.id && (!more||this.noticePage?.last!==tail.id)?{last:tail.id,type:tail.type}:null
      this.noticesLoaded=true
    })
  }
  async loadMembers(c,more=false) {
    if (!more && this.members[c.id]) return
    await this.load('members'+c.id,async()=>{
      const prev=this.members[c.id]||{ids:[],last:0}
      const data=await this.call('members',{id:c.id,last:prev.last})
      const rows=arr(data.users||data)
      ingest(this,{users:rows})
      const ids=[...new Set([...prev.ids,...rows.map(u=>String(u.id))])]
      const last=Number(rows.at(-1)?.id)
      this.members[c.id]={ids,last,more:rows.length>=50 && last>prev.last}
      if (!this.members[c.id].more) c.count=ids.length
      this.expirePresence()
    })
  }
  async loadPins(c,refresh=false) {
    if(!c?.chatId || (this.pins[c.id]||this.errors['pins'+c.id])&&!refresh)return
    await this.load('pins'+c.id,async()=>{
      const all=new Map()
      let last
      do {
        const data=await this.call('pins',{chatId:c.chatId,last})
        const rows=pinsFrom(data)
        ingest(this,data)
        for(const pin of rows) all.set(pin.mid,pin)
        const end=rows.at(-1)?.id
        last=rows.length===50 && (!last||end<last)?end:null
      }while(last&&!this.closed)
      this.pins[c.id]=[...all.values()]
    })
  }
  async react(mid,reaction) {
    if(this.reacting[mid])return
    const current=this.reactions[mid]
    const remove=!!current?.[reaction]?.mine
    this.reacting[mid]=true
    this.change()
    try {
      const result=await this.call('reaction',{messageId:mid,reaction,remove})
      if (result===false)throw Error('Не удалось изменить реакцию')
      this.reactions[mid]=localReaction(this.reactions[mid]||{},reaction,this.me.id,remove)
    }catch(e){this.toast(e)}
    finally{delete this.reacting[mid];this.change()}
  }
  transcriptRef(id){
    if(this.demo||!id||!/^([1-9]\d*|task-[1-9]\d*(?::(?:\d+|item\d+-\d+))?)$/.test(id))return null
    return {host:this.host,user:this.me.id,id:String(id)}
  }
  rememberTranscript(id,text,source='portal'){
    if(this.closed||!id||!text?.trim())return
    const previous=this.transcripts[id]
    if(previous?.text&&(source==='local'||previous.text===text&&previous.source===source))return
    this.transcripts[id]={text,source,pending:false,error:''}
    const ref=this.transcriptRef(id)
    if(ref)this.call('saveTranscript',{...ref,text,source}).catch(()=>{
      if(this.closed||this.transcriptWarning)return
      this.transcriptWarning=true
      this.toast('Не удалось сохранить расшифровку на диске. Текст доступен до закрытия приложения.')
    })
    this.change()
  }
  async restoreTranscript(id,provided){
    if(provided)return this.rememberTranscript(id,provided)
    const ref=this.transcriptRef(id)
    if(this.closed||!ref||this.transcripts[id])return
    const loading=this.transcripts[id]={loading:true}
    this.change()
    const row=await this.call('loadTranscript',ref).catch(()=>null)
    if(this.closed||this.transcripts[id]!==loading)return
    this.transcripts[id]=row?.text?{text:row.text,source:row.source}:{}
    this.change()
  }
  transcriptResult(id,raw,reason=''){
    const row=raw?.data??raw?.result??raw
    const text=getTranscript(row)||(typeof row?.text==='string'?row.text.trim():'')
    if(text)return this.rememberTranscript(id,text)
    if(this.transcripts[id]?.text)return
    const pending=/pending|processing|progress/i.test(row?.status||row?.transcription?.status||'')
    const error=reason||row?.errorMessage||(row?.errorCode?'Битрикс24 не смог распознать речь ('+row.errorCode+')':'Расшифровка недоступна на портале')
    this.transcripts[id]={pending,localPending:this.transcripts[id]?.localPending,error:pending?'':String(error).slice(0,200)}
    if(pending)this.later('transcript'+id,()=>{
      if(this.transcripts[id]?.pending){this.transcripts[id]={error:'Расшифровка ещё не пришла'};this.change()}
    },120000)
    this.change()
  }
  async transcribe(file,c) {
    if(this.transcripts[file.id]?.pending||this.transcripts[file.id]?.text||this.transcripts[file.id]?.loading)return
    this.transcripts[file.id]={pending:true}
    this.change()
    try {this.transcriptResult(file.id,await this.call('transcribe',{chatId:file.chatId||c?.chatId,fileId:file.id,messageId:file.messageId}))}
    catch(e){this.transcriptResult(file.id,null,e.message)}
  }
  openChat(id,entry,fromTask='') {
    id=String(id)
    if (!this.chats[id]) this.chats[id]=entry||{id,group:id.startsWith('chat'),title:'Чат '+id,counter:0}
    delete this.chats[id].taskOnly
    if (!inFolder(this.folder,this.chats[id])) this.folderId=''
    this.change({section:'chat',dialog:id,query:'',menu:false,form:null,bottom:true,fromTask,notice:''})
    if (this.chats[id].chatId || this.chats[id].last) this.dialogInfo(id)
    this.loadPins(this.chats[id])
    if (!this.loaded[id]) this.history(id)
    else this.markRead()
  }
  openTask(id,keepQuery=false) {
    this.board=false
    const filter=this.tasks[id] && finished(this.tasks[id])?'done':'active'
    this.change({section:'task',taskId:String(id),form:null,query:keepQuery?this.query:'',filter:keepQuery?this.filter:filter,menu:false})
    this.loadDetails(id)
  }
  prepareDiscussion(id,t) {
    if(!id||!(t.chatId>0))return
    const c=this.chats[id]??={id,chatId:t.chatId,title:t.title,group:true,counter:0,taskOnly:true}
    this.identify(c,t)
    this.loadPins(c)
    if(!this.loaded[id])this.history(id)
    else this.dialogInfo(id)
  }
  activeDialog() {
    if(this.section==='chat')return this.dialog
    if(this.section!=='task'||this.form||!this.taskEditor)return ''
    const {id,element}=this.taskEditor
    if(this.tasks[this.taskId]?.chatId!==this.chats[id]?.chatId || document.activeElement!==element)return ''
    // Only acknowledge the linked chat while its composer is actually visible.
    const rect=element.getBoundingClientRect()
    return rect.bottom>0 && rect.top<window.innerHeight ? id:''
  }
  async recent(more=false) {
    await this.load('recent',async()=>{
      const offset=more?this.offset:0
      const result=await this.call('recent',{offset})
      const rows=result.items||result
      if (!Array.isArray(rows)) throw Error('Портал не вернул список чатов')
      this.offset=offset+50
      this.hasChats=!!(result.hasMore??result.hasMorePages)
      for (const row of rows) {
        const c=chat(row,this.me.id), prev=this.chats[c.id]
        c.readThrough=this.receipts[c.id]||0
        this.receipt(c,readThrough(row.chat||row,c,this.me.id))
        if (c.last?.author==this.me.id && c.last.read) this.receipt(c,c.last.id)
        if (row.user?.id) this.users[c.id]=person(row.user)
        if(prev?.isTask){c.isTask=true;c.taskId=c.taskId||prev.taskId}
        this.identify(c)
        if (!prev || (prev.last?.id||0)<=(c.last?.id||0)) this.chats[c.id]=c
        else if(c.isTask)Object.assign(prev,{isTask:true,taskId:c.taskId,pattern:c.pattern})
      }
      this.expirePresence()
      this.recentReceipts(rows.map(row=>this.chats[row.id]).filter(Boolean))
      if (this.demo && !this.dialog) this.openChat('chat20')
    })
  }
  get taskFeed(){
    const search=this.taskSearch
    if(search)return {...search,rows:[...search.ids].map(id=>this.tasks[id]).filter(Boolean)}
    return {rows:Object.values(this.tasks).filter(t=>!this.searchOnly.has(t.id)),filter:this.filter,
      loading:this.loading.tasks,error:this.errors.tasks,next:this.pages}
  }
  setTaskQuery(query){
    const term=query.trim()
    if(term===(this.taskSearch?.query||''))return this.change({query})
    clearTimeout(this.timers.taskSearch)
    // Keep an open result accessible, but do not add portal-wide hits to the user's task list.
    for(const id of this.searchOnly)if(id!==this.taskId&&!this.details[id]){
      delete this.tasks[id]
      this.searchOnly.delete(id)
    }
    this.taskSearch=term?{query:term,ids:new Set(),filter:'all',waiting:true}:null
    this.change({query})
    if(term)this.later('taskSearch',()=>this.searchTasks(),this.demo?0:350)
  }
  async searchTasks(){
    const search=this.taskSearch
    if(!search||search.loading||this.closed)return
    clearTimeout(this.timers.taskSearch)
    const start=search.next||0
    Object.assign(search,{loading:true,waiting:false,error:''})
    this.change()
    try{
      const result=await this.call('searchTasks',{query:search.query,start})
      if(this.closed||this.taskSearch!==search)return
      if(!Array.isArray(result?.tasks))throw Error('Битрикс24 не вернул результаты поиска')
      if(!start)search.ids.clear()
      for(const row of result.tasks){
        const t=task(row)
        if(!/^[1-9]\d*$/.test(t.id))continue
        if(!this.tasks[t.id])this.searchOnly.add(t.id)
        if(!this.tasks[t.id]||this.tasks[t.id].changed<t.changed)this.tasks[t.id]=t
        search.ids.add(t.id)
      }
      search.next=result.next
    }catch(e){search.error=e.message}
    finally{
      search.loading=false
      if(this.taskSearch===search)this.change()
    }
  }
  async taskList(more=false) {
    await this.load('tasks',async()=>{
      const result=await this.call('tasks',{pages:more?this.pages:undefined})
      if (!Array.isArray(result?.tasks)) throw Error('Не удалось получить задачи')
      this.pages=result.pages
      for (const raw of result.tasks) {
        const t=task(raw)
        this.searchOnly.delete(t.id)
        if (!this.tasks[t.id] || this.tasks[t.id].changed<=t.changed) this.tasks[t.id]=t
        this.linkDiscussion(this.tasks[t.id])
      }
      if (!this.taskId && this.demo) this.taskId='1142'
    })
  }
  mergeHistory(id,data) {
    ingest(this,data)
    const files=byId(data.files)
    const urls=byId(data.urls||data.urlPreviews)
    const rows=arr(data.messages).map(m=>message({chatId:data.chatId||this.chats[id]?.chatId,...m},files,urls))
    this.chatFiles[id]={...this.chatFiles[id],...files,...byId(rows.flatMap(m=>m.attachments).filter(f=>f.id && f.name!=='Вложение'))}
    for (const u of arr(data.users)) {
      this.users[u.id]=person(u)
      if (String(u.id)===id && (u.last_activity_date || u.lastActivityDate || u.isOnline!==undefined || u.status==='offline')) this.updatePresence(id,u)
    }
    const c=this.chats[id]
    this.receipt(c,readThrough(data,c,this.me.id))
    for (const row of rows) if (row.author==this.me.id && row.read) this.receipt(c,row.id)
    this.messages[id]=mergeMessages(rows,this.messages[id])
    if (!c.last && this.messages[id].length) c.last=this.messages[id].at(-1)
    if (data.chat_id||data.chatId) this.chats[id].chatId=+(data.chat_id||data.chatId)
    if(this.dialog===id && this.section==='chat') this.loadPins(c)
    if (c.chatId) this.dialogInfo(id)
    return rows
  }
  async history(id,older=false) {
    await this.load('history'+id,async()=>{
      const before=older?this.messages[id]?.[0]?.id:undefined
      const page = await this.call('history',{id,before,chatId:this.chats[id]?.chatId})
      const rows=this.mergeHistory(id,page)
      this.more[id]=page.hasPrevPage??(rows.length>=50)
      this.loaded[id]=true
      const latest=Math.max(0,...rows.map(m=>m.id))
      // Bitrix starts at the first unread when a conversation spans many pages.
      if (!older && latest && latest<this.chats[id]?.last?.id) this.newer={...this.newer,[id]:latest}
      if (!older && this.activeDialog()===id) this.markRead()
    })
  }
  async newerPage(id) {
    await this.load('newer'+id,async()=>{
      const page=await this.call('history',{id,chatId:this.chats[id]?.chatId,after:this.newer[id]})
      const rows=this.mergeHistory(id,page), last=Math.max(0,...rows.map(m=>m.id))
      this.newer[id]=last && last<this.chats[id]?.last?.id?last:null
    })
  }
  async markRead() {
    const id=this.activeDialog(), c=this.chats[id]
    if (this.closed || !c?.counter || !this.loaded[id] || !document.hasFocus() ||
      !this.bottom || this.newer?.[id] || this.reading[id]) return
    const mid=this.messages[id]?.at(-1)?.id
    if (!mid || mid<(c.last?.id||0)) return
    this.reading[id]=true
    try {
      await this.call('read',{id,message:mid})
      if (this.chats[id]?.last?.id<=mid) this.chats[id].counter=0
      this.change()
    } catch (e) { this.toast(e) }
    finally {this.reading[id]=false}
  }
  patchMessage(id,mid,patch,extra){
    const pins=this.pins[id]
    const rows=[this.chats[id]?.last,this.messages[id]?.find(m=>m.id===mid),pins?.find(p=>p.mid===mid)?.msg,extra]
    for(const row of new Set(rows))if(row?.id===mid&&!row.deleted)Object.assign(row,patch)
    if(patch.deleted){
      delete this.reactions[mid]
      if(pins)this.pins[id]=pins.filter(p=>p.mid!==mid)
    }
  }
  async changeMessage(id,m,action,text){
    const current=this.messages[id]?.find(row=>row.id===m.id)||m
    if(!['editMessage','deleteMessage'].includes(action)||!m.id||current.author!=this.me.id||current.deleted||current.system)
      throw Error('Это сообщение нельзя изменить')
    const remove=action==='deleteMessage'
    if(!remove&&!text?.trim())throw Error('Введите текст сообщения')
    const ok=await this.call(action,{messageId:m.id,...(!remove&&{text})})
    if(ok!==true)throw Error('Битрикс24 не подтвердил изменение сообщения')
    if(this.closed)return
    this.patchMessage(id,m.id,remove?removedMessage():{...messageContent(text),edited:true,link:undefined},m)
    this.change()
  }
  async forwardMessage(source,m,target){
    const id=String(target.id)
    const current=this.messages[source]?.find(row=>row.id===m.id)||m
    if(current.deleted||current.system||!current.author||!current.id||String(source)===id)
      throw Error('Это сообщение нельзя переслать')
    const result=await this.call('forwardMessage',{id,messageId:current.id})
    if(!(result?.id>0))throw Error('Нет подтверждения пересылки. Проверьте чат перед повтором.')
    if(this.closed)return
    const c=this.chats[id]??={...target,id,title:target.title||target.name,counter:0}
    delete c.taskOnly
    if(!c.group&&!this.users[id]&&target.name)this.users[id]=target
    // A socket event may have arrived before the server acknowledged the forward.
    const sent=this.messages[id]?.find(item=>item.id===result.id)
    if(sent){
      if(!sent.deleted&&!sent.forwardedBy)sent.forwardedBy=current.forwardedBy||String(current.author)
      this.change()
      return
    }
    this.append(id,{id:result.id,author:Number(this.me.id),date:Date.now(),text:current.text,raw:current.raw,
      formatted:current.formatted,forwardedBy:current.forwardedBy||String(current.author),link:current.link,
      attachments:current.attachments.map(f=>({...f,messageId:result.id,chatId:c.chatId}))},false)
  }
  async send(id,text,file,reply) {
    const result=await this.call('send',{id,text,file,reply:reply?.id})
    const m=message({id:result.id,text,author_id:this.me.id,date:Date.now(),file:result.file,replyId:reply?.id})
    this.append(id,m,false)
  }
  append(id,m,incoming=true) {
    const c=this.chats[id]
    delete c.taskOnly
    if (m.author==this.me.id && m.read) this.receipt(c,m.id)
    if (m.attachments?.length) this.chatFiles[id]={...this.chatFiles[id],...byId(m.attachments.filter(f=>f.id))}
    const last=c.last?.id||0
    const key=id+':'+m.id
    const fresh=!this.seen.has(key) && m.id>last
    this.seen.add(key)
    if (this.seen.size>5000) this.seen.delete(this.seen.values().next().value)
    this.messages[id]=mergeMessages(this.messages[id],[m])
    if (m.id>=last) c.last=this.messages[id].at(-1)
    if (incoming && fresh && m.author!==Number(this.me.id)) {
      c.counter=(c.counter||0)+1
      const muted=this.isMuted(c)
      if (!muted && !(this.activeDialog()===id && document.hasFocus() && this.bottom)) {
        const sender=c.group && this.users[m.author]?.name
        this.call('bell',{section:'chat',id,title:c.title,body:(sender?sender+': ':'')+(summary(m.text)||m.attachments?.[0]?.name||'Новое сообщение')}).catch(()=>{})
      }
      this.later('read',()=>this.markRead(),250)
    }
    delete this.typing[id]
    this.change()
  }
  async loadDetails(id) {
    if (!id || this.details[id]) return
    await this.load('details'+id,async()=>{
      const result=await this.call('taskDetails',{id})
      if (!result?.task) throw Error('Подробности недоступны')
      const detailed=task(result.task), old=this.tasks[id]
      if (!old || old.changed<=detailed.changed) this.tasks[id]={...detailed,project:detailed.project||old?.project,chatId:detailed.chatId||old?.chatId}
      this.linkDiscussion(this.tasks[id])
      this.details[id]={files:result.files||[],checklist:result.checklist||[],checklistError:result.checklistError}
    })
  }
  async syncTask(id,notify=true) {
    await this.load('task'+id,async()=>{
      const detailed=this.section==='task' && this.taskId===String(id)
      const result=await this.call(detailed?'taskDetails':'getTask',{id})
      const raw=detailed?result.task:result
      const t=task(raw)
      delete this.details[id]
      if (!participating(t,this.me.id)) {
        if(this.searchOnly.has(t.id)){this.tasks[t.id]=t;return}
        this.removeTask(id);return
      }
      this.searchOnly.delete(t.id)
      const prev=this.tasks[id]
      if(raw.chatId==null && raw.CHAT_ID==null && prev?.chatId)t.chatId=prev.chatId
      this.tasks[id]=t
      this.linkDiscussion(t)
      if (detailed) this.details[id]={files:result.files||[],checklist:result.checklist||[],checklistError:result.checklistError}
      if (notify && (!prev || prev.changed!==t.changed || prev.status!==t.status) &&
          !(this.section==='task' && this.taskId===id && document.hasFocus()) && this.silent!==id) {
        this.call('bell',{section:'task',id,title:prev?'Задача изменена':'Новая задача',body:t.title}).catch(()=>{})
      }
    })
  }
  async taskAction(t,action) {
    if (this.saving) return
    this.change({saving:true,silent:t.id})
    try {
      const result=await this.call(action,{id:t.id})
      if (result===false) throw Error('Портал не изменил статус задачи')
      if (result?.task?.title) {
        const next=task(result.task)
        if(result.task.chatId==null && result.task.CHAT_ID==null) next.chatId=t.chatId
        this.tasks[t.id]=next
      }
      else t.status=Number(result?.task?.status)||({start:3,pause:2,complete:needsReview(t,this.me.id)?4:5,approve:5,disapprove:2,defer:6,renew:2})[action]
      this.linkDiscussion(this.tasks[t.id])
      if (!this.demo && !result?.task?.status) this.later('task'+t.id,()=>this.syncTask(t.id,false),350)
    } catch (e) {this.toast(e)}
    finally {
      this.change({saving:false})
      this.later('silent',()=>{this.silent=null},3000)
    }
  }
  async save(data) {
    const raw=await this.call('saveTask',data)
    const t=task(raw)
    if (!raw?.id) throw Error('Портал не вернул номер задачи')
    if(participating(t,this.me.id))this.searchOnly.delete(t.id)
    this.tasks[t.id]=t
    this.linkDiscussion(t)
    delete this.details[t.id]
    this.silent=t.id
    this.later('silent',()=>{this.silent=null},3000)
    this.openTask(t.id)
  }
  handle(event) {
    if (event.type==='profile') {
      this.me=person(event.user)
      this.users[this.me.id]=this.me
      this.change()
    }
    if (event.type==='open') return event.section==='chat'?this.openChat(event.id):this.openTask(event.id)
    if (event.type==='connection') {
      if (event.state!=='online' && this.connection==='online') {
        for (const c of [...Object.values(this.chats),...Object.values(this.users)]) c.online=false
        this.dialogLoaded={}
      }
      if (event.state==='online' && this.wasOnline) this.recentReceipts(Object.values(this.chats))
      if (event.state==='online') this.wasOnline=true
      return this.change({connection:event.state,detail:event.detail})
    }
    if (event.type!=='event') return
    const {module,command,params:p}=event
    if (handleUpdate(this,command,p))return
    if (/^(chatUserAdd|chatUserLeave|chatUserDelete|userAdd|userLeave|chatUserRemove)$/i.test(command)) {
      const c=Object.values(this.chats).find(c=>c.chatId==p.chatId)
      if(c){delete this.members[c.id];this.change()}
      return
    }
    if (module==='tasks'||module==='task') {
      const info=taskEvent(command,p)
      if (info?.remove) {clearTimeout(this.timers['task'+info.id]);this.removeTask(info.id);this.change()}
      else if (info) this.later('task'+info.id,()=>this.syncTask(info.id),350)
      else if (/^task(add|update|delete)$/i.test(command)) this.later('tasks',()=>this.taskList(),800)
      return
    }
    if (module==='online'||/^(userOnline|userOffline|userStatus|userLastActivityDate|userUpdate)$/i.test(command)) {
      const entries=p.users?Object.entries(p.users):[['',p.user||p]]
      for (const [key,item] of entries) {
        const info=typeof item==='object'&&item?{...item}:key&&!Array.isArray(p.users)?{id:key,isOnline:item}:{id:item}
        const id=String(info.userId||info.user_id||info.id||key||p.userId||'')
        if (/^(user)?offline$/i.test(command)) info.isOnline=false
        if (/^(user)?online$/i.test(command)) {info.isOnline=true;info.activity=Date.now()}
        this.updatePresence(id,info)
      }
      this.change()
      return
    }
    if (/^(notify|notifyAdd|notificationAdd|notifyUpdate|notifyReplace)$/i.test(command)) {
      if(p.onlyFlash===true)return
      const n=notice(p)
      if(n.id && n.text){
        this.notices[n.id]=n
        ingest(this,p)
        if(this.section!=='notices')this.newNotices.add(n.id)
        this.change()
      } else if(this.section==='notices') this.later('notices',()=>this.loadNotices(),250)
      else this.noticesLoaded=false
      const id=notificationTask(p)
      if (id) this.later('task'+id,()=>this.syncTask(id),350)
      return
    }
    if (/^(message|messageChat|messageAdd|messageChatAdd|messageNew|messageChatNew)$/i.test(command)) {
      const event=pushMessage(p,this.me.id,this.chats,command)
      if (!event) return
      const {id,msg,entry,users}=event
      this.chats[id]=entry
      this.identify(entry)
      for (const u of users) this.users[u.id]=u
      if (!entry.group && msg.author==id && msg.date) this.updatePresence(id,{activity:msg.date})
      this.append(id,msg)
      if (entry.unknown) this.dialogInfo(id)
      return
    }
    const mid=Number(p.messageId||p.message_id||p.lastId||p.lastReadId||p.lastMessageId||p.message?.id||p.id)
    const c=Object.values(this.chats).find(c=>c.chatId && c.chatId===Number(p.chatId||p.chat_id||p.message?.chatId))
      || this.chats[p.dialogId||p.dialog_id] || (mid && Object.values(this.chats).find(c=>c.last?.id===mid||this.messages[c.id]?.some(m=>m.id===mid)))
      || this.chats[p.userId||p.readerId||p.senderId]
    if (!c) return
    const id=c.id
    if (/^(messageChat|message)(Update|Delete|DeleteComplete)$/i.test(command)) {
      const body=p.message?.text??p.message?.message??p.text??p.message
      if(/delete/i.test(command))this.patchMessage(id,mid,removedMessage())
      else if(typeof body==='string')this.patchMessage(id,mid,{...messageContent(body),edited:true,
        link:portalLink(typeof p.message==='object'&&p.message?p.message:p,byId(p.urls||p.urlPreviews))})
    } else if (/^(readMessage(Chat)?(Opponent)?|readChat|chatRead|messageRead|messageViewed|readMessageOpponentChat)$/i.test(command)) {
      const reader=p.readerId||p.reader_id||p.readBy||p.userId||p.user_id
      const other=reader && String(reader)!==this.me.id && (c.group||String(reader)===id)
      this.receipt(c,readThrough(p,c,this.me.id))
      const opponent=/opponent/i.test(command)
      if ((opponent && String(reader)!==this.me.id) || (other && (p.readerId||p.readBy||p.reader_id||(!('counter' in p)&&/message(Read|Viewed)/i.test(command))))) {
        this.receipt(c,mid)
      } else if (!opponent && (!reader||String(reader)===this.me.id||'counter' in p)) c.counter=Number(p.counter)||0
      // Some builds only provide an ambiguous read signal. Ask once for that dialog.
      if ((other||opponent) && !(mid && mid<=c.readThrough) && c.last?.author==this.me.id && !('counter' in p))
        this.later('receipt'+id,()=>{delete this.dialogLoaded[id];this.dialogInfo(id)},250)
    } else if (/startWriting|writingStart/i.test(command)) {
      this.typing[id]=true
      this.later('typing'+id,()=>{delete this.typing[id];this.change()},5000)
    } else if (/endWriting|writingStop/i.test(command)) delete this.typing[id]
    this.change()
  }
}
