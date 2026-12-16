import {finished} from './model.mjs'
export function lane(t,now=Date.now()){
  if(finished(t))return 'done'
  if(t.deadline>0&&t.deadline<now)return 'late'
  return ({3:'doing',4:'review',6:'later'})[t.status]||'active'
}
export const lanes=[
  ['active','Активные','#498ece'],['doing','В работе','#397ce0'],['late','Просрочены','#de6060'],
  ['review','На проверке','#ce9324'],['later','Отложены','#9975ce'],['done','Готово','#359568']
]
export const actionNames={start:'Начать работу',pause:'Приостановить',approve:'Принять работу',disapprove:'Вернуть на доработку',
  complete:'Завершить',renew:'Возобновить',defer:'Отложить'}
export function needsReview(t,me){
  return t.control&&(!t.creator||t.creator!==t.owner&&t.creator!==me)
}
function possible(t,me){
  if(finished(t))return {active:'renew'}
  if(t.status===4)return {active:'disapprove',done:'approve'}
  if(t.status===6)return {doing:'start'}
  return {...t.status===3?{active:'pause'}:{doing:'start'},later:'defer',[needsReview(t,me)?'review':'done']:'complete'}
}
export function transitions(t,me){
  return Object.fromEntries(Object.entries(possible(t,me)).filter(([,key])=>{
    const value=t.action?.[key]??t.action?.[key.toUpperCase()]
    return ![false,0,'0','N'].includes(value)
  }))
}
