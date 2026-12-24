import {Fragment,useState,useRef,useEffect,useLayoutEffect,useMemo} from 'react'
import {ArrowDown,ArrowLeft,Bell,BellOff,Check,CheckCheck,Maximize2,MessageCircle,Mic,LoaderCircle,Paperclip,Pin,Reply,Search,SendHorizontal,Smile,Users,X,SquarePen,CaseSensitive,Image as ImageIcon} from 'lucide-react'
import {Attachment,VoiceRecorder,photoRatio} from './media'
import {fileKind,voiceNote} from './features.mjs'
import {EmojiPicker,richEmoji} from './emoji'
import {DraftField} from './draft'
import {LinkPreview} from './links'
import {MessageMenu,DeleteMessage,ForwardMessage} from './message-actions'
import {NewGroup} from './people'
import {ChatMarkdown,FormatBar} from './markdown'
import {formatSelection,openFence,summary} from './format.mjs'
import {Members,Pins,ReactionBar,ReactionPicker} from './extras'
import {Avatar,Busy,ErrorLine,IconButton,SearchBox,PersonRow,Linked,clock,shortDate,day,dateTitle,usePeople} from './common'
import {arr,byId,message,moment,wasRead} from './model.mjs'
import {inFolder} from './preferences.mjs'
import {ChatPopup,FolderDialog,FolderTabs,muteLabel} from './folders'

function preview(m){
  if(m?.text)return summary(m.text)
  const file=m?.attachments?.[0]
  if(file&&voiceNote(file))return 'Голосовое сообщение'
  if(file&&fileKind(file)==='image')return m.attachments.length>1?'Фотографии':'Фотография'
  return file?.name||'Вложение'
}
const lower=t=>t.toLocaleLowerCase('ru')
const participants=new Intl.PluralRules('ru')
const status=(s,c)=>s.typing[c.id]?'печатает…':c.isTask?(c.taskId?'Задача №'+c.taskId:'Чат задачи'):c.group?(c.count?c.count+' '+({one:'участник',few:'участника',many:'участников'}[participants.select(c.count)]||'участников'):'Групповой чат'):
  c.online?'в сети':c.activity?'Последняя активность '+dateTitle(moment(c.activity)).toLowerCase()+' в '+clock(moment(c.activity)):'Нет данных о присутствии'

function Receipt({c,m}) {
  const read=wasRead(c,m)
  const label=read?(c.group?'Прочитано хотя бы одним участником':'Прочитано'):'Отправлено. Прочтение не подтверждено'
  const Icon=read?CheckCheck:Check
  return <span className="receipt" role="img" aria-label={label} title={label}><Icon size={16}/></span>
}

