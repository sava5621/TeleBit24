import {useEffect,useState,useRef} from 'react'
import {Thread} from './chat'
import './task-layout.css'
import {Check,Circle,CircleCheckBig,CircleUserRound,CalendarDays,Flag,Plus,Pencil,RotateCcw,UserRound,X,FolderClosed,Users,Eye,Clock3,History,Paperclip,Download,FileText,FileSpreadsheet,FileImage,FileArchive,File,LoaderCircle,ListChecks,Tag,AudioLines} from 'lucide-react'
import {Avatar,Busy,ErrorLine,IconButton,SearchBox,PersonRow,Linked,clock,shortDate,day,dateTitle,usePeople} from './common'
import {finished,plain} from './model.mjs'
import {FileViewer} from './media'
import {fileKind} from './features.mjs'

const late=t=>t.deadline>0 && t.deadline<Date.now() && !finished(t)
const deadline=t=>t.deadline?dateTitle(t.deadline)+', '+clock(t.deadline):'Без срока'
const personName=(s,id,name)=>id===s.me.id?s.me.name:name||s.users[id]?.name||'Сотрудник '+id
const owner=(s,t)=>personName(s,t.owner,t.ownerName)
const group=[['active','Активные'],['all','Все'],['late','Просрочены'],['done','Готово']]
const status=['','Новая','Ждёт выполнения','В работе','На проверке','Завершена','Отложена','Отклонена']
export function Tasks({s}) {
  const q=s.query.trim().toLowerCase()
  const all=Object.values(s.tasks).filter(t=>!q||[t.title,t.description,t.id,owner(s,t),t.project].join(' ').toLowerCase().includes(q))
  const lists={all,active:all.filter(t=>!finished(t)),late:all.filter(late),done:all.filter(finished)}
  const items=lists[s.filter].sort((a,b)=>Number(finished(a))-Number(finished(b))||b.changed-a.changed)
  return <aside className="task-list">
    <div className="list-head"><SearchBox placeholder="Поиск задач" value={s.query} onChange={query=>s.change({query})}/>
      <IconButton icon={Plus} size={24} className="blue" label="Создать задачу" onClick={()=>s.change({form:{}})}/></div>
    <div className="filters task-filters">{group.map(([id,text])=><button key={id} className={s.filter===id?'chosen':''}
      title={text+' · '+lists[id].length+(s.pages?' среди загруженных задач':'')}
      aria-pressed={s.filter===id} onClick={()=>s.change({filter:id})}>
      <span className="filter-count">{lists[id].length}</span>{text}</button>)}</div>
    <div className="scroller" key={s.filter}>
      {s.errors.tasks&&<ErrorLine error={s.errors.tasks} retry={()=>s.taskList()}/>}
      {items.map(t=><button className={'task-row '+(t.id===s.taskId&&!s.form?'active':'')} key={t.id} onClick={()=>s.change({taskId:t.id,form:null})}>
        {finished(t)?<CircleCheckBig className="green" size={21}/>:<Circle className={late(t)?'red':'blue'} size={21}/>}
        <span className="row-body">
          <span className="row-line"><strong className={'ellipsis '+(finished(t)?'done':'')}>{t.title}</strong>{t.attached>0&&<Paperclip size={14}/>}{t.important&&<Flag size={14} className="red" fill="currentColor"/>}</span>
          <span className="row-line secondary"><span className="ellipsis">{owner(s,t)}</span><time className={late(t)?'red':''}>{t.deadline?day(t.deadline)===day(Date.now())?'До '+clock(t.deadline):shortDate(t.deadline):'Без срока'}</time></span>
        </span></button>)}
      {!items.length&&!s.errors.tasks&&!s.loading.tasks&&<p className="empty">{q?'Задач не найдено':'Здесь пока нет задач'}</p>}
      {s.loading.tasks?<Busy/>:s.pages&&<button className="more" onClick={()=>s.taskList(true)}>Ещё задачи</button>}
    </div>
  </aside>
}
function localDate(stamp) {
  if (!stamp) return ''
  return new Date(stamp-new Date(stamp).getTimezoneOffset()*60000).toISOString().slice(0,16)
}
function TaskForm({s,t}) {
  const [title,setTitle]=useState(t.title||''),[desc,setDesc]=useState(t.raw||'')
  const [date,setDate]=useState(localDate(t.deadline)),[important,flag]=useState(!!t.important)
  const [who,pick]=useState(t.id?{id:t.owner,name:owner(s,t)}:s.me)
  const [busy,wait]=useState(false),[error,warn]=useState('')
  const [q,query]=useState(null)
  const people=usePeople(s,q||'')
  const known=Object.values({...s.users,...Object.fromEntries(people.map(p=>[p.id,p]))}).filter(p=>p.name.toLowerCase().includes((q||'').toLowerCase())).slice(0,15)
  const cancel=()=>s.change({form:null})
  async function submit(e) {
    e.preventDefault()
    if(busy||!title.trim()) return
    wait(true)
    try { await s.save({id:t.id,title,description:desc,deadline:date,responsible:who.id,important}) }
    catch(e){warn(e.message);wait(false)}
  }
  return <main className="task-main"><header><strong>{t.id?'Изменить задачу':'Новая задача'}</strong>
    <IconButton icon={X} label="Отменить" onClick={cancel}/></header>
    <form className="task-body task-form" onSubmit={submit}>
      <label>Название<input autoFocus required value={title} onChange={e=>setTitle(e.target.value)} placeholder="Что нужно сделать?" maxLength={255}/></label>
      <label>Описание<textarea rows={4} value={desc} onChange={e=>setDesc(e.target.value)} placeholder="Добавьте подробности"/></label>
      <div className="field">Исполнитель
        <button type="button" className="choose" onClick={()=>query(q===null?'':null)}><Avatar item={who} size={30}/>{who.name}<Pencil size={16}/></button>
        {q!==null && <div className="chooser"><SearchBox focus value={q} placeholder="Имя коллеги" onChange={query}/>
          {known.map(u=><PersonRow user={u} key={u.id} checked={u.id===who.id} pick={person=>{s.users[person.id]=person;pick(person);query(null)}}/>)}
          {!known.length&&<p className="empty">Сотрудники не найдены</p>}</div>}
      </div>
      <label>Крайний срок<input type="datetime-local" value={date} onChange={e=>setDate(e.target.value)}/></label>
      <label className="checkbox"><input type="checkbox" checked={important} onChange={e=>flag(e.target.checked)}/>Высокий приоритет</label>
      {error&&<ErrorLine error={error}/>}
      <div className="actions"><button type="submit" className="primary" disabled={!title.trim()||busy}>{busy?'Сохраняем…':t.id?'Сохранить':'Создать задачу'}</button>
        <button type="button" disabled={busy} onClick={cancel}>Отмена</button></div>
    </form>
  </main>
}
export function TaskView({s}) {
  const t=s.tasks[s.taskId], detail=s.details[s.taskId]
  useEffect(()=>{
    if (t && !s.form && !detail) s.loadDetails(t.id)
  },[s,t?.id,detail,s.form])
  if (s.form) return <TaskForm s={s} t={s.form} key={s.form.id||'new'}/>
  if (!t) return <main className="placeholder paper">{s.loading['details'+s.taskId]?<Busy/>:
    <><span className="pill">{s.taskId?'Задача недоступна':'Выберите задачу'}</span>
    <button className="primary" onClick={()=>s.change({form:{}})}><Plus size={19}/>Создать задачу</button></>}</main>
  return <Card key={t.id} {...{s,t,detail}}/>
}
const dateTime=d=>new Date(d).toLocaleString('ru-RU',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})
function FileRow({s,file,fromChat=false}) {
  const [view,open]=useState(false)
  const kind=fileKind(file)
  const [busy,wait]=useState(false)
  const name=file.name||'Вложение'
  const type=name.split('.').pop().toLowerCase()
  const Icon=kind==='audio'?AudioLines:kind==='sheet'?FileSpreadsheet:/^(png|jpg|webp|jpeg|gif|svg)$/.test(type)?FileImage:
    /^(pdf|txt|docx?|rtf)$/.test(type)?FileText:/^(zip|rar|7z)$/.test(type)?FileArchive:File
  const size=file.size>0 ? (file.size>=1048576?(file.size/1048576).toFixed(1)+' МБ':Math.ceil(file.size/1024)+' КБ'):''
  const url=file.urlDownload||file.url_download||file.downloadUrl||file.urlShow
  async function save(){
    wait(true)
    try{
      if(!url&&!file.taskFile&&!s.demo) throw Error('Нет ссылки для скачивания')
      if(await s.call('download',{url,name,taskFile:file.taskFile})) s.toast('Файл сохранён')
    }catch(e){s.toast(e)}finally{wait(false)}
  }
  return <div className="file-actions"><button className="file-row" title={name} onClick={kind?()=>open(true):save} disabled={busy||file.unavailable}>
    <span className={'file-type '+(Icon===FileSpreadsheet?'sheet':type==='pdf'?'pdf':'')}><Icon size={21}/></span>
    <span className="file-info"><strong className="ellipsis">{name}</strong>
      <small className="ellipsis">{file.unavailable?'Нет доступа':[size,fromChat?'Из чата':plain(file.label)||'Задача',fromChat&&file.authorName].filter(Boolean).join(' · ')}</small>
    </span>
    {!kind&&(busy?<LoaderCircle className="spin"/>:!file.unavailable&&<Download size={18}/>)}
  </button>
  {kind&&kind!=='audio'&&!file.unavailable&&<IconButton label="Скачать файл" icon={busy?LoaderCircle:Download} size={18} disabled={busy} onClick={save}/>}
  {view&&<FileViewer s={s} file={file} close={()=>open(false)}/>}</div>
}
function Checklist({rows}) {
  const items=rows.filter(row=>row.parent!==0)
  const done=items.filter(row=>row.done).length
  const names=new Map(rows.map(row=>[row.id,row]))
  const ordered=[],seen=new Set()
  function visit(row) {
    if(seen.has(row.id))return
    seen.add(row.id);ordered.push(row)
    for (const x of rows) if(String(x.parent)===row.id)visit(x)
  }
  rows.filter(row=>!names.has(String(row.parent))).forEach(visit)
  rows.forEach(visit)
  return <section className="task-section checklist">
    <h3><ListChecks/>Чек-лист <span>{done} из {items.length}</span></h3>
    {ordered.map(item=>item.parent===0?<strong className="check-title" key={item.id}>{plain(item.title)}</strong>:
      <div key={item.id} className={'check-item '+(item.done?'complete':'')}>
        {item.done?<CircleCheckBig size={18} aria-label="Готово"/>:<Circle size={18} aria-label="Открыто"/>}
        <span>{plain(item.title)}</span>
      </div>)}
  </section>
}
function Files({s,id,detail,anchor}) {
  const files=detail?.files||[]
  const shared=id?Object.values(s.chatFiles[id]||{}).sort((a,b)=>+b.id-+a.id):[]
  const count=files.length+shared.length
  const loading=id&&(s.loading['history'+id]||s.loading['newer'+id])
  const error=id&&(s.errors['history'+id]||s.errors['newer'+id])
  return <section ref={anchor} className="task-section task-files" aria-label="Файлы">
    <h3><Paperclip/>Файлы {count>0&&<span>{count}</span>}</h3>
    {files.map(file=><FileRow key={'task'+file.id} {...{s,file}}/>)}
    {shared.map(file=><FileRow key={'chat'+file.id} {...{s,file}} fromChat/>)}
    {!count&&detail&&!loading&&!error&&<p className="muted">{id&&s.more[id]?'В задаче и загруженных сообщениях нет файлов':'Нет прикреплённых файлов'}</p>}
    {detail?.checklistError&&<p className="muted">Не удалось загрузить чек-лист и его вложения</p>}
    {error&&<p className="muted">Не удалось получить файлы из чата</p>}
    {loading?<Busy/>:id&&<>
      {s.newer?.[id]&&<button className="more" onClick={()=>s.newerPage(id)}>Показать более новые</button>}
      {s.more[id]&&<button className="more" onClick={()=>s.history(id,true)}>Искать в более ранних сообщениях</button>}
    </>}
  </section>
}

