import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {ArrowDown,ArrowUp,Bell,BellOff,Check,ChevronRight,Folder,FolderPlus,MessageCircle,Pencil,Plus,Trash2,Users,X} from 'lucide-react'
import {Avatar,IconButton,SearchBox} from './common'
import {inFolder,setMembership} from './preferences.mjs'

const blank=()=>({id:crypto.randomUUID(),ids:[],name:''})
const newFolder=c=>({draft:{...blank(),ids:c?[c.id]:[]}})
export const muteLabel=(s,c)=>s.isMuted(c)?'Включить уведомления чата':'Отключить уведомления чата'
export function FolderTabs({s,open}) {
  const tabs=useRef()
  useLayoutEffect(()=>{
    tabs.current.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  },[s.folderId,s.folders])
  return <div className="folder-bar">
    <div className="folder-tabs" ref={tabs} onWheel={e=>{if(e.deltaY) tabs.current.scrollLeft+=e.deltaY}}>
      {[{id:'',name:'Все'},...s.folders,{id:'task-chats',name:'Задачи'}].map(f=>{
        const count=f.id?Object.values(s.chats).filter(c=>c.counter>0 && inFolder(f,c)&&!s.isMuted(c)).length:0
        return <button key={f.id} title={f.id==='task-chats'?'Чаты задач':f.id?f.name+' · Правая кнопка для изменения':'Все чаты'}
          aria-pressed={s.folderId===f.id} aria-label={f.id==='task-chats'?'Чаты задач':f.name} onClick={()=>s.change({folderId:f.id,query:''})}
          onContextMenu={e=>{e.preventDefault();open(f.id&&f.id!=='task-chats'?{draft:f}:{})}}>
          <span className="ellipsis">{f.name}</span>{count>0&&<small>{count}</small>}
        </button>
      })}
    </div>
    <IconButton label="Папки чатов" icon={FolderPlus} size={19} onClick={()=>open({})}/>
  </div>
}
function FolderEditor({s,open,initial,close}) {
  const [draft,set]=useState(initial)
  const [q,query]=useState('')
  const [deleting,confirm]=useState(false)
  const editing=s.folders.some(f=>f.id===draft.id)
  const name=draft.name.trim()
  const duplicate=name && (name.toLowerCase()==='все'||s.folders.some(f=>f.id!==draft.id&&f.name.toLowerCase()===name.toLowerCase()))
  function save() {
    if (!name || duplicate) return
    const saved={...draft,name}
    const folders=editing?s.folders.map(f=>f.id===draft.id?saved:f):[...s.folders,saved]
    if (s.preferences(folders,s.muted,draft.id)) {s.change({query:''});close()}
  }
  function remove() {
    if (s.preferences(s.folders.filter(f=>f.id!==draft.id),s.muted,s.folderId===draft.id?'':s.folderId)) close()
  }
  const rows=Object.values(s.chats).filter(c=>!(c.isTask&&draft.id==='groups')&&c.title.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a,b)=>(b.last?.date||0)-(a.last?.date||0))
  if(deleting) return <>
    <div className="folder-title"><h2>Удалить папку «{initial.name}»?</h2></div>
    <p className="dialog-note">Все переписки останутся в списке чатов.</p>
    <div className="folder-footer"><button className="text-button" onClick={()=>confirm(false)}>Отмена</button>
      <button className="text-button red" onClick={remove}>Удалить папку</button></div>
  </>
  return <>
    <div className="folder-title"><h2>{editing?'Изменить папку':'Новая папка'}</h2><IconButton icon={X} label="Закрыть" onClick={close}/></div>
    <div className="folder-fields">
      <input className="folder-name" ref={el=>{if(el && !el.dataset.ready){el.dataset.ready='1';el.focus()}}} maxLength={32}
        aria-label="Название папки" placeholder="Название папки" value={draft.name} onChange={e=>set({...draft,name:e.target.value})}
        onKeyDown={e=>{if(e.key==='Enter')save()}}/>
      {duplicate&&<small className="red">Такое название уже есть</small>}
      <div className="auto-types">
        {[['personal','Личные',MessageCircle],['groups','Группы',Users]].map(([key,title,Icon])=>
          <button key={key} aria-pressed={!!draft[key]} onClick={()=>set({...draft,[key]:!draft[key]})}>
            <Icon size={16}/>Все {title.toLowerCase()}{draft[key]&&<Check size={15}/>}</button>)}
      </div>
      <SearchBox placeholder="Найти чат" value={q} onChange={query}/>
    </div>
    <div className="folder-list">
      {rows.map(c=>{
        const included=inFolder(draft,c)
        return <button key={c.id} role="checkbox" aria-checked={included} className="person" onClick={()=>set(setMembership(draft,c,!included))}>
          <Avatar size={37} item={c}/><span className="ellipsis">{c.title}</span><span className="check-circle">{included&&<Check size={15}/>}</span></button>
      })}
      {!rows.length&&<p className="empty">Чатов не найдено</p>}
      {s.hasChats&&<button className="more" disabled={s.loading.recent} onClick={()=>s.recent(true)}>Ещё чаты</button>}
    </div>
    <div className="folder-footer">
      {editing&&<IconButton icon={Trash2} label="Удалить папку" className="red" size={19} onClick={()=>confirm(true)}/>}
      <div className="grow"/>
      <button className="text-button" onClick={()=>open({})}>Назад</button>
      <button className="primary" disabled={!name||duplicate} onClick={save}>{editing?'Сохранить':'Создать'}</button>
    </div>
  </>
}
export function FolderDialog({s,state,open}) {
  const dialog=useRef()
  const close=()=>open(null)
  useLayoutEffect(()=>{dialog.current.showModal()},[])
  const move=(i,d)=>{
    const copy=[...s.folders]
    copy.splice(i+d,0,...copy.splice(i,1))
    s.preferences(copy,s.muted)
  }
  return <dialog className="folder-dialog" ref={dialog} onCancel={close} aria-label="Управление папками" onClick={e=>{if(e.target===e.currentTarget)close()}}>
    <div className="folder-content">
      {state.draft?<FolderEditor {...{s,open,close}} initial={state.draft}/>:<>
        <div className="folder-title"><h2>Папки чатов</h2><IconButton icon={X} label="Закрыть" onClick={close}/></div>
        <div className="folder-list manage">
          <button className="person blue" onClick={()=>open(newFolder())}><Plus size={22}/>Создать папку</button>
          {s.folders.map((f,i)=><div className="folder-order" key={f.id}>
            <button className="person" aria-label={'Изменить папку '+f.name} onClick={()=>open({draft:f})}>
              <Folder size={20}/><span className="ellipsis">{f.name}</span><Pencil size={16}/></button>
            <IconButton icon={ArrowUp} size={17} label={f.name+' выше'} disabled={i===0} onClick={()=>move(i,-1)}/>
            <IconButton icon={ArrowDown} size={17} label={f.name+' ниже'} disabled={i===s.folders.length-1} onClick={()=>move(i,1)}/>
          </div>)}
        </div>
      </>}
    </div>
  </dialog>
}