export function Chats({s}) {
  const q=lower(s.query.trim()), input=useRef(null)
  const [creating,begin]=useState(false)
  const [making,group]=useState(false)
  const [folders,open]=useState(null), [context,popup]=useState(null)
  const people=usePeople(s,creating||!s.folder?q:'')
  const rows=Object.values(s.chats).filter(c=>(!c.taskOnly||s.folder) && (creating||inFolder(s.folder,c)) && (!q || lower(c.title+' '+(c.last?.text||'')).includes(q)))
    .sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||(b.last?.date||0)-(a.last?.date||0))
  const extra=people.filter(p=>!rows.some(r=>r.id===p.id))
  const recent=s.errors.recent
  const choose=p=>{
    s.users[p.id]=p
    s.openChat(p.id,{...p,title:p.name,counter:0})
    begin(false)
  }
  return <aside>
    <div className="list-head">
      {creating && <IconButton icon={ArrowLeft} label="Назад" onClick={()=>{s.change({query:''});begin(false)}}/>}
      <SearchBox reference={input} value={s.query} placeholder={creating?'Имя коллеги':'Поиск'} onChange={query=>s.change({query})}/>
      {!creating && <IconButton icon={SquarePen} size={21} label="Новое сообщение" onClick={()=>{begin(true);s.change({query:''});input.current?.focus()}}/>}
    </div>
    {!creating && <FolderTabs s={s} open={open}/>}
    <div className="scroller" key={s.folderId}>
      {recent && <ErrorLine error={recent} retry={()=>s.recent()}/>}
      {creating && <><button className="person blue" onClick={()=>group(true)}><Users size={23}/>Новая группа</button><div className="caption">Новый диалог</div></>}
      {rows.filter(c=>!creating||!c.group).map(c=>{
        const m=c.last,active=c.id===s.dialog,draft=!active&&s.drafts[c.id]?.trim()
        const photo=m?.attachments?.some(f=>fileKind(f)==='image')
        if(creating) return <PersonRow key={c.id} user={{...c,name:c.title}} pick={choose}/>
        return <button key={c.id} className={'chat-row '+(active?'active':'')+(s.isMuted(c)?' muted-chat':'')} aria-current={active} onClick={()=>s.openChat(c.id)}
          onContextMenu={e=>{e.preventDefault();popup({c,x:e.clientX,y:e.clientY})}}>
          <Avatar size={51} item={c} online/>
          <span className="row-body">
            <span className="row-line">{c.group && !c.isTask && <Users size={15} strokeWidth={2.2}/>}<strong className="ellipsis">{c.title}</strong>
              {s.isMuted(c)&&<BellOff size={14} className="mute-icon" aria-label="Уведомления отключены"/>}
              {m && <time>{m.author==s.me.id && <Receipt c={c} m={m}/>}{day(m.date)===day(Date.now())?clock(m.date):shortDate(m.date)}</time>}
            </span>
            <span className="row-line secondary"><span className="ellipsis">{s.typing[c.id]?<em>печатает…</em>:
              draft?<><em className="red">Черновик </em>{summary(draft)}</>:m?<>{c.group && s.users[m.author] && <em>{m.author==s.me.id?'Вы':s.users[m.author].name.split(' ')[0]}{': '}</em>}{photo&&<ImageIcon className="preview-icon" size={15}/>}{richEmoji(preview(m))}</>:'Нет сообщений'}</span>
              {c.counter>0?<b className="counter">{c.counter}</b>:c.pinned?<Pin size={15} fill="currentColor" className="pin"/>:null}
            </span>
          </span>
        </button>
      })}
      {!!extra.length && <div className="caption">Сотрудники</div>}
      {extra.map(p=><PersonRow key={p.id} user={p} pick={choose}/>)}
      {!rows.length&&!extra.length&&!s.loading.recent&&!recent && <p className="empty">{q?'Ничего не найдено':s.folder&&!creating?'В папке пока нет чатов':'Начните диалог с коллегой'}</p>}
      {s.loading.recent?<Busy/>:s.hasChats&&!creating&&<button className="more" onClick={()=>s.recent(true)}>Ещё чаты</button>}
      {s.folderId==='task-chats'&&s.pages&&<button className="more" disabled={s.loading.tasks} onClick={()=>s.taskList(true)}>Ещё обсуждения задач</button>}
    </div>
    {context&&<ChatPopup s={s} state={context} close={()=>popup(null)} open={open}/>}
    {folders&&<FolderDialog s={s} state={folders} open={open}/>}
    {making&&<NewGroup s={s} close={()=>group(false)} created={()=>{group(false);begin(false)}}/>}
  </aside>
}

