import {useEffect,useState} from 'react'
import {List,Plus,Clock3,Flag,MoreHorizontal,Paperclip} from 'lucide-react'
import {Avatar,IconButton,SearchBox,Modal,ErrorLine,Busy,dateTitle,clock} from './common'
import {lanes,lane,transitions,actionNames,needsReview} from './board.mjs'
const labels=['','Новая','Ждёт выполнения','В работе','На проверке','Завершена','Отложена','Отклонена']
export function TaskBoard({s}){
  const [picked,select]=useState(null),[drag,setDrag]=useState(''),[target,highlight]=useState('')
  const [now,tick]=useState(Date.now)
  useEffect(()=>{
    const timer=setInterval(()=>tick(Date.now()),30000)
    return ()=>clearInterval(timer)
  },[])
  const query=s.query.trim().toLowerCase()
  const items=Object.values(s.tasks).filter(t=>[t.title,t.id,t.project,t.ownerName,s.users[t.owner]?.name,...t.tags].join(' ').toLowerCase().includes(query))
    .sort((a,b)=>b.changed-a.changed)
  const task=s.tasks[picked?.id],active=s.tasks[drag]
  const options=task?Object.values(transitions(task,s.me.id)):[]
  function move(t,id){
    if(!t||lane(t,now)===id)return
    if(id==='late')return s.toast('Просрочка определяется крайним сроком. Измените срок в задаче.')
    const allowed=transitions(t,s.me.id)
    const action=allowed[id]||(id==='done'&&allowed.review)
    if(!action)return s.toast('Этот переход недоступен. Откройте меню карточки для выбора статуса.')
    select({id:t.id,action})
  }
  function inspect(t){
    s.boardBack={query:s.query}
    s.openTask(t.id)
  }
  const visible=lanes.filter(([key])=>!['review','later'].includes(key)||items.some(t=>lane(t,now)===key))
  return <main className="board">
    <header>
      <IconButton icon={List} label="К списку задач" onClick={()=>s.change({board:false,boardBack:null})}/>
      <h1>Доска задач</h1>
      <SearchBox placeholder="Поиск задач" value={s.query} onChange={query=>s.change({query})}/>
      <IconButton icon={Plus} label="Создать задачу" className="blue" onClick={()=>s.change({form:{},board:false,boardBack:{query:s.query}})}/>
    </header>
    {s.errors.tasks&&<ErrorLine error={s.errors.tasks} retry={()=>s.taskList()}/>}
    <div className="lanes">
    {visible.map(([id,name,tone])=>{
      const list=items.filter(t=>lane(t,now)===id)
      return <section key={id} data-lane={id} style={{'--lane-color':tone}} className={target===id?'drop-target':''}
        onDragOver={e=>{if(active){e.preventDefault();highlight(id)}}}
        onDrop={e=>{e.preventDefault();move(active,id);setDrag('');highlight('')}}>
        <h2>{name}<span>{list.length}</span></h2>
        <div className="board-scroll">{list.map(t=><article key={t.id} draggable={!s.saving}
          onDragStart={e=>{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',t.id);setDrag(t.id)}}
          onDragEnd={()=>{setDrag('');highlight('')}}>
          <div className="board-id"><Avatar item={{...t,isTask:true}} size={25}/><span>№ {t.id}</span>{t.important&&<Flag size={14} fill="currentColor" className="red"/>}
            {!!t.attached&&<Paperclip size={14}/>}<div className="grow"/>
            <IconButton size={18} label={'Статус задачи '+t.id} icon={MoreHorizontal} onClick={()=>select({id:t.id})}/>
          </div>
          <button className="board-open" onClick={()=>inspect(t)}>
            <strong>{t.title}</strong>
            {t.project&&<small className="ellipsis">{t.project}</small>}
            <span className="board-owner"><Avatar size={22} item={s.users[t.owner]||{name:t.ownerName}}/><span className="ellipsis">{s.users[t.owner]?.name||t.ownerName||'Участник '+t.owner}</span></span>
            {id==='late'&&<small>{labels[t.status]}</small>}
            {!!t.deadline&&<small className={id==='late'?'red':''}><Clock3 size={13}/>{dateTitle(t.deadline)}, {clock(t.deadline)}</small>}
          </button>
        </article>)}
        {!list.length&&<p className="empty">{query?'Нет совпадений':'Нет задач'}</p>}</div>
      </section>
    })}
    </div>
    {s.loading.tasks?<Busy/>:s.pages&&<button className="more" onClick={()=>s.taskList(true)}>Ещё задачи</button>}
    {task&&<Modal title={'Задача №'+task.id} close={()=>select(null)} className="board-modal">
      <div className="board-choices"><strong>{task.title}</strong>
        <small>{labels[task.status]}{lane(task,now)==='late'?' · Просрочена':''}</small>
        {picked.action&&<p>{s.demo?'Изменить статус в деморежиме?':'Изменить статус этой задачи в Битрикс24?'}</p>}
        {options.filter(action=>!picked.action||picked.action===action).map(action=>
          <button key={action} className={picked.action?'primary':'text-button'} disabled={s.saving}
            onClick={()=>{if(!picked.action)return select({...picked,action});select(null);s.taskAction(task,action)}}>
            {actionNames[action]}{action==='complete'&&needsReview(task,s.me.id)?' и отправить на проверку':''}
          </button>)}
        {!options.length?<p>Нет доступных действий с этой задачей.</p>:picked.action&&!options.includes(picked.action)&&<p>Статус изменился. Откройте карточку повторно.</p>}
        <button className="text-button" onClick={()=>select(null)}>Отмена</button>
      </div>
    </Modal>}
  </main>
}
