import {useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {Copy,Link2,Pencil,Reply,Trash2} from 'lucide-react'
import {Modal} from './common'

export function MessageMenu({s,menu,close,reply,edit,remove}){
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
    {mine&&!!m.text.trim()&&item('Редактировать',Pencil,()=>edit(m))}
    {!!(selected||m.text)&&item(selected?'Копировать выделенное':'Копировать текст',Copy,()=>copy(selected||m.text))}
    {href&&item('Копировать ссылку',Link2,()=>copy(href))}
    {mine&&item('Удалить',Trash2,()=>remove(m),true)}
  </div>,document.body)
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
