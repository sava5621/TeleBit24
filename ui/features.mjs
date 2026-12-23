import {plain,arr,moment,notificationTask,message,byId,person} from './model.mjs'

import catalog from '../app/reactions.json' with {type:'json'}
export const emoji=Object.fromEntries(Object.entries(catalog).map(([name,[symbol]])=>[name,symbol]))
export const rxTitle=Object.fromEntries(Object.entries(catalog).map(([name,[,title]])=>[name,title]))
const names=new Map(Object.keys(catalog).map(code=>[code.toLowerCase(),code]))
const rxCode=value=>names.get(String(value).replaceAll('_','').toLowerCase())
const rxMap=raw=>new Map(Object.entries(raw||{}).map(([key,v])=>[rxCode(key),v]))
export function reactions(raw,me,previous={}) {
  const values=rxMap(raw?.reactionCounters||raw?.reaction_counters)
  const own=raw?.ownReactions??raw?.own_reactions
  const mine=own!=null?new Set(arr(own).map(rxCode)):null
  const users=rxMap(raw?.reactionUsers||raw?.reaction_users)
  const out={}
  for(const name of Object.keys(emoji)) {
    const ids=arr(users.get(name)).map(item=>String(item?.id??item))
    const count=Number(values.get(name)??ids.length)
    if(count>0)out[name]={count,ids,mine:mine?mine.has(name):ids.includes(String(me))||!!previous[name]?.mine}
  }
  return out
}
export function localReaction(current,name,me,remove,user=me) {
  const result={...current},id=String(user),own=id===String(me)
  const item=current[name]||{ids:[],mine:false,count:0}
  const exists=own?item.mine:item.ids.includes(id)
  if(exists!==remove)return current
  const count=item.count+(remove?-1:1)
  if(count<=0)delete result[name]
  else result[name]={count,mine:own?!remove:item.mine,ids:remove?item.ids.filter(x=>x!==id):[id,...item.ids.filter(x=>x!==id)]}
  return result
}
const extension=f=>String(f.extension||f.name?.split('.').pop()||'').trim().replace(/^\./,'').toLowerCase()
const mediaType=f=>String(f.mimeType||f.mime_type||f.contentType||f.type||'').split(';')[0].trim().toLowerCase()
const videoExt=/^(mp4|m4v|mov|webm|mkv|ogv|avi|mpg|mpeg|3gp|3g2|ts|m2ts|wmv|flv)$/
const hasFrame=file=>[file,file.video,file.image].some(v=>v?.width>0&&v?.height>0)
export function voiceNote(f){
  if([true,1,'1','Y','true'].includes(f.isVoiceNote??f.is_voice_note)||extension(f)==='m4a')return true
  if(!/^(mp4|webm)$/.test(extension(f))&&!/^(audio|video)\/(mp4|webm)$/.test(mediaType(f)))return false
  return f.type==='audio'||mediaType(f).startsWith('audio/')||(!hasFrame(f)&&/^(voice|audio|голос|аудио)/i.test(f.name||''))
}
export const showDownload=(f,kind)=>kind!=='audio'||f.size>48*1024*1024
export function fileKind(file) {
  const ext=extension(file)
  if (/^(jpg|jpeg|png|gif|webp|bmp|avif|jfif)$/.test(ext)||file.type==='image'&&ext!=='svg') return 'image'
  if (/^(md|mdown|markdown|mkd)$/.test(ext)) return 'markdown'
  if (/^(xls|xlsx|xlsm|xlsb|ods|csv|tsv)$/.test(ext)) return 'sheet'
  if (voiceNote(file)||file.type==='audio'||mediaType(file).startsWith('audio/')) return 'audio'
  if (videoExt.test(ext)||file.type==='video'||mediaType(file).startsWith('video/'))return 'video'
  if (/^(aac|ogg|mp3|wav|opus|flac)$/.test(ext)) return 'audio'
  return ''
}
export const fileUrl=f=>f.urlDownload||f.url_download||f.downloadUrl||f.urlShow||f.url_show||f.viewerAttrs?.src
export const getTranscript=f=>[f?.transcriptText,f?.transcript_text,f?.TRANSCRIPT_TEXT,f?.transcription?.transcriptText,
  f?.transcription?.transcript_text,f?.transcription?.text,f?.transcription,f?.transcript].find(v=>typeof v==='string'&&v.trim())?.trim()||''
