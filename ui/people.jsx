import {useState} from 'react'
import {Plus,Users,X} from 'lucide-react'
import {Avatar,PersonRow,SearchBox,Modal,ErrorLine,usePeople} from './common'

export function PickPeople({s,label,ids,change,exclude=[],single=false,open=false}){
  const [active,toggle]=useState(open),[q,query]=useState('')
  const remote=usePeople(s,active?q:'')
  const known={...s.users,...Object.fromEntries(remote.map(u=>[u.id,u]))}
  const list=Object.values(known).filter(p=>!exclude.includes(p.id)&&p.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0,24)
  function pick(p){
    s.users[p.id]=p
    change(single?[p.id]:ids.includes(p.id)?ids.filter(id=>id!==p.id):[...ids,p.id])
    query('')
    if(single)toggle(false)
  }
  return <div className="people-picker">
    <div className="people-selection">
      {ids.map(id=>{
        const u=s.users[id]||{id,name:'Участник '+id}
        return <button type="button" className="chosen-user" key={id} onClick={()=>single?toggle(!active):pick(u)}
          aria-label={single?label+' · '+u.name:'Убрать '+u.name}>
          <Avatar size={24} item={u}/><span className="ellipsis">{u.name}</span>{!single&&<X size={14}/>}
        </button>
      })}
      <button type="button" className="pick-add" aria-expanded={active} onClick={()=>toggle(!active)}>
        {active?<X size={16}/>:<Plus size={16}/>}{active?'Скрыть':label}
      </button>
    </div>
    {active&&<div className="people-list" onKeyDown={e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')e.preventDefault()}}>
      <SearchBox placeholder="Имя коллеги" value={q} onChange={query}/>
      <div>{list.map(u=><PersonRow key={u.id} user={u} checked={ids.includes(u.id)} pick={pick}/>)}
        {!list.length&&<p className="empty">Введите имя коллеги для поиска</p>}</div>
    </div>}
  </div>
}
export function NewGroup({s,close,created}){
  const [title,name]=useState(''),[users,choose]=useState([]),[busy,wait]=useState(false),[error,warn]=useState('')
  async function submit(){
    if(!title.trim()||!users.length||busy)return
    wait(true)
    try{
      const chatId=await s.call('createGroup',{title:title.trim(),users})
      const id='chat'+chatId
      s.openChat(id,{id,chatId,group:true,title:title.trim(),count:users.length+1,counter:0})
      created()
    }catch(e){warn(e.message);wait(false)}
  }
  return <Modal title="Новая группа" close={()=>{if(!busy)close()}} className="make-group">
    <div className="group-fields">
      <input className="folder-name" aria-label="Название группы" placeholder="Название группы" maxLength={128} value={title} autoFocus onChange={e=>name(e.target.value)}/>
      <PickPeople s={s} ids={users} change={choose} exclude={[s.me.id]} label="Добавить участников" open/>
      <p className="muted">Закрытая группа · {users.length+1} чел. вместе с вами</p>
      {error&&<ErrorLine error={error}/>}
      <button className="primary" disabled={busy||!users.length||!title.trim()} onClick={submit}><Users size={18}/>{busy?'Создаём…':'Создать группу'}</button>
    </div>
  </Modal>
}
