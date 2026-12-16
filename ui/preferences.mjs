// An application-local namespace per portal and user. No credentials or message text.
export function settingsKey(host,me) {
  return 'telebit24:chat-prefs:v1:'+String(host).toLowerCase()+':'+me
}
export function readSettings(key) {
  try {
    const saved=globalThis.localStorage?.getItem(key)
    if (!saved) return {muted:{},folders:[
      {id:'personal',name:'Личные',ids:[],personal:true},
      {id:'groups',name:'Группы',ids:[],groups:true}
    ]}
    const data=JSON.parse(saved)
    const folders=(Array.isArray(data.folders)?data.folders:[]).filter(f=>
      typeof f?.name==='string' && typeof f.id==='string' && Array.isArray(f.ids))
    return {folders,muted:data.muted&&typeof data.muted==='object'?data.muted:{}}
  } catch {return {folders:[],muted:{}}}
}
export function inFolder(folder,chat) {
  if(!folder) return true
  if(folder.id==='task-chats')return !!chat.isTask
  if(chat.isTask&&folder.id==='groups')return false
  if (folder.exclude?.includes(chat.id)) return false
  return folder.ids.includes(chat.id) || !!(chat.isTask?folder.tasks:chat.group?folder.groups:folder.personal)
}
export function setMembership(folder,chat,include) {
  const ids=folder.ids.filter(id=>id!==chat.id)
  const exclude=(folder.exclude||[]).filter(id=>id!==chat.id)
  if (include) ids.push(chat.id)
  else if (chat.isTask?folder.tasks:chat.group?folder.groups:folder.personal) exclude.push(chat.id)
  return {...folder,ids,exclude}
}
