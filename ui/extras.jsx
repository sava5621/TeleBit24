import {Fragment,useState,useEffect,useLayoutEffect,useRef} from 'react'
import {ArrowUpRight,Bell,CheckCircle2,ChevronDown,ChevronRight,Pin,SmilePlus} from 'lucide-react'
import {createPortal} from 'react-dom'
import {Avatar,Busy,ErrorLine,IconButton,Linked,Modal,SearchBox,clock,day,dateTitle,follow} from './common'
import {emoji,rxTitle,taskUrl} from './features.mjs'
import {Attachment} from './media'
import {Glyph} from './emoji'
import {ChatMarkdown} from './markdown'
import {summary} from './format.mjs'

export function ReactionBar({s,m}) {
  const values=s.reactions[m.id]
  if(!values||!Object.keys(values).length)return null
  return <span className="rx-bar" onDoubleClick={e=>e.stopPropagation()}>
    {Object.entries(values).map(([name,item])=>{
      const users=item.ids.map(id=>id==s.me.id?'Вы':s.users[id]?.name).filter(Boolean)
      if(item.mine&&!users.includes('Вы'))users.unshift('Вы')
      return <button key={name} title={[rxTitle[name],users.join(', ')].filter(Boolean).join(' · ')} aria-label={rxTitle[name]+' · '+item.count} disabled={s.reacting[m.id]}
        aria-pressed={item.mine} onClick={()=>s.react(m.id,name)}><Glyph value={emoji[name]}/>{item.count}</button>
    })}
  </span>
}
const codes=Object.keys(emoji)
function ReactionPanel({s,m,anchor,close}) {
  const box=useRef()
  const [all,expand]=useState(false),[q,set]=useState('')
  const filter=q.toLowerCase().trim().replaceAll('ё','е')
  const visible=all?codes.filter(k=>(rxTitle[k]+' '+emoji[k]+' '+k).toLowerCase().replaceAll('ё','е').includes(filter)):codes.slice(0,7)
  useLayoutEffect(()=>{
    const node=box.current
    const rect=anchor.current.getBoundingClientRect()
    const above=rect.top-node.offsetHeight-7,below=rect.bottom+7
    const top=above>=6?above:below+node.offsetHeight<innerHeight-6?below:Math.max(6,innerHeight-node.offsetHeight-8)
    node.style.top=top+'px'
    node.style.left=Math.max(6,Math.min(innerWidth-node.offsetWidth-6,rect.left+(rect.width-node.offsetWidth)/2))+'px'
    if(all)node.querySelector('input').focus()
    else node.querySelector('button').focus({preventScroll:true})
    const hide=e=>{if(e.type==='resize'||!node.contains(e.target)&&!anchor.current?.contains(e.target))close()}
    const key=e=>{
      if(e.key==='Escape'){e.preventDefault();close(true)}
      const move={ArrowRight:1,ArrowLeft:-1,ArrowDown:8,ArrowUp:-8}[e.key]
      if(!move||e.target.tagName==='INPUT'&&e.key!=='ArrowDown')return
      e.preventDefault()
      const cells=Array.from(node.querySelectorAll('.reaction-grid button'))
      const i=cells.indexOf(document.activeElement)
      cells[i<0?0:Math.min(cells.length-1,Math.max(0,i+move))]?.focus()
    }
    document.addEventListener('pointerdown',hide)
    document.addEventListener('focusin',hide)
    document.addEventListener('keydown',key)
    document.addEventListener('scroll',hide,true)
    window.addEventListener('resize',hide)
    return ()=>{document.removeEventListener('pointerdown',hide);document.removeEventListener('focusin',hide);document.removeEventListener('keydown',key);document.removeEventListener('scroll',hide,true);window.removeEventListener('resize',hide)}
  },[all])
  function choose(code){close(true);s.react(m.id,code)}
  return <div role="group" aria-label="Реакции" className={'reactions'+(all?' expanded':'')} ref={box}>
    {all&&<SearchBox placeholder="Найти реакцию" value={q} onChange={set} onSearch={()=>visible[0]&&choose(visible[0])}/>}
    <div className="reaction-grid">
      {visible.map(key=><button key={key} aria-label={rxTitle[key]} title={rxTitle[key]}
        aria-pressed={!!s.reactions[m.id]?.[key]?.mine} onClick={()=>choose(key)}><Glyph value={emoji[key]}/></button>)}
      {!all&&<IconButton label="Все реакции" icon={ChevronDown} size={19} onClick={()=>expand(true)}/>}
    </div>
    {!visible.length&&<p className="empty">Таких реакций нет</p>}
  </div>
}
export function ReactionPicker({s,m}) {
  const anchor=useRef()
  const [shown,open]=useState(false)
  const close=restore=>{open(false);if(restore)anchor.current?.querySelector('button')?.focus({preventScroll:true})}
  return <span className="rx-anchor" ref={anchor}>
    <IconButton icon={SmilePlus} size={17} label="Поставить реакцию" className={'respond '+(shown?'picked':'')} aria-expanded={shown} onClick={()=>open(!shown)}/>
    {shown&&createPortal(<ReactionPanel {...{s,m,anchor,close}}/>,document.body)}
  </span>
}

