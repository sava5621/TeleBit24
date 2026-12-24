import {useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Check,Copy,Forward,Link2,Pencil,Reply,Trash2,X} from 'lucide-react'
import {Avatar,Modal,SearchBox,usePeople} from './common'
import {summary} from './format.mjs'
import './forward.css'

export function MessageMenu({s,menu,close,reply,edit,remove,forward}){
  const ref=useRef()
  const {m,x,y,selected,href}=menu
  const mine=m.author==s.me.id&&!m.system&&!m.deleted
  useLayoutEffect(()=>{
    const el=ref.current
    el.style.left=Math.max(6,Math.min(x,innerWidth-el.offsetWidth-7))+'px'
    el.style.top=Math.max(38,Math.min(y,innerHeight-el.offsetHeight-7))+'px'
    function outside(e){if(!el.contains(e.target))close()}
    function key(e){
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}
      else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault()
        const items=Array.from(el.querySelectorAll('button'))
        const i=items.indexOf(document.activeElement)
        items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()
      }else if(e.key==='Tab')close()
    }
    el.querySelector('button')?.focus({preventScroll:true})
    document.addEventListener('keydown',key,true)
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('scroll',outside,true)
    window.addEventListener('resize',close)
    window.addEventListener('blur',close)
    return ()=>{
      document.removeEventListener('keydown',key,true)
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('scroll',outside,true)
      window.removeEventListener('resize',close)
      window.removeEventListener('blur',close)
    }
  },[menu])
  async function copy(text){
    try{await window.telebit24.call('copyText',{text});s.toast('Скопировано')}
    catch{s.toast('Не удалось скопировать текст')}
  }
  function item(label,Icon,action,danger=false){
    return <button role="menuitem" className={danger?'red':''} onClick={()=>{close();action()}}><Icon/>{label}</button>
  }
  return createPortal(<div ref={ref} className="chat-popup message-menu" role="menu" aria-label="Действия с сообщением" onContextMenu={e=>e.preventDefault()}>
    {item('Ответить',Reply,()=>reply(m))}
    {m.author&&!m.system&&!m.deleted&&item('Переслать',Forward,()=>forward(m))}
    {mine&&!!m.text.trim()&&item('Редактировать',Pencil,()=>edit(m))}
    {!!(selected||m.text)&&item(selected?'Копировать выделенное':'Копировать текст',Copy,()=>copy(selected||m.text))}
    {href&&item('Копировать ссылку',Link2,()=>copy(href))}
    {mine&&item('Удалить',Trash2,()=>remove(m),true)}
  </div>,document.body)
}

export function ForwardMessage({s,id,m,close}){
  const [query,search]=useState(''),[selected,select]=useState([]),[sent,confirm]=useState([])
  const [busy,wait]=useState(false),[error,fail]=useState('')
  const q=query.trim().toLowerCase()
  const people=usePeople(s,q)
  const all=Object.values(s.chats).filter(c=>c.id!==id&&!c.unknown)
    .sort((a,b)=>(b.last?.date||0)-(a.last?.date||0))
  const chats=all.filter(c=>!q||c.title?.toLowerCase().includes(q)||c.taskId&&('№'+c.taskId).includes(q))
  for(const p of people)if(p.id!==id&&!chats.some(c=>c.id===p.id))chats.push({...p,title:p.name})
  const author=s.users[m.forwardedBy||m.author]?.name||'Участник '+m.author
  const sample=[summary(m.text||''),...m.attachments.map(f=>f.name)].filter(Boolean).join(' · ')
  const remove=chat=>select(selected.filter(c=>c.id!==chat.id))
  async function submit(){
    if(!selected.length||busy)return
    wait(true);fail('')
    const failed=[]
    for(const c of selected){
      if(s.closed)return
      try{
        await s.forwardMessage(id,m,c)
        confirm(ids=>[...ids,c.id])
        select(rows=>rows.filter(r=>r.id!==c.id))
      }catch(e){failed.push([c,e.message])}
    }
    if(!failed.length){
      close()
      s.toast(selected.length===1?'Переслано в «'+selected[0].title+'»':'Переслано в чаты · '+selected.length)
    }else{
      fail('«'+failed[0][0].title+'» — '+failed[0][1])
      wait(false)
    }
  }
  return <Modal title="Переслать сообщение" className="forward-dialog" close={()=>{if(!busy)close()}}>
    <div className="forward-sample">
      <Forward size={19}/><span><strong className="ellipsis">{author}</strong><small className="ellipsis">{sample||'Вложение'}</small></span>
    </div>
    <div className="forward-find"><SearchBox focus value={query} onChange={search} placeholder="Чат или коллега"/></div>
    {!!selected.length&&<div className="forward-picked">
      {selected.map(c=><button className="chosen-user" key={c.id} disabled={busy} onClick={()=>remove(c)} aria-label={'Убрать '+c.title}>
        <Avatar item={c} size={22}/><span className="ellipsis">{c.title}</span><X size={14}/></button>)}
    </div>}
    <div className="scroller folder-list" key={q}>
      {chats.map(c=>{
        const checked=selected.some(user=>user.id===c.id),done=sent.includes(c.id)
        return <button key={c.id} type="button" className="person" role="checkbox" aria-checked={checked||done} disabled={busy||done}
          onClick={()=>checked?remove(c):select([...selected,c])}>
          <Avatar size={38} item={c} online/><span className="forward-contact"><strong className="ellipsis">{c.title}</strong>
            <small>{done?'Переслано':c.isTask?'Задача'+(c.taskId?' №'+c.taskId:''):c.group?'Группа':'Личный чат'}</small></span>
          <span className="check-circle">{(checked||done)&&<Check size={15}/>}</span>
        </button>
      })}
      {!chats.length&&<p className="empty">Чатов не найдено</p>}
      {s.hasChats&&<button className="more" disabled={s.loading.recent||busy} onClick={()=>s.recent(true)}>Ещё чаты</button>}
    </div>
    {error&&<p className="red forward-error" role="alert">{error}</p>}
    <div className="folder-footer">
      <button className="text-button" disabled={busy} onClick={close}>Отмена</button>
      <button className="primary" disabled={busy||!selected.length} onClick={submit}>
        <Forward size={18}/>{busy?'Пересылаю…':'Переслать'+(selected.length?' · '+selected.length:'')}</button>
    </div>
  </Modal>
}

export function DeleteMessage({s,id,m,close,removed}){
  const [busy,wait]=useState(false),[error,fail]=useState('')
  async function confirm(){
    if(busy)return
    wait(true)
    try{
      await s.changeMessage(id,m,'deleteMessage')
      removed()
      close()
    }catch(e){fail(e.message);wait(false)}
  }
  return <Modal title="Удалить сообщение?" className="remove-message" close={()=>{if(!busy)close()}}>
    <p>Сообщение исчезнет из чата у всех участников.</p>
    <blockquote>{m.text||m.attachments[0]?.name||'Вложение'}</blockquote>
    {error&&<p role="alert" className="red">{error}</p>}
    <div className="actions">
      <button disabled={busy} onClick={close}>Отмена</button>
      <button disabled={busy} className="primary" onClick={confirm}>{busy?'Удаление…':'Удалить'}</button>
    </div>
  </Modal>
}
