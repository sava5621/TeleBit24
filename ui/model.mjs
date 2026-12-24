import {portalLink} from './links.mjs'
import {taskReference} from './discussions.mjs'
export function plain(input='') {
  return String(input || '').replace(/\[BR\]|<br\s*\/?>/gi,'\n')
    .replace(/\[URL=([^\]]+)\]([^\[]*)\[\/URL\]/gi,(_,url,label)=>url===label?label:label+' '+url)
    .replace(/\[\/?(?:USER|CHAT|P|B|I|U|S|URL|DISK|FONT|COLOR|SIZE|QUOTE|ATTACH|CODE|IMG|LIST|TASK)(?:=[^\]]*)?\]/gi,'')
    .replace(/&(?:lt|gt|amp|quot|#39|nbsp);/g,x=>({'&lt;':'<','&gt;':'>','&amp;':'&','&quot;':'"','&#39;':"'",'&nbsp;':' '})[x])
}
// Keep BBCode-like array indices, HTML examples and whitespace literal inside Markdown code.
export function chatText(input='',mentions=false) {
  const text=String(input??'').replace(/\r\n?/g,'\n')
  const literal=/(^ {0,3}(?:`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}(?:`{3,}|~{3,})[ \t]*$|(?![\s\S]))|(?<!`)`+[^`\n]+`+|^(?: {4}|\t)[^\n]*|\[[^\]\n]*\]\([^)\n]*\)|\[code(?:=[^\]]*)?\][\s\S]*?\[\/code\])/gim
  return text.split(literal).map((part,i)=>{
    if(i%2===0){
      if(!mentions)return plain(part)
      const tags=[]
      const prepared=part.replace(/\[USER=(all|[1-9]\d*)\]([^\[\]\n]*?)\[\/USER\]/gi,(_,id,label)=>{
        const name=plain(label).trim().replace(/^@/,'').replace(/[\\[\]]/g,'')
        tags.push('[@'+name+'](mention:'+id.toLowerCase()+')')
        return '\u0000'+tags.length+'\u0000'
      })
      return plain(prepared).replace(/\u0000(\d+)\u0000/g,(_,n)=>tags[n-1]||'')
    }
    if(/^\[code/i.test(part))return part.replace(/^\[code(?:=([\w+#.-]+))?\]\n?([\s\S]*?)\n?\[\/code\]$/i,
      (_,lang,code)=>'\n```'+(lang||'')+'\n'+code+'\n```\n')
    return part
  }).join('')
}
export const arr = x => x && typeof x==='object' ? Object.values(x) : []
export const moment = date => Number.isFinite(+date) && +date>0 ? (+date<1e11?+date*1000:+date) : Date.parse(date)||0
const positive = v=>v===true || v==='Y' || v===1 || v==='1'
const negative = v=>v===false || v==='N' || v===0 || v==='0'
export const presenceWindow=5*60*1000
export function presence(u,now=Date.now()) {
  const flag=u.isOnline??u.IS_ONLINE??u.online??u.is_online
  const activity=Math.max(0,...[u.last_activity_date,u.lastActivityDate,u.LAST_ACTIVITY_DATE,u.activity,
    u.mobile_last_date,u.desktop_last_date,u.lastActivity].map(moment).filter(v=>v<=now+60000))
  const hidden=negative(flag)||negative(u.active??u.ACTIVE)||positive(u.idle)||positive(u.bot)||
    /^(offline|away|idle|invisible|dnd|bot|network|connector|extranet_bot)$/i.test(u.status||'')||u.type==='bot'
  // IM status is a profile preference. Alone it does not prove presence.
  const last=activity|| (positive(flag)?now:0)
  const until=hidden||!last?0:Math.min(now,last)+presenceWindow
  return {activity,online:until>now,until}
}
export const person = u=>({
  id:String(u.id||u.ID),name:plain(u.name || [u.NAME,u.LAST_NAME].filter(Boolean).join(' ') || u.EMAIL || 'Пользователь '+(u.id||u.ID)),
  photo:u.avatar || u.PERSONAL_PHOTO || u.photo || u.icon || '',
  position:u.work_position||u.workPosition||u.WORK_POSITION,color:u.color,...presence(u)
})
export function readThrough(data,c,me) {
  let through=0
  function record(who,mid) {
    if (+who>0 && String(who)!==String(me) && (c.group||String(who)===String(c.id)) && Number.isSafeInteger(+mid)) through=Math.max(through,+mid)
  }
  for (const row of arr(data.readed_list||data.readedList||data.readList)) {
    record(row.user_id??row.userId,row.message_id??row.messageId)
  }
  const views=data.last_message_views||data.lastMessageViews
  if (views) {
    const mid=views.message_id??views.messageId
    for (const v of arr(views.first_viewers||views.firstViewers)) record(v?.userId??v?.user_id??v?.id??v,mid)
  }
  return through
}
export const wasRead=(c,m)=>!!m && (m.read===true || (m.id>0 && m.id<=c.readThrough))
export function messageContent(input) {
  const text=chatText(input)
  return {text,raw:typeof input==='string'&&input!==text?input:undefined,formatted:/\[USER=/i.test(input)?chatText(input,true):undefined}
}
export function message(m,files={},urls={}) {
  const deleted=positive(m.isDeleted??m.deleted??m.params?.IS_DELETED)
  const keys=m.params?.FILE_ID || m.params?.fileId || m.fileId || m.params?.file_id || m.fileIds
  const refs = (Array.isArray(keys)?keys:[keys]).filter(Boolean)
  const attachments=refs.map(id=>files[id] || {id,name:'Вложение'}).concat(m.file?.name?[m.file]:[])
  if (!attachments.length && m.files) attachments.push(...arr(m.files).map(f=>files[f.id||f]||f).filter(f=>f?.name))
  const transcript=m.params?.TRANSCRIPT_TEXT||m.params?.TRANSCRIPTION||m.params?.transcription||m.params?.transcriptText
  if (transcript && attachments.length===1) attachments[0]={...attachments[0],transcription:transcript}
  const row={id:Number(m.id),author:Number(m.author_id??m.senderId??m.authorId??m.sender_id??m.fromUserId??0),
    forwardedBy:String(m.params?.FORWARD_USER_ID||m.params?.forwardUserId||m.params?.forward_user_id||m.forward?.userId||''),
    date:moment(m.date || m.dateCreate) || Date.now(), ...messageContent(m.text??m.message??m.messageText),system:!!m.isSystem,
    read:positive(m.viewedByOthers??m.viewed_by_others)||/^(read|readed|viewed)$/i.test(m.status||''),
    attachments:attachments.map(file=>({...file,messageId:Number(m.id)||file.messageId||file.message_id,chatId:file.chatId||file.chat_id||m.chatId||m.chat_id})),
    link:portalLink(m,urls),reply:Number(m.params?.REPLY_ID || m.replyId || 0),edited:!!(m.params?.IS_EDITED==='Y'||m.edited)}
  return deleted?{...row,...removedMessage()}:row
}
export const removedMessage=()=>({text:'Сообщение удалено',raw:undefined,formatted:undefined,forwardedBy:'',link:undefined,attachments:[],deleted:true,reply:0,edited:false})
export function chat(row,me) {
  const id = String(row.id), u = row.user && person(row.user)
  return {id,...taskReference(row),group:id.startsWith('chat'),chatId:Number(row.chat_id||row.chatId||row.chat?.id||id.match(/^chat(\d+)$/)?.[1]),
    title:plain(row.title||u?.name||row.chat?.name||'Чат'),color:row.avatar?.color||u?.color,
    photo:row.avatar?.url||u?.photo||row.chat?.avatar,online:!id.startsWith('chat')&&!!u?.online,activity:u?.activity,until:u?.until,
    pinned:row.pinned===true||row.pinned==='Y',counter:+row.counter||0,
    muted:row.muted===true||row.chat?.mute_list?.[me]===true||arr(row.chat?.mute_list).some(x=>String(x)===String(me)),
    last:row.message?.id?message(row.message):null,icon:row.icon,count:row.chat?.user_counter}
}
export const byId = rows=>Object.fromEntries(arr(rows).map(r=>[r.id,r]))
export function mergeMessages(...batches) {
  const map=new Map()
  for (const batch of batches) for (const row of batch||[]) {
    if (!row.id) continue
    const old = map.get(row.id)
    if(old?.deleted||row.deleted){map.set(row.id,old?.deleted?old:row);continue}
    const attachments = row.attachments?.length && (row.attachments[0].urlDownload || !old?.attachments?.length) ? row.attachments : old?.attachments || []
    map.set(row.id,{...old,...row,attachments,link:row.link||(row.text===old?.text?old?.link:undefined),read:!!(old?.read||row.read)})
  }
  return [...map.values()].sort((a,b)=>a.id-b.id)
}
export function task(t) {
  const creator=t.creator||t.createdByUser||{}
  const members=(ids,data)=>{
    const names=byId(data)
    return arr(ids||data).map(x=>{
      const id=String(x.id??x.ID??x)
      return {id,name:plain(x.name||names[id]?.name||names[id]?.NAME)}
    })
  }
  const helpers=members(t.accomplices||t.ACCOMPLICES,t.accomplicesData)
  const watchers=members(t.auditors||t.AUDITORS,t.auditorsData)
  return {id:String(t.id??t.ID),title:plain(t.title||t.TITLE),description:plain(t.description||t.DESCRIPTION),
    raw:t.description||t.DESCRIPTION||'',status:Number(t.status||t.STATUS||2),action:t.action||t.ACTION,
    deadline:moment(t.deadline||t.DEADLINE),important:Number(t.priority||t.PRIORITY)===2,
    changed:moment(t.changedDate||t.CHANGED_DATE||t.createdDate),
    owner:String(t.responsibleId||t.RESPONSIBLE_ID||t.responsible?.id||''),
    creator:String(t.createdBy||t.CREATED_BY||creator.id||''),ownerName:plain(t.responsible?.name),
    creatorName:plain(creator.name),helpers,watchers,people:[...helpers,...watchers].map(x=>x.id),
    created:moment(t.createdDate||t.CREATED_DATE),closed:moment(t.closedDate||t.CLOSED_DATE),
    tags:arr(t.tags||t.TAGS).map(tag=>plain(tag.name||tag.NAME||tag)).filter(Boolean),
    attached:arr(t.ufTaskWebdavFiles||t.UF_TASK_WEBDAV_FILES).length,
    project:plain(t.group?.name),projectId:String(+(t.groupId||t.GROUP_ID||t.group?.id)||''),
    parentId:String(+(t.parentId||t.PARENT_ID)||''),minutes:Math.round((+t.timeEstimate||+t.TIME_ESTIMATE||0)/60),
    startPlan:moment(t.startDatePlan||t.START_DATE_PLAN),endPlan:moment(t.endDatePlan||t.END_DATE_PLAN),
    control:positive(t.taskControl??t.TASK_CONTROL),flexible:!negative(t.allowChangeDeadline??t.ALLOW_CHANGE_DEADLINE),
    workTime:positive(t.matchWorkTime??t.MATCH_WORK_TIME),chatId:Number(t.chatId||t.CHAT_ID)}
}
export const participating = (t,id)=>[t.owner,t.creator,...t.people].includes(String(id))
export const finished = t=>[5,7].includes(t.status)
export function pushMessage(p,me,dialogs,command='') {
  const m = p.message && typeof p.message==='object'?p.message:p
  const chatId=Number(m.chatId||m.chat_id||p.chatId)
  const known = chatId && Object.values(dialogs).find(c=>c.chatId===chatId)
  const chats=byId(p.chat||p.chats)
  const group = chats[chatId] || p.chat?.[chatId] || (p.chat?.id?p.chat:null)
  const users=arr(p.users).map(person)
  const msg = message(m,byId(p.files),byId(p.urls||p.urlPreviews))
  if (!msg.author && p.senderId) msg.author=Number(p.senderId)
  const explicit = m.dialogId||p.dialogId||m.dialog_id
  const direct = (msg.author===Number(me)?(m.recipientId||m.toUserId||p.toUserId||p.recipientId):msg.author)
  const isGroup = (group && group.type!=='private') || /^messageChat/i.test(command)
  let id = String(known?.id || explicit || (isGroup && chatId?'chat'+chatId:direct) || '')
  if (id===String(me) && direct) id=String(direct)
  if (!/^(chat)?[1-9]\d*$/.test(id) || !msg.id) return null
  const peer=users.find(u=>u.id===id)
  const title = peer?.name || group?.name || group?.title || p.chatTitle
  const entry=known||dialogs[id]||{id,chatId,group:id.startsWith('chat'),
    title:plain(title||'Чат '+id.replace('chat','')),photo:peer?.photo||group?.avatar,counter:0,unknown:!title}
  const ref=taskReference(group||p)
  if(ref.isTask&&entry.group){entry.isTask=true;entry.taskId=ref.taskId||entry.taskId}
  return {id,msg,users,chatId,entry}
}
export function taskEvent(command,p) {
  const data=p.fields||p.data||p
  const id=p.taskId||p.TASK_ID||data.TASK_ID||data.taskId||data.AFTER?.ID||data.BEFORE?.ID||data.task?.id||data.task?.ID||
    data.NEW_RECORD?.ID||data.OLD_RECORD?.ID||p.task?.id||p.task?.ID||data.ID||data.id||p.id
  if (!/^[1-9]\d*$/.test(String(id))) return null
  return {id:String(id),remove:/delete|remove/i.test(command) && !/comment|checklist|file|member/i.test(command)}
}
export function notificationTask(p) {
  const n=p.notify||p.notification||p
  const tag=String(n.originalTag||n.original_tag||n.notifyTag||n.notify_tag||n.tag||'')
  const url=[n.link,n.params?.URL,n.params?.url,n.text,n.message,n.messageOut,n.notify_title].join(' ').replace(/\\\//g,'/')
  const fromUrl=url.match(/\/task\/view\/(\d+)/i)?.[1]
  const fromTag=tag.match(/^TASKS?\|(?:TASK\w*\|)?(\d+)(?:\||$)/i)?.[1]
  const id=fromUrl||fromTag||n.params?.TASK_ID||n.params?.taskId
  return id && /^\d+$/.test(String(id))?String(id):null
}