export function taskUrl(raw,host) {
  try {
    const origin=new URL(host==='Деморежим'?'https://demo.invalid':'https://'+host)
    const url=new URL(raw,origin)
    if(url.origin!==origin.origin) return ''
    return url.pathname.match(/\/(?:tasks\/)?task\/view\/([1-9]\d*)(?:\/|$)/i)?.[1]||''
  } catch{return ''}
}
export function linkText(value) {
  return plain(String(value||'').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"')
    .replace(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,(_,url,label)=>label===url?url:label+' '+url)
    .replace(/<br\s*\/?>/gi,'\n').replace(/<\/?[a-z][^>]*>/gi,'').replace(/\\\//g,'/')).trim()
}
export function notice(raw) {
  const n=raw.notify||raw.notification||raw
  return {id:String(n.id||n.ID||n.notifyId||''),date:moment(n.date||n.dateCreate||n.date_create)||Date.now(),
    author:n.author_id||n.authorId||n.fromUserId||n.userId,taskId:notificationTask(n),
    title:linkText(n.notify_title||n.notifyTitle||n.title),text:linkText(n.text||n.message||n.notifyMessage||n.messageOut),
    link:n.link||n.params?.URL||n.params?.url,unread:!['Y',true,1].includes(n.notify_read??n.notifyRead??n.read),type:+(n.notify_type||n.notifyType||3)}
}
export function ingest(s,data) {
  for (const u of [...arr(data.usersShort),...arr(data.users)]) {
    if(!u?.id)continue
    if(!s.users[u.id])s.users[u.id]=person(u)
    else if(u.name) {
      const current=s.users[u.id],next=person(u)
      current.name=next.name
      if(next.photo)current.photo=next.photo
      if(next.position)current.position=next.position
      if(next.activity||u.isOnline!==undefined||u.status==='offline')Object.assign(current,{online:next.online,until:next.until,activity:next.activity})
    }
  }
  for(const r of arr(data.reactions)) {
    const mid=r.messageId||r.message_id
    if (mid) s.reactions[mid]=reactions(r,s.me.id)
  }
  for(const f of arr(data.files)) {
    const text=getTranscript(f)
    if (text) s.rememberTranscript(f.id,text)
  }
  const transcripts=data.fileTranscriptions||data.transcriptions||{}
  for(const [key,row] of Object.entries(transcripts)){
    const id=row?.fileId||row?.file_id||row?.FILE_ID||row?.id||(!Array.isArray(transcripts)&&key)
    if(id)s.transcriptResult(id,row)
  }
}
export function pinsFrom(data) {
  const files=byId(data.files),messages=byId([...arr(data.messages),...arr(data.additionalMessages)])
  return arr(data.pins||data).map(pin=>{
    const mid=pin.messageId||pin.message_id||pin.message?.id
    const raw=pin.message||messages[mid]
    return {id:Number(pin.id||mid),mid:Number(mid),msg:raw?message({...raw,id:mid},files):null}
  }).filter(pin=>pin.mid>0)
}
export function handleUpdate(s,command,p) {
  if (/^notify(ReadAll|Read|Unread|Delete|Confirm)$/i.test(command)) {
    const ids=/readAll/i.test(command)?Object.keys(s.notices):p.list?arr(p.list):
      p.id&&typeof p.id==='object'?Object.keys(p.id):[p.id]
    for (const id of ids) {
      if(/delete|confirm/i.test(command))delete s.notices[id]
      else if(s.notices[id])s.notices[id].unread=/unread/i.test(command)
      if (!/unread/i.test(command)) s.newNotices.delete(String(id))
    }
  } else if (/^(addReaction|deleteReaction|reactionAdd|reactionDelete|messageReaction)$/i.test(command)) {
    const raw=p.actualReactions?.reaction||p.actual_reactions?.reaction||p
    const id=raw.messageId||raw.message_id||p.messageId||p.message_id
    if (!id) return true
    const name=rxCode(p.reaction)
    const user=p.userId||p.user_id,remove=/delete/i.test(command)
    const previous=s.reactions[id]||{}
    if (raw.reactionCounters||raw.reaction_counters||raw.reactionUsers||raw.reaction_users) {
      const next=reactions(raw,s.me.id,previous)
      if(user==s.me.id&&next[name])next[name].mine=!remove
      s.reactions[id]=next
    } else if (user&&name)s.reactions[id]=localReaction(previous,name,s.me.id,remove,user)
    ingest(s,{usersShort:p.actualReactions?.usersShort})
  } else if (/^(fileTranscription|fileTranscribed|transcriptionFile)$/i.test(command)) {
    const row=p.data||p
    const t=row.transcription||row
    const id=row.fileId||row.file_id||row.FILE_ID||t.fileId||t.file_id||t.FILE_ID||p.fileId||row.id
    if(id)s.transcriptResult(id,row)
  } else if (/^(pinAdd|pinDelete|messagePin|messageUnpin)$/i.test(command)) {
    const cid=p.pin?.chatId||p.chatId
    const c=Object.values(s.chats).find(c=>c.chatId==cid)
    if (!c) return true
    if (/delete|unpin/i.test(command)) {
      s.pins[c.id]=(s.pins[c.id]||[]).filter(pin=>pin.mid!=p.messageId && pin.id!=p.pinId)
    }
    if ((s.dialog===c.id && s.section==='chat') || (s.section==='task' && s.tasks[s.taskId]?.chatId===c.chatId))
      s.later('pins'+c.id,()=>s.loadPins(c,true),150)
    else delete s.pins[c.id]
  } else return false
  s.change()
  return true
}