const isPhoto=file=>fileKind(file)==='image'
const standaloneEmoji=/^(?:\p{Regional_Indicator}{2}|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)(?:\s*\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?){0,2}$/u
function Bubble({s,c,m,prev,next,original,reply,searching,photos,context}) {
  const [aspect,setAspect]=useState(0)
  const mine=m.author==s.me.id
  const author=s.users[m.author]||{name:'Участник '+m.author}
  const grouped=x=>x?.author===m.author && day(x.date)===day(m.date) && Math.abs(x.date-m.date)<6e5
  const first=!grouped(prev),last=!grouped(next)
  const images=m.attachments.filter(isPhoto),other=m.attachments.filter(f=>!isPhoto(f))
  const count=images.length,ratio=count===1?(aspect||photoRatio(images[0])||1.5):1.4
  const bare=count&&!other.length&&!m.text?.trim()&&!Object.keys(s.reactions[m.id]||{}).length
  const bigEmoji=!m.attachments.length&&!m.reply&&!m.forwardedBy&&standaloneEmoji.test(m.text.trim())
  const sender=!mine&&c.group&&first
  if ((!m.author||m.system)&&!m.attachments.length) return <div className="date" id={'msg-'+m.id}><span><Linked s={s} text={m.text||'Системное сообщение'}/></span></div>
  return <div className={'bubble-row '+(mine?'mine ':'')+(first?'first ':'')+(last?'last':'')} id={'msg-'+m.id}>
    {!mine && c.group && <span className="sender">{last&&<Avatar item={author} size={34}/>}</span>}
    <div className={['bubble',m.deleted&&'deleted',count&&'photo-bubble',bare&&'photo-bare',bigEmoji&&'emoji-bubble'].filter(Boolean).join(' ')}
      onContextMenu={e=>{
        if(m.deleted||m.system||e.target.closest('dialog,input,textarea'))return
        e.preventDefault()
        const range=window.getSelection()
        const selected=range?.anchorNode&&e.currentTarget.contains(range.anchorNode)?range.toString():''
        const href=e.target.closest('a')?.getAttribute('href')||''
        context({m,x:e.clientX,y:e.clientY,selected,href})
      }}
      style={count?{'--ratio':ratio}:undefined} onDoubleClick={e=>{if(!m.deleted&&!e.target.closest('button,a,code')&&!window.getSelection()?.toString())reply(m)}}>
      {sender&&<div className="author" data-shade={Number(m.author)%6}>{author.name}</div>}
      {m.forwardedBy&&<div className="forward-origin">Переслано от {s.users[m.forwardedBy]?.name||'участника '+m.forwardedBy}</div>}
      {m.reply>0 && <button className="quote" disabled={!original||searching} onClick={()=>document.getElementById('msg-'+m.reply)?.scrollIntoView({block:'center',behavior:'smooth'})}>
        <strong>{s.users[original?.author]?.name||'Ответ'}</strong><span className="ellipsis">{original?preview(original):'Сообщение #'+m.reply}</span>
      </button>}
      {count>0&&<div className={'photo-set'+(count>1?' album':'')+(count%2?' odd':'')+(count===3?' trio':'')}>
        {images.map((file,i)=><Attachment {...{s,c,file,photos}} key={file.id||i} onRatio={count===1?setAspect:undefined}/>)}
      </div>}
      {other.map((file,i)=><Attachment s={s} c={c} key={file.id||i} file={file}/>)}
      {!!(m.formatted||m.text)?.trim()&&<ChatMarkdown s={s} text={m.formatted||m.text}/>}
      {!m.deleted&&<LinkPreview s={s} text={m.text} meta={m.link} automatic/>}
      <span className="bubble-meta">
        {!m.deleted&&<ReactionBar {...{s,m}}/>}
        <span className="stamp" title={new Date(m.date).toLocaleString('ru-RU')}>{m.edited?'изм. ':''}{clock(m.date)}
          {mine && <Receipt c={c} m={m}/>}</span>
      </span>
    </div>
    {!m.deleted && <div className="bubble-tools"><ReactionPicker {...{s,m}}/><IconButton className="respond" label="Ответить" icon={Reply} size={17} onClick={()=>reply(m)}/></div>}
  </div>
}