export function ChatPopup({s,state,close,open}) {
  const {c,x,y}=state
  const menu=useRef()
  const [choose,show]=useState(false)
  useLayoutEffect(()=>{
    const el=menu.current
    el.style.left=Math.max(8,Math.min(x,innerWidth-el.offsetWidth-8))+'px'
    el.style.top=Math.max(8,Math.min(y,innerHeight-el.offsetHeight-8))+'px'
    el.querySelector('button')?.focus()
  },[choose,x,y])
  useEffect(()=>{
    const outside=e=>{if(!menu.current?.contains(e.target))close()}
    const escape=e=>{if(e.key==='Escape')close()}
    document.addEventListener('pointerdown',outside)
    document.addEventListener('keydown',escape)
    window.addEventListener('blur',close)
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);window.removeEventListener('blur',close)}
  },[close])
  return <div className="chat-popup" ref={menu} role="group" aria-label={c.title}>
    {!choose?<><button onClick={()=>{s.toggleMute(c);close()}}>{s.isMuted(c)?<Bell/>:<BellOff/>}{muteLabel(s,c)}</button>
    <button onClick={()=>show(true)}><Folder/>Папки чата<ChevronRight/></button></>:
    <>{s.folders.map(f=>{
      const on=inFolder(f,c)
      return <button key={f.id} role="checkbox" aria-checked={on} onClick={()=>{
        const list=s.folders.map(item=>item.id===f.id?setMembership(f,c,!on):item)
        s.preferences(list,s.muted)
      }}><Folder/><span className="ellipsis">{f.name}</span>{on&&<Check className="blue"/>}</button>
    })}
    <button className="blue" onClick={()=>{close();open(newFolder(c))}}><FolderPlus/>Создать папку</button></>}
  </div>
}