export function Members({s,c,close}) {
  const [q,set]=useState('')
  const state=s.members[c.id],key='members'+c.id
  useEffect(()=>{if(!state)s.loadMembers(c)},[s,c.id,state])
  const people=state?.ids.map(id=>s.users[id]).filter(p=>p?.name.toLowerCase().includes(q.trim().toLowerCase()))||[]
  return <Modal title={c.title} close={close} className="members">
    <div className="member-search"><SearchBox placeholder="Найти участника" value={q} onChange={set}/></div>
    <div className="caption">Участники{c.count?' · '+c.count:''}</div>
    <div className="scroller">
      {people.map(p=><button className="person" key={p.id} disabled={p.id===s.me.id} onClick={()=>{close();s.openChat(p.id,{...p,title:p.name,counter:0})}}>
        <Avatar item={p} size={42} online/><div className="heading"><strong className="ellipsis">{p.name}</strong>
          {p.id===s.me.id?<small>Вы</small>:p.online?<small className="blue">в сети</small>:p.position?<small className="ellipsis">{p.position}</small>:null}</div>
        {p.id!==s.me.id&&<ChevronRight size={17}/>}
      </button>)}
      {!people.length&&state&&<p className="empty">В загруженном списке совпадений нет</p>}
      {s.loading[key]?<Busy/>:s.errors[key]?<ErrorLine error={s.errors[key]} retry={()=>s.loadMembers(c,!!state)}/>:state?.more&&<button className="more" onClick={()=>s.loadMembers(c,true)}>Ещё участники</button>}
    </div>
  </Modal>
}
export function Pins({s,c,lookup}) {
  const [open,show]=useState(false)
  const pins=s.pins[c.id]||[]
  if(!pins.length)return null
  const get=pin=>lookup[pin.mid]||pin.msg
  const first=get(pins[0])
  const jump=mid=>{
    show(false)
    requestAnimationFrame(()=>{
      const el=document.getElementById('msg-'+mid)
      if(!el)return
      el.scrollIntoView({block:'center',behavior:'smooth'})
      el.animate([{background:'transparent'},{background:'#67baf355'},{background:'transparent'}],{duration:1600})
    })
  }
  return <>
    <button className="pin-strip" aria-label="Закреплённые сообщения" onClick={()=>show(true)}>
      <Pin size={19}/><span className="heading"><strong>Закреплённое сообщение{pins.length>1?' · '+pins.length:''}</strong>
      <span className="ellipsis">{summary(first?.text)||first?.attachments?.[0]?.name||'Открыть закрепление'}</span></span><ChevronRight size={19}/>
    </button>
    {open&&<Modal title={'Закреплённые сообщения · '+pins.length} close={()=>show(false)} className="pins">
      <div className="scroller">
        {pins.map(pin=>{
          const m=get(pin)
          return <div className="pinned-row" key={pin.mid}>
            <div className="row-line"><strong>{s.users[m?.author]?.name||'Сообщение'}</strong>
              {m&&<small>{dateTitle(m.date)} · {clock(m.date)}</small>}</div>
            {m?.formatted||m?.text?<ChatMarkdown text={m.formatted||m.text} s={s}/>:!m&&<p>Сообщение №{pin.mid}</p>}
            {m?.attachments?.map(f=><Attachment key={f.id} file={f} {...{s,c}}/>)}
            {lookup[pin.mid]&&<button className="text-button" onClick={()=>jump(pin.mid)}>К сообщению <ArrowUpRight size={15}/></button>}
          </div>
        })}
      </div>
    </Modal>}
  </>
}
export function Notices({s}) {
  const [filter,choose]=useState('all')
  const rows=Object.values(s.notices).filter(n=>(filter==='all'||(filter==='tasks'?n.taskId:n.unread)) &&
    [n.title,n.text,n.taskId,s.users[n.author]?.name].join(' ').toLowerCase().includes(s.query.toLowerCase().trim())).sort((a,b)=>b.date-a.date)
  return <main className="notifications">
    <header><strong>Уведомления</strong><SearchBox value={s.query} placeholder="Поиск уведомлений" onChange={query=>s.change({query})}/></header>
    <div className="filters">{[['all','Все'],['tasks','Задачи'],['unread','Непрочитанные']].map(([key,label])=>
      <button key={key} aria-pressed={filter===key} className={filter===key?'chosen':''} onClick={()=>choose(key)}>{label}</button>)}</div>
    <div className="scroller">
      <div className="notice-list">
        {rows.map((n,i)=>{
          const user=s.users[n.author]
          const Icon=n.taskId?CheckCircle2:Bell
          const id=taskUrl(n.link||'',s.host)||n.taskId
          const inline=id && n.text.includes('/task/view/'+id)
          return <Fragment key={n.id}>
            {(!i||day(n.date)!==day(rows[i-1].date))&&<div className="notice-date">{dateTitle(n.date)}</div>}
            <section className="notice">
              {user?<Avatar item={user} size={45}/>:<span className="notice-icon"><Icon size={22}/></span>}
              <div>
                <div className="row-line"><strong className="ellipsis">{user?.name||n.title||(id?'Задачи':'Битрикс24')}</strong>
                <time>{n.unread&&<i title="Не прочитано"/>}{clock(n.date)}</time></div>
                {n.title&&user&&n.text!==n.title&&<strong>{n.title}</strong>}
                <p><Linked s={s} text={n.text}/></p>
                {inline?null:id?<button className="text-button" onClick={()=>s.openTask(id)}>Открыть задачу №{id} <ArrowUpRight size={16}/></button>:
                n.link&&/^https:\/\//.test(n.link)?<button className="text-button" onClick={()=>follow(s,n.link)}>Открыть ссылку <ArrowUpRight size={16}/></button>:null}
              </div>
            </section>
          </Fragment>
        })}
        {s.loading.notices?<Busy/>:s.errors.notices?<ErrorLine error={s.errors.notices} retry={()=>s.loadNotices()}/>:<>
          {!rows.length&&<p className="empty">{s.query||filter!=='all'?'Нет совпадений среди загруженных уведомлений':'Уведомлений пока нет'}</p>}
          {s.noticePage&&<button className="more" onClick={()=>s.loadNotices(true)}>Ранее</button>}
        </>}
      </div>
    </div>
  </main>
}