function Composer({s,c,reply,setReply,toEnd,embedded,editing,setEditing,recording,record}) {
  const id=c.id
  const [draft,update]=useState(s.drafts[id]||'')
  const text=editing?.text??draft
  const [pending,setPending]=useState(false)
  const [file,attach]=useState(null)
  const [emojis,toggle]=useState(false)
  const [formatting,format]=useState(false),[thumb,setThumb]=useState('')
  useEffect(()=>{
    if(!file||fileKind(file)!=='image'){setThumb('');return}
    const url=URL.createObjectURL(file)
    setThumb(url)
    return ()=>URL.revokeObjectURL(url)
  },[file])
  const picker=useRef(),box=useRef(),area=useRef()
  function edit(value){
    if(editing)return setEditing({...editing,text:value})
    s.drafts[id]=value;update(value)
  }
  useEffect(()=>{
    if(!editing)return
    const el=area.current
    el?.focus()
    el?.setSelectionRange(el.value.length,el.value.length)
  },[editing?.m.id])
  function apply(kind){
    const el=area.current
    const {value,start,end}=formatSelection(text,el.selectionStart,el.selectionEnd,kind)
    edit(value);toggle(false)
    requestAnimationFrame(()=>{el.focus();el.setSelectionRange(start,end)})
  }
  useLayoutEffect(()=>{
    const el=area.current
    if(!el)return
    el.style.height='auto'
    el.style.height=Math.min(el.scrollHeight,132)+'px'
  },[text])
  useEffect(()=>{if(!embedded||reply)area.current?.focus()},[reply,embedded])
  useEffect(()=>()=>{if(embedded && s.taskEditor?.id===id)s.taskEditor=null},[s,id,embedded])
  useEffect(()=>{
    const outside=e=>{if (!box.current?.contains(e.target)){toggle(false);format(false)}}
    document.addEventListener('pointerdown',outside)
    return ()=>document.removeEventListener('pointerdown',outside)
  },[])
  function choose(f) {
    if (!f) return
    if(editing)return s.toast('Сначала завершите редактирование')
    if (!f.size||f.size>20*1024*1024) return s.toast('Выберите непустой файл до 20 МБ')
    attach(f);setReply(null)
  }
  async function submit() {
    if (pending||(!text.trim()&&(editing||!file))) return
    setPending(true);toggle(false);format(false)
    try {
      if(editing){
        if(text!==editing.initial)await s.changeMessage(id,editing.m,'editMessage',text)
        setEditing(null)
        return
      }
      const fileData=file?{name:file.name,size:file.size,mime:file.type,content:await new Promise((ok,no)=>{
        const reader=new FileReader()
        reader.onload=()=>ok(reader.result.split(',')[1])
        reader.onerror=()=>no(Error('Не удалось прочитать файл'))
        reader.readAsDataURL(file)
      })}:null
      await s.send(id,text.trim()?text:'',fileData,file?null:reply)
      edit('');attach(null);setReply(null);toEnd()
    } catch(e) {s.toast(e)}
    finally {setPending(false);requestAnimationFrame(()=>area.current?.focus())}
  }
  if(recording)return <div className="composer"><VoiceRecorder {...{s,id,toEnd}} close={()=>{record(false);requestAnimationFrame(()=>area.current?.focus())}}/></div>
  return <div className="composer" ref={box} onDrop={e=>{e.preventDefault();choose(e.dataTransfer.files[0])}} onDragOver={e=>e.preventDefault()}>
    {editing?<div className="reply-bar"><SquarePen size={19}/><span className="ellipsis">Редактирование сообщения</span>
      <IconButton label="Отменить редактирование" icon={X} disabled={pending} onClick={()=>setEditing(null)}/></div>:
      (reply||file) && <div className="reply-bar">{file?(thumb?<img className="draft-photo" alt="" src={thumb}/>:<Paperclip/>):<Reply/>}
      <span className="ellipsis">{file?file.name:preview(reply)}</span>
      <IconButton icon={X} label="Убрать" onClick={()=>{attach(null);setReply(null)}}/></div>}
    <div className="composer-line">
      <input type="file" hidden ref={picker} onChange={e=>{choose(e.target.files[0]);e.target.value=''}}/>
      {!editing&&<IconButton label="Прикрепить файл" icon={Paperclip} size={25} disabled={pending} onClick={()=>picker.current.click()}/>}
      <DraftField {...{area,text,edit}}>
      <textarea rows={1} spellCheck lang="ru" placeholder="Написать сообщение..." aria-label="Сообщение" ref={area} value={text} readOnly={pending}
        onFocus={e=>{if(embedded){s.taskEditor={id,element:e.currentTarget};s.markRead()}}}
        onBlur={()=>{if(embedded)s.taskEditor=null}}
        onChange={e=>edit(e.target.value)} onPaste={e=>{if(e.clipboardData.files[0]){e.preventDefault();choose(e.clipboardData.files[0])}}}
        onKeyDown={e=>{
          if(pending||e.nativeEvent.isComposing)return
          const action=e.ctrlKey&&!e.altKey&&({KeyB:'bold',KeyI:'italic',KeyE:e.shiftKey?'block':'inline'})[e.code]
          if(action){e.preventDefault();apply(action);return}
          if(e.key==='Enter'&&!e.shiftKey){
            if(!e.ctrlKey&&openFence(text.slice(0,e.currentTarget.selectionStart)))return
            e.preventDefault();submit()
          }
          if (e.key==='Escape'){if(!emojis&&!formatting){if(editing)setEditing(null);else{setReply(null);attach(null)}}toggle(false);format(false)}
        }}/>
      </DraftField>
      <IconButton icon={CaseSensitive} size={23} label="Форматирование Markdown" className="format-button" disabled={pending}
        aria-expanded={formatting} onMouseDown={e=>e.preventDefault()} onClick={()=>{toggle(false);format(!formatting);area.current.focus()}}/>
      <IconButton icon={Smile} size={25} label="Эмодзи" disabled={pending} aria-expanded={emojis} onClick={()=>{format(false);toggle(!emojis)}}/>
      {editing?<IconButton className={'send '+(pending?'spin':'')} icon={pending?LoaderCircle:Check} size={26} label="Сохранить изменения" disabled={pending||!text.trim()} onClick={submit}/>:
        !pending&&!text.trim()&&!file&&!reply?<IconButton className="mic" icon={Mic} size={25} label="Записать голосовое" onClick={()=>{toggle(false);record(true)}}/>:
        <IconButton className={'send '+(pending?'spin':'')} icon={pending?LoaderCircle:SendHorizontal} size={26} label="Отправить" disabled={pending||!text.trim()&&!file} onClick={submit}/>}
    </div>
    {!!text&&<LinkPreview s={s} text={text}/>}
    {formatting&&<FormatBar {...{s,text,apply}}/>}
    {emojis&&<EmojiPicker s={s} close={()=>{toggle(false);area.current?.focus()}} onPick={x=>{
      const el=area.current,pos=el.selectionStart+x.length
      edit(text.slice(0,el.selectionStart)+x+text.slice(el.selectionEnd))
      requestAnimationFrame(()=>{el.focus();el.setSelectionRange(pos,pos)})
    }}/>}
  </div>
}

