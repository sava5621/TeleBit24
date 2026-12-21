import React,{useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowRight,Bell,BellOff,CircleCheckBig,Globe,LoaderCircle,LogOut,Menu,MessagesSquare,Moon,Power,RefreshCw,Sun,WifiOff,X} from 'lucide-react'
import {Avatar,ErrorLine,IconButton,Modal} from './common'
import {Chats,Thread} from './chat'
import {Tasks,TaskView} from './tasks'
import {TaskBoard} from './board'
import './workspace.css'
import {Notices} from './extras'
import './details.css'
import './conversation.css'
import {Workspace} from './store.mjs'
import {DownloadNotices} from './downloads'

const api=window.telebit24
if(api.windows)document.documentElement.classList.add('windows')
const night=window.matchMedia('(prefers-color-scheme: dark)')
function watchTheme(onChange) {
  night.addEventListener('change',onChange)
  return ()=>night.removeEventListener('change',onChange)
}
function ThemeToggle({compact=false,onError}) {
  const dark=useSyncExternalStore(watchTheme,()=>night.matches)
  const toggle=()=>api.call('theme',{dark:!dark}).catch(()=>onError('Не удалось сохранить тему. Проверьте доступ к настройкам приложения.'))
  if (compact) return <IconButton className="theme-toggle" label={dark?'Включить светлую тему':'Включить тёмную тему'}
    icon={dark?Sun:Moon} size={21} onClick={toggle}/>
  return <button role="switch" aria-checked={dark} type="button" onClick={toggle}>
    <Moon aria-hidden="true"/>Тёмная тема<span className="theme-switch" aria-hidden="true"/>
  </button>
}
function Login({host,setHost,busy,error,connect,enter,warn}) {
  return <main className="welcome paper">
    <form className="login" onSubmit={e=>{e.preventDefault();connect(host)}}>
      <ThemeToggle compact onError={warn}/>
      <h1 className="brand">TeleBit24</h1>
      <p>Чаты и задачи Битрикс24</p>
      {busy?<div className="pending">
        <LoaderCircle size={30} className="spin"/>
        <strong>Вход в Битрикс24</strong>
        <span className="ellipsis">{host}</span>
        <button type="button" className="text-button" onClick={()=>connect(null)}>Отменить</button>
      </div>:<>
        <label htmlFor="host">Адрес портала</label>
        <div className="host"><Globe size={20}/><input id="host" autoFocus autoComplete="url" spellCheck="false" placeholder="company.bitrix24.ru"
          value={host} onChange={e=>setHost(e.target.value)}/></div>
        {error&&<ErrorLine error={error}/>}
        <button disabled={!host.trim()} className="primary">Войти в Битрикс24 <ArrowRight size={19}/></button>
        <button className="text-button" type="button" onClick={()=>enter(null,true)}>Открыть деморежим</button>
      </>}
    </form>
  </main>
}
function UpdatePanel({state,close}){
  const [confirm,ask]=useState(false),[error,warn]=useState('')
  const {phase,current,version,progress,size,auto}=state
  const run=(name,args)=>{warn('');api.call(name,args).catch(e=>warn(e.message))}
  const busy=phase==='checking'||phase==='downloading'
  return <Modal title="Обновления TeleBit24" close={close} className="updates-panel">
    <div className="updates-body">
      <img width="64" height="64" src="mark.png" alt=""/>
      <strong>TeleBit24 {current}</strong>
      <p role="status">{phase==='latest'?'Установлена последняя версия':phase==='checking'?'Проверяем GitHub Releases…':
        phase==='downloading'?'Загрузка · '+progress+'%':phase==='available'?'Доступна версия '+version+' · '+Math.ceil(size/1048576)+' МБ':'Обновления из GitHub Releases'}</p>
      {phase==='downloading'&&<progress value={progress} max="100"/>}
      {(state.error||error)&&<p className="red" role="alert">{error||state.error}</p>}
      {phase==='available'?(confirm?<><p>Сохраните черновики. После загрузки приложение закроется и запустит установщик.</p>
        <button className="primary" onClick={()=>{ask(false);run('updateInstall')}}>Скачать и установить</button></>:
        <button className="primary" onClick={()=>ask(true)}>Обновить TeleBit24</button>):
        <button className="primary" disabled={busy} onClick={()=>run('updateCheck')}>Проверить обновления</button>}
      <button role="switch" aria-checked={auto} onClick={()=>run('updateAuto',{value:!auto})}>Проверять раз в сутки<span className="theme-switch"/></button>
    </div>
  </Modal>
}
function Shell({s,notify,leave,connect,updates,viewUpdates}) {
  const count=Object.values(s.chats).reduce((sum,c)=>sum+c.counter,0)
  useEffect(()=>{
    document.title=(count?'('+count+') ':'')+'TeleBit24'+(s.demo?' · Деморежим':'')
    s.call('badge',{count}).catch(()=>{})
  },[count,s])
  useEffect(()=>{
    const focus=()=>s.markRead()
    const keys=e=>{
      if (document.querySelector('dialog[open]')) return
      if(e.key==='Escape') s.change({menu:false})
      if(e.ctrlKey&&e.key==='1') s.sectionTo('chat')
      if(e.ctrlKey&&e.key==='2') s.sectionTo('task')
      if(e.ctrlKey&&e.key==='3') s.sectionTo('notices')
      if(e.ctrlKey&&e.key.toLowerCase()==='k') {e.preventDefault();document.querySelector('aside input')?.focus()}
    }
    window.addEventListener('focus',focus)
    window.addEventListener('keydown',keys)
    return ()=>{window.removeEventListener('focus',focus);window.removeEventListener('keydown',keys)}
  },[s])
  const chatting=s.section==='chat'
  const toggleMenu=()=>s.change({menu:!s.menu})
  const blocked=s.connection==='blocked'||s.connection==='expired'
  return <div className="shell">
    <nav>
      <IconButton icon={Menu} label="Меню" className={'menu-toggle'+(updates.phase==='available'?' has-update':'')} onClick={toggleMenu}/>
      <button aria-label="Чаты" aria-pressed={chatting} title="Чаты (Ctrl+1)" onClick={()=>s.sectionTo('chat')}><MessagesSquare size={27}/><span>Чаты</span>{count>0&&<b className="counter">{count>99?'99+':count}</b>}</button>
      <button aria-pressed={s.section==='task'} title="Задачи (Ctrl+2)" onClick={()=>s.sectionTo('task')}><CircleCheckBig size={27}/><span>Задачи</span></button>
      <button className="nav-notices" aria-label="Уведомления" aria-pressed={s.section==='notices'} title="Уведомления (Ctrl+3)" onClick={()=>s.sectionTo('notices')}><Bell size={25}/><span>Уведомления</span>{s.newNotices.size>0&&<b className="counter">{s.newNotices.size}</b>}</button>
      <div className="grow"/>
      {s.demo&&<button className="demo" title="Выйти из деморежима" onClick={leave}>Демо</button>}
      <button className="profile" title={s.me.name} onClick={toggleMenu}><Avatar item={s.me} size={41}/></button>
    </nav>
    <div className="work">
      {!['online','demo'].includes(s.connection) && <div role="status" className={'connection '+(blocked?'blocked':'')}>
        {blocked?<WifiOff size={17}/>:<LoaderCircle className="spin" size={16}/>}
        {s.detail|| (s.connection==='connecting'?'Подключение…':'Восстанавливаем соединение…')}
        {s.connection!=='expired' &&<button onClick={()=>s.call('reconnect')}>Повторить</button>}
        {blocked && <button onClick={()=>connect(s.host)}>Войти заново</button>}
      </div>}
      <div className="panes">
        {s.section==='notices'?<Notices s={s}/>:!chatting&&s.board?<TaskBoard s={s}/>:<>
        {chatting?<Chats s={s}/>:<Tasks s={s}/>}
        {chatting?s.chats[s.dialog]?<Thread s={s} c={s.chats[s.dialog]} key={s.dialog}/>:
          <main className="paper placeholder"><span className="pill">Выберите чат, чтобы начать общение</span></main>:<TaskView s={s}/>}</>}
      </div>
    </div>
    {s.menu && <div className="veil" onMouseDown={e=>{if(e.target===e.currentTarget) toggleMenu()}}>
      <div className="drawer">
        <div className="account"><IconButton label="Закрыть" icon={X} onClick={toggleMenu}/>
          <Avatar size={64} item={s.me}/><strong>{s.me.name}</strong><span>{s.host}</span>
          {!s.demo&&<small>{s.connection==='online'?'WebSocket подключён':'Нет соединения с WebSocket'}</small>}
        </div>
        <ThemeToggle onError={message=>s.toast(message)}/>
        <button role="switch" aria-checked={s.autoLinks} onClick={()=>s.toggleAutoLinks()}
          title="Автоматически передавать публичные ссылки из видимых сообщений в OpenUnfurl">
          <Globe aria-hidden="true"/>Автопросмотр ссылок<span className="theme-switch" aria-hidden="true"/>
        </button>
        <button onClick={viewUpdates}><RefreshCw/>{updates.phase==='available'?'Доступно обновление':'Обновления'} <small>{updates.version||updates.current}</small></button>
        {!s.demo && <button onClick={()=>api.call('preference',{value:!notify})}>{notify?<BellOff/>:<Bell/>}{notify?'Отключить уведомления':'Включить уведомления'}</button>}
        {!s.demo && <button onClick={()=>{s.call('reconnect');toggleMenu()}}><RefreshCw/>Переподключиться</button>}
        <button onClick={leave}><LogOut/>{s.demo?'Выйти из деморежима':'Выйти из аккаунта'}</button>
        <div className="grow"/><button onClick={()=>api.call('quit')}><Power/>Закрыть приложение</button>
      </div>
    </div>}
    {s.notice&&<button role="alert" className="toast" onClick={()=>s.change({notice:''})}>{s.notice}<X size={15}/></button>}
    {!!s.downloads?.length&&<DownloadNotices s={s}/>}
  </div>
}
function App() {
  const [updates,update]=useState({}),[panel,show]=useState(false)
  const [host,setHost]=useState('')
  const [busy,wait]=useState(false)
  const [error,warn]=useState('')
  const [notify,bell]=useState(true)
  const [,paint]=useState(0)
  const render=()=>paint(i=>i+1)
  const active=useRef(null)
  const reset=()=>{
    active.current?.dispose()
    active.current=null
    document.title='TeleBit24'
    render()
  }
  async function connect(value,restore=false) {
    warn('')
    if (value===null) {await api.call('cancel');wait(false);return}
    reset()
    setHost(value)
    wait(true)
    try {await api.call('login',{host:value,restore})}
    catch(e){warn(e.message);wait(false)}
  }
  function enter(event,demo=false) {
    reset()
    wait(false)
    active.current=demo?Workspace.demo(render):new Workspace(api,event.user,event.host,render)
    active.current.start()
  }
  async function leave() {
    const demo=active.current.demo
    if(!demo){
      try{localStorage.removeItem(active.current.settingsKey);localStorage.removeItem(active.current.settingsKey+':patterns')}catch{}
      setHost('')
    }
    reset()
    warn('')
    if (!demo) {
      wait(true)
      try {await api.call('logout')} catch {warn('Не удалось очистить сеанс. Закройте приложение.')}
      wait(false)
    }
  }
  useEffect(()=>{
    const stop=api.listen(event=>{
      switch(event.type) {
        case 'updates': update(event.state);break
        case 'cancel': wait(false);warn(event.message||'');break
        case 'ready': enter(event);break
        case 'notify': bell(event.value);break
        case 'expired': active.current?.change({connection:'expired',detail:'Сессия истекла.'}); break
        default: active.current?.handle(event)
      }
    })
    api.call('updateState').then(update).catch(()=>{})
    api.call('init').then(p=>{bell(p.notify);setHost(p.host);if(p.user) enter(p);else if(p.host) connect(p.host,true)}).catch(e=>warn(e.message))
    return stop
  },[])
  const viewUpdates=()=>show(true)
  return <>{api.windows&&<div className="window-caption"><img src="mark.png" alt=""/>TeleBit24{active.current?.demo?' · Деморежим':''}</div>}
    {active.current?<Shell s={active.current} {...{notify,leave,connect,updates,viewUpdates}}/>:
    <><Login {...{host,setHost,busy,error,connect,enter,warn}}/>
      <button className="login-version" onClick={viewUpdates}>TeleBit24 {updates.current} · {updates.phase==='available'?'Доступно обновление':'Обновления'}</button></>}
    {panel&&<UpdatePanel state={updates} close={()=>show(false)}/>}</>
}
createRoot(document.getElementById('root')).render(<App/>)