function Card({s,t,detail}) {
  const assigned=owner(s,t)
  const linked=t.chatId>0&&Object.values(s.chats).find(c=>c.chatId===t.chatId)
  const id=t.chatId>0?(linked?.id||'chat'+t.chatId):''
  const files=useRef(),body=useRef()
  const people=rows=>rows.map(p=>personName(s,p.id,p.name)).join(', ')
  const issue=s.errors['details'+t.id]
  useEffect(()=>{
    if(id)s.prepareDiscussion(id,t)
  },[s,id,t.title,t.chatId])
  const scrollToInfo=()=>body.current?.scrollTo({top:0,behavior:'smooth'})
  const scrollToFiles=()=>files.current?.scrollIntoView({block:'start',behavior:'smooth'})
  return <main className="task-main task-workspace">
    <div className={'task-layout'+(id?' with-chat':'')}>
      <section className="task-info" aria-label="Обзор задачи">
        <header className="card-header">
          <button className="muted ellipsis" title="К описанию задачи" onClick={scrollToInfo}>Задача №{t.id}</button>
          <div className="grow"/>
          <IconButton icon={Paperclip} label="К файлам" size={19} onClick={scrollToFiles}/>
          <IconButton icon={Pencil} label="Изменить задачу" size={19} onClick={()=>s.change({form:t})}/>
        </header>
        <article className="task-body task-detail" ref={body}>
          <h1>{t.title}</h1>
          {issue&&<ErrorLine error={issue} retry={()=>s.loadDetails(t.id)}/>}
          {s.errors['task'+t.id]&&<ErrorLine error={s.errors['task'+t.id]} retry={()=>s.syncTask(t.id,false)}/>}
          <div className="task-state"><span className={finished(t)?'green':'blue'}>{status[t.status]||'Активна'}</span>
            {t.important&&<span className="red"><Flag size={15} fill="currentColor"/>Высокий приоритет</span>}</div>
          <p className="description">{t.description?<Linked s={s} text={t.description}/>:<span className="muted">Нет описания</span>}</p>
          {!detail&&!issue&&<Busy/>}
          <Files s={s} id={id} detail={detail} anchor={files}/>
          {detail?.checklist.length>0&&<Checklist rows={detail.checklist}/>}
          <dl>
            <dt><CalendarDays/>Крайний срок</dt><dd className={late(t)?'red':''}>{deadline(t)}</dd>
            <dt><CircleUserRound/>Исполнитель</dt><dd><Avatar size={30} item={s.users[t.owner]||{name:assigned}}/>{assigned}</dd>
            <dt><UserRound/>Постановщик</dt><dd>{personName(s,t.creator,t.creatorName)}</dd>
            {t.helpers.length>0&&<><dt><Users/>Соисполнители</dt><dd>{people(t.helpers)}</dd></>}
            {t.watchers.length>0&&<><dt><Eye/>Наблюдатели</dt><dd>{people(t.watchers)}</dd></>}
            {t.project&&<><dt><FolderClosed/>Проект</dt><dd>{t.project}</dd></>}
            {t.tags.length>0&&<><dt><Tag/>Теги</dt><dd>{t.tags.join(', ')}</dd></>}
            {!!t.created&&<><dt><Clock3/>Создана</dt><dd>{dateTime(t.created)}</dd></>}
            {!!t.changed&&<><dt><History/>Изменена</dt><dd>{dateTime(t.changed)}</dd></>}
            {!!t.closed&&finished(t)&&<><dt><CircleCheckBig/>Завершена</dt><dd>{dateTime(t.closed)}</dd></>}
          </dl>
        </article>
        <div className="actions task-actions">
          <button disabled={s.saving} className="primary" onClick={()=>s.taskAction(t,finished(t)?'renew':'complete')}>
            {finished(t)?<RotateCcw size={17}/>:<Check size={19}/>}{finished(t)?'Возобновить':'Завершить'}</button>
        </div>
      </section>
      {id&&(s.chats[id]?<Thread key={id} s={s} c={s.chats[id]} taskId={t.id}/>:<div className="task-thread"><Busy/></div>)}
    </div>
  </main>
}
