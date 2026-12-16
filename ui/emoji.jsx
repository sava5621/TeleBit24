import {useEffect,useRef,useState} from 'react'
import {Smile,User,Cat,Apple,Car,Trophy,Lightbulb,Heart,Flag,Clock,Hand} from 'lucide-react'
import data from '../out/emojis.json'

const categories=[
 ['recent','Недавние',Clock],['Smileys & Emotion','Смайлики',Smile],['People & Body','Люди и жесты',User],
 ['Animals & Nature','Животные и природа',Cat],['Food & Drink','Еда и напитки',Apple],
 ['Travel & Places','Путешествия',Car],['Activities','Занятия',Trophy],['Objects','Предметы',Lightbulb],
 ['Symbols','Символы',Heart],['Flags','Флаги',Flag]
]
const clean=s=>s.replaceAll('\uFE0F','')
const tiles=new Map(),entries=new Map()
for(const item of data)for(const e of [item,...item[6]]){
  tiles.set(clean(e[0]),e)
  entries.set(e[0],item)
}
export function Glyph({value}){
  const tile=tiles.get(clean(value))
  if(!tile)return value
  const [,x,y]=tile
  return <span className="glyph" style={{backgroundPosition:(-x*34-1)/32+'em '+(-y*34-1)/32+'em'}}>{value}</span>
}
const segments=new Intl.Segmenter('ru',{granularity:'grapheme'})
export function richEmoji(text){
  if(!/[\p{Extended_Pictographic}\p{Regional_Indicator}\u20E3]/u.test(text))return text
  const out=[]
  let start=0
  for(const {segment,index} of segments.segment(text)){
    if(segment.length===1&&segment.codePointAt(0)<0x2000||!tiles.has(clean(segment)))continue
    if(index>start)out.push(text.slice(start,index))
    out.push(<Glyph key={index} value={segment}/>)
    start=index+segment.length
  }
  return [...out,text.slice(start)]
}
const norm=value=>value.toLowerCase().replaceAll('ё','е')
export function EmojiPicker({s,onPick,close}){
  const [query,filter]=useState(''),[group,choose]=useState(1),[tone,tint]=useState(0)
  const [variants,expand]=useState('')
  const grid=useRef()
  const q=norm(query.trim())
  const recent=s.recentEmoji||[]
  const list=q?data.filter(row=>norm([row[0],row[4],row[5]].join(' ')).includes(q)):
    group?data.filter(row=>row[3]===categories[group][0]||group===2&&row[3]==='Component'):recent.map(x=>entries.get(x))
  useEffect(()=>{grid.current.scrollTop=0;expand('')},[q,group])
  const pick=value=>{
    s.recentEmoji=[value,...recent.filter(v=>v!==value)].slice(0,40)
    expand('')
    onPick(value)
  }
  useEffect(()=>{
    const key=e=>{if(e.key==='Escape'){e.preventDefault();close()}}
    document.addEventListener('keydown',key)
    return ()=>document.removeEventListener('keydown',key)
  },[])
  return <div className="emoji-panel">
    <div className="emoji-search"><input type="search" autoFocus placeholder="Найти эмодзи" aria-label="Найти эмодзи" value={query} onChange={e=>filter(e.target.value)}/>
      <button title="Оттенок кожи" aria-label="Сменить оттенок кожи" onClick={()=>tint((tone+1)%6)}><Glyph value={['👋','👋🏻','👋🏼','👋🏽','👋🏾','👋🏿'][tone]}/></button>
    </div>
    <div className="emoji-tabs">{categories.map(([id,label,Icon],i)=><button key={id} title={label} aria-label={label} aria-pressed={!q&&i===group}
      onClick={()=>{choose(i);filter('')}}><Icon size={17}/></button>)}</div>
    {variants&&<div className="emoji-scroll variants">{[entries.get(variants),...entries.get(variants)[6]].map(([value])=>
      <button key={value} title={value} onClick={()=>pick(value)}><Glyph value={value}/></button>)}</div>}
    <div className="emoji-scroll" ref={grid}>{list.map(([base,,,,label,,skins],i)=>{
      const value=!group&&!q?recent[i]:skins[tone-1]?.[0]||base
      return <button key={value} title={label+(skins.length?' · Варианты правой кнопкой':'')} aria-label={label}
        onContextMenu={e=>{e.preventDefault();expand(skins.length&&variants!==base?base:'')}}
        onClick={()=>pick(value)}><Glyph value={value}/></button>
    })}</div>
    {!list.length&&<p className="empty">{q?'Ничего не найдено':'Здесь появятся выбранные эмодзи'}</p>}
  </div>
}
