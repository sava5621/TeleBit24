import {useEffect,useState,useRef,useLayoutEffect} from 'react'
import {BookOpen, Check, CircleAlert, LoaderCircle, Megaphone, Palette, Rocket, Search, X} from 'lucide-react'
import {person} from './model.mjs'
import {richEmoji} from './emoji'
import {patternCells,patternSeed} from './discussions.mjs'
import {taskUrl} from './features.mjs'

const hues=['#499de1','#a274da','#ea865a','#56b779','#e67290','#479ad0','#5bbab7','#c66bc4','#dfaa38']
const pictures={book:BookOpen,palette:Palette,loud:Megaphone,rocket:Rocket}
export function Avatar({item,size=48,online=false}) {
  const name=String(item?.name||item?.title||'?')
  const letters=name.trim().split(/\s+/).slice(0,2).map(p=>p.charAt(0)).join('').toLocaleUpperCase()
  const tone=hues[[...name].reduce((r,x)=>r+x.charCodeAt(0),0)%hues.length]
  const color=/^#[\da-f]{6}$/i.test(item?.color)?item.color:tone
  const Icon=pictures[item?.icon]
  const [failed,setFailed]=useState(null)
  const src=typeof item?.photo==='string' && item.photo
  if(item?.isTask){
    const seed=item.pattern||patternSeed(name),hue=seed%360
    return <svg aria-hidden="true" className="task-pattern" width={size} height={size} viewBox="0 0 7 7" style={{background:'hsl('+hue+' 55% 90%)'}}>
      {patternCells(seed).map(([x,y])=><rect key={x+':'+y} x={x+1} y={y+1} width={1} height={1} rx=".09" fill={'hsl('+hue+' 58% 40%)'}/>)}
    </svg>
  }
  return <span aria-hidden="true" className="avatar" style={{'--tone':color,width:size,height:size,fontSize:size*.376}}>
    {src && /^https:\/\//.test(src) && failed!==src?<img alt="" src={src} onError={()=>setFailed(src)}/>:
      Icon?<Icon size={size*.54} strokeWidth={1.85}/>:letters}
    {online && item.online && <i/>}
  </span>
}
export const clock=d=>new Date(d).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})
export const shortDate=d=>new Date(d).toLocaleDateString('ru-RU',{day:'numeric',month:'short'}).replace(/\.$/,'')
export const day=d=>new Date(d).toDateString()
export function dateTitle(d) {
  const n=new Date()
  if(day(d)===day(n)) return 'Сегодня'
  n.setDate(n.getDate()-1)
  if(day(d)===day(n)) return 'Вчера'
  return new Date(d).toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:new Date(d).getFullYear()!==n.getFullYear()?'numeric':undefined})
}
export function IconButton({icon:Icon,label,size=22,className='',...rest}) {
  return <button aria-label={label} title={label} type="button" className={'round '+className} {...rest}><Icon size={size}/></button>
}
export const Busy=()=> <div className="busy" role="status" aria-label="Загрузка"><LoaderCircle className="spin" size={26}/></div>
export const ErrorLine=({error,retry})=><div role="alert" className="error"><CircleAlert size={18}/><span>{error}</span>{retry && <button onClick={retry}>Повторить</button>}</div>
export function SearchBox({value,onChange,onSearch,placeholder='Поиск',focus=false,reference,maxLength,title}) {
  return <div className="searchbox">
    <Search size={18}/>
    <input aria-label={placeholder} autoFocus={focus} value={value} maxLength={maxLength} title={title} onChange={e=>onChange(e.target.value)}
      onKeyDown={e=>{if(e.key==='Escape') onChange('');if(e.key==='Enter') onSearch?.()}}
      placeholder={placeholder} ref={reference}/>
    {value && <IconButton label="Очистить" icon={X} size={16} onClick={()=>onChange('')}/>}
  </div>
}
export function TaskSearchBox({s}){
  return <SearchBox placeholder="Поиск задач" title="Поиск в Битрикс24 по названию, номеру или #тегу" maxLength={160}
    value={s.query} onChange={query=>s.setTaskQuery(query)}
    onSearch={()=>{if(s.taskSearch?.waiting||s.taskSearch?.error)s.searchTasks()}}/>
}
export function TaskSearchStatus({s,feed}){
  if(feed.error)return <ErrorLine error={feed.error} retry={()=>feed.query?s.searchTasks():s.taskList()}/>
  if(!feed.query)return null
  const pending=feed.waiting||feed.loading
  return <div className="task-search-status" role="status">{pending&&<LoaderCircle className="spin" size={14}/>}
    {pending?'Ищу в Битрикс24…':'Битрикс24 · Найдено '+feed.rows.length+(feed.next?'+':'')}</div>
}
export function TaskMore({s,feed}){
  if(feed.waiting||feed.error)return null
  if(feed.loading)return feed.query?null:<Busy/>
  return feed.next?<button className="more" onClick={()=>feed.query?s.searchTasks():s.taskList(true)}>
    {feed.query?'Ещё результаты':'Ещё задачи'}</button>:null
}
export function usePeople(s,query) {
  const [list,set]=useState([])
  useEffect(()=>{
    let gone=false
    set([])
    if (query.trim().length<2) return
    const id=setTimeout(()=>s.call('people',{query}).then(rows=>{
      if(!gone) set(rows.map(person))
    }).catch(e=>{if (!gone) s.toast(e)}),450)
    return ()=>{gone=true; clearTimeout(id)}
  },[s,query])
  return list
}
export function PersonRow({user,pick,checked=false}) {
  return <button className="person" onClick={()=>pick(user)} type="button"><Avatar item={user} size={38} online/>
    <span className="ellipsis">{user.name}</span>{checked&&<Check size={18}/>}</button>
}
export function follow(s,href) {
  const taskId=taskUrl(href,s.host)
  if(taskId)return s.openTask(taskId)
  if(/^https:\/\//i.test(href))s.call('link',{url:href}).catch(e=>s.toast(e))
  else s.toast('Доступны ссылки на задачи и сайты HTTPS')
}
export function Linked({text,s}) {
  return String(text||'').split(/(https:\/\/[^\s<>"\]]+|\/(?:company\/personal\/user\/\d+\/|workgroups\/group\/\d+\/)?(?:tasks\/)?task\/view\/\d+\/?(?:\?[^\s<>"\]]*)?)/gi).map((part,i)=>{
    if(!(i%2))return richEmoji(part)
    const url=part.replace(/[.,!):;]+$/,'')
    const id=taskUrl(url,s.host)
    return <span key={i}><a href={url} onClick={e=>{e.preventDefault();follow(s,url)}}>{id?'Задача №'+id:url}</a>{part.slice(url.length)}</span>
  })
}
export function Modal({title,close,children,tools,className='',style}) {
  const ref=useRef()
  useLayoutEffect(()=>{const el=ref.current;el.showModal();return ()=>el.close()},[])
  return <dialog className={'panel-dialog '+className} style={style} aria-label={title} ref={ref} onCancel={e=>{e.preventDefault();close()}}
    onClick={e=>{e.stopPropagation();if(e.target===ref.current)close()}} onDoubleClick={e=>e.stopPropagation()}>
    <div className="panel-content">
      <header><strong className="ellipsis" title={title}>{title}</strong><div className="grow"/>{tools}
        <IconButton icon={X} label="Закрыть" onClick={close}/></header>
      {children}
    </div>
  </dialog>
}