export function Thread({s,c,taskId}) {
  const embedded=!!taskId,Root=embedded?'section':'main'
  const id=c.id, container=useRef(), before=useRef()
  const [members,showMembers]=useState(false)
  const [menu,context]=useState(null),[editing,setEditing]=useState(null),[deleting,remove]=useState(null)
  const [forwarding,forward]=useState(null)
  const [recording,record]=useState(false)
  const [reply,respond]=useState(null), [search,setSearch]=useState(null), [hits,setHits]=useState(null)
  const [waiting,wait]=useState(false), [down,showDown]=useState(false)
  const currentSearch=useRef(null)
  currentSearch.current=search
  const messages=s.messages[id]||[], history='history'+id
  const rows=hits|| (search?messages.filter(m=>lower(m.text||preview(m)).includes(lower(search))):messages)
  const photos=useMemo(()=>rows.flatMap(m=>m.attachments.filter(isPhoto)),[rows])
  const lookup=byId(messages)
  const toEnd=()=>{s.bottom=true;requestAnimationFrame(()=>{const el=container.current;if(el)el.scrollTop=el.scrollHeight})}
  useLayoutEffect(()=>{
    const el=container.current
    const observer=new ResizeObserver(()=>{if(s.bottom && search===null && !before.current) el.scrollTop=el.scrollHeight})
    observer.observe(el)
    observer.observe(el.firstElementChild)
    return ()=>observer.disconnect()
  },[s,id,search])
  useLayoutEffect(()=>{
    const el=container.current
    if (before.current) {el.scrollTop=el.scrollHeight-before.current;before.current=0}
    else if (s.bottom || search!==null) el.scrollTop=el.scrollHeight
  },[messages,search,hits])
  useEffect(()=>{
    if (search!==null) return
    s.bottom=true
    toEnd()
    s.markRead()
  },[id,search])
  async function find() {
    if (!search?.trim()||waiting||s.demo) return
    if (search.trim().length<3) return s.toast('Для поиска по всей истории введите хотя бы три символа')
    if (!c.chatId) return
    wait(true)
    try {
      const data=await s.call('find',{chatId:c.chatId,query:search})
      const files=byId(data.files)
      if (currentSearch.current===search) setHits(arr(data.messages||data).map(m=>message(m,files)).sort((a,b)=>a.id-b.id))
    } catch(e) {s.toast(e)} finally {wait(false)}
  }
  const close=()=>{setSearch(null);setHits(null)}
  const answer=m=>{if(editing||recording)return s.toast('Сначала завершите редактирование или запись');respond(m);close()}
  const startEdit=m=>{
    if(editing||recording)return s.toast('Сначала завершите редактирование или запись')
    const text=m.raw??m.text
    setEditing({m,text,initial:text})
  }
  return <Root className={'thread'+(embedded?' task-thread':'')} aria-label={embedded?'Чат задачи':c.title}>
    <header className="thread-head">
      {search!==null?<><SearchBox focus value={search} onChange={v=>{setSearch(v);setHits(null)}} onSearch={find} placeholder="Найти сообщение"/>
        {waiting?<LoaderCircle className="spin"/>:<IconButton icon={Search} label="Искать в истории" onClick={find}/>}
        <IconButton icon={X} label="Закрыть поиск" onClick={close}/></>:
        <>{!embedded&&(s.fromTask||c.taskId)&&<IconButton label="К задаче" icon={ArrowLeft} onClick={()=>s.openTask(s.fromTask||c.taskId)}/>}
          <button type="button" className="dialog-info" disabled={!c.group} title={c.group?'Участники группы':c.title} onClick={()=>showMembers(true)}>
            <Avatar item={c} size={embedded?32:42} online/><span className="heading"><strong className="ellipsis">{embedded?'Чат задачи':c.title}</strong>
            <small className={'ellipsis '+(s.typing[id]||c.online?'blue':'')}>{status(s,c)}</small></span></button>
          <IconButton label={muteLabel(s,c)} size={20} icon={s.isMuted(c)?BellOff:Bell} onClick={()=>s.toggleMute(c)}/>
          <IconButton label="Поиск по переписке" icon={Search} onClick={()=>setSearch('')}/>
          {embedded&&<IconButton label="Открыть в чатах" icon={Maximize2} size={18} onClick={()=>s.openChat(id,c,taskId)}/>}</>}
    </header>
    {members&&<Members {...{s,c}} close={()=>showMembers(false)}/>}
    {search===null&&<Pins {...{s,c,lookup}}/>}
    <div className="conversation paper">
      <div className="history" ref={container} onScroll={e=>{
        const el=e.currentTarget
        s.bottom=el.scrollHeight-el.scrollTop-el.clientHeight<60
        showDown(!s.bottom)
        if (s.bottom && search===null) s.markRead()
      }}>
        <div className="messages">
          {s.more[id] && search===null&&!s.loading[history]&&<button className="pill" onClick={()=>{
            before.current=container.current.scrollHeight-container.current.scrollTop
            s.history(id,true)
          }}>Ранее</button>}
          {s.loading[history]&&<Busy/>}
          {s.errors[history]&&<ErrorLine error={s.errors[history]} retry={()=>s.history(id)}/>}
          {!rows.length&&!s.loading[history]&&!s.errors[history]&&<div className="date"><span>{search?'Сообщений не найдено':'Начните переписку'}</span></div>}
          {rows.map((m,i)=><Fragment key={m.id}>
            {(!i||day(m.date)!==day(rows[i-1].date)) && <div className="date"><span>{dateTitle(m.date)}</span></div>}
            <Bubble {...{s,c,m,photos,context}} original={lookup[m.reply]} prev={rows[i-1]} next={rows[i+1]} reply={answer} searching={!!search}/>
          </Fragment>)}
          {s.newer?.[id] && <button className="pill" onClick={()=>s.newerPage(id)}>Следующие сообщения</button>}
          {s.errors['newer'+id] && <ErrorLine error={s.errors['newer'+id]}/>}
        </div>
      </div>
      {down&&<IconButton className="go-down" label="К последним сообщениям" icon={ArrowDown} onClick={toEnd}/>}
    </div>
    {menu&&!menu.m.deleted&&<MessageMenu {...{s,menu,remove,forward}} reply={answer} edit={startEdit} close={()=>context(null)}/>}
    {forwarding&&<ForwardMessage {...{s,id}} m={forwarding} close={()=>forward(null)}/>}
    {deleting&&<DeleteMessage {...{s,id}} m={deleting} close={()=>remove(null)} removed={()=>{
      if(editing?.m.id===deleting.id)setEditing(null)
      if(reply?.id===deleting.id)respond(null)
    }}/>}
    <Composer {...{s,c,reply,toEnd,embedded,editing,setEditing,recording,record}} setReply={respond}/>
  </Root>
}
