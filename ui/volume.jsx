import {useEffect,useId,useLayoutEffect,useRef,useSyncExternalStore} from 'react'
import {Volume1,Volume2,VolumeX} from 'lucide-react'
import {IconButton} from './common'
import './volume.css'

const key='telebit24:voice-volume'
let volume=100,previous=100
try{
  const saved=Number(localStorage.getItem(key)??100)
  if(Number.isInteger(saved)&&saved>=0&&saved<=100)volume=saved
}catch{}
const listeners=new Set()
function subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)}
function adjust(value){
  if(volume)previous=volume
  volume=value
  try{localStorage.setItem(key,String(value))}catch{}
  for(const notify of listeners)notify()
}
export function VoiceVolume({audio}){
  const level=useSyncExternalStore(subscribe,()=>volume)
  const id=useId(),popup=useRef(),trigger=useRef()
  useLayoutEffect(()=>{if(audio.current)audio.current.volume=level/100},[audio,level])
  const Icon=level===0?VolumeX:level<=50?Volume1:Volume2
  useEffect(()=>{
    const panel=popup.current
    function position(){
      if(!panel.matches(':popover-open'))return
      const rect=trigger.current.getBoundingClientRect()
      if(rect.top<34||rect.bottom>innerHeight)return panel.hidePopover()
      panel.style.top=(rect.top>98?rect.top-panel.offsetHeight-6:rect.bottom+6)+'px'
      panel.style.left=Math.max(8,Math.min(innerWidth-panel.offsetWidth-8,rect.right-panel.offsetWidth/2-14))+'px'
    }
    function detach(){
      window.removeEventListener('resize',position)
      document.removeEventListener('scroll',position,true)
    }
    function onToggle(){
      if(!panel.matches(':popover-open'))return detach()
      position()
      panel.querySelector('input').focus({preventScroll:true})
      window.addEventListener('resize',position)
      document.addEventListener('scroll',position,true)
    }
    panel.addEventListener('toggle',onToggle)
    return ()=>{
      panel.removeEventListener('toggle',onToggle)
      detach()
    }
  },[])
  return <>
    <button ref={trigger} className="voice-level" aria-label="Громкость голосовых" title={'Громкость · '+level+'%'} popoverTarget={id}>
      <Icon size={18}/>
    </button>
    <div popover="auto" id={id} className="voice-volume" ref={popup} onDoubleClick={e=>e.stopPropagation()}
      onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();e.preventDefault();popup.current.hidePopover();trigger.current.focus({preventScroll:true})}}}>
      <IconButton label={level?'Выключить звук':'Включить звук'} size={18} icon={Icon} onClick={()=>adjust(level?0:previous)}/>
      <input type="range" min="0" max="100" step="1" value={level} aria-label="Громкость голосовых сообщений" aria-valuetext={level+'%'}
        style={{'--level':level+'%'}} onChange={e=>adjust(+e.target.value)}/>
      <span>{level}%</span>
    </div>
  </>
}
