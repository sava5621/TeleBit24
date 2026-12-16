import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {ArrowRight,Clipboard,Copy,Scissors,Undo2,Redo2,TextSelect,SpellCheck} from 'lucide-react'
import {wordAt} from './proofread.mjs'
import './draft.css'

let worker,serial=0
function useGrammar(text){
  const [result,set]=useState(null)
  useEffect(()=>{
    if(!/[а-яё]{3}|[а-яё]\s+[а-яё]/i.test(text)||text.length>20000)return
    const id=++serial
    function receive({data}){
      if(data.id===id)set({text,marks:data.marks})
    }
    const timer=setTimeout(()=>{
      worker??=new Worker('./grammar-worker.js')
      worker.addEventListener('message',receive)
      worker.postMessage({id,text})
    },180)
    return ()=>{clearTimeout(timer);worker?.removeEventListener('message',receive)}
  },[text])
  return result?.text===text?result.marks:[]
}

function Underlines({area,text,marks}){
  const ref=useRef()
  useLayoutEffect(()=>{
    const input=area.current,layer=ref.current
    const align=()=>{
      layer.style.width=input.clientWidth+'px'
      layer.scrollTop=input.scrollTop
      layer.scrollLeft=input.scrollLeft
    }
    align()
    const size=new ResizeObserver(align)
    size.observe(input)
    input.addEventListener('scroll',align)
    return ()=>{size.disconnect();input.removeEventListener('scroll',align)}
  },[area,marks])
  const content=[]
  let index=0
  for(const mark of marks){
    content.push(text.slice(index,mark.start),<span key={mark.start} className={mark.spelling?'spelling':''}>{mark.word}</span>)
    index=mark.end
  }
  return <div ref={ref} aria-hidden="true" className="draft-marks">{content}{text.slice(index)}{'\u200b'}</div>
}

const commands=[
  ['undo','Отменить','Z',Undo2],['redo','Повторить','Y',Redo2],
  ['cut','Вырезать','X',Scissors],['copy','Копировать','C',Copy],
  ['paste','Вставить','V',Clipboard],['selectAll','Выделить всё','A',TextSelect]
]
function DraftMenu({area,menu,marks,close,edit}){
  const ref=useRef()
  const {x,y,text,offset,flags,from,to}=menu
  const mark=marks.find(m=>offset>=m.start&&offset<=m.end)
  const target=mark||wordAt(text,offset,menu.word)
  const spelling=target&&target.word===menu.word?menu.suggestions:[]
  const fixes=mark?.fixes||[]
  const suggestions=[...new Set(mark?.spelling?[...spelling,...fixes]:[...fixes,...spelling])].slice(0,5)
  function returnToDraft(){
    const input=area.current
    if(!input||input.readOnly||input.value!==text)return
    input.focus({preventScroll:true})
    input.setSelectionRange(from,to)
    return input
  }
  function replace(fix){
    const input=returnToDraft()
    close()
    if(!input||text.slice(target.start,target.end)!==target.word)return
    input.setSelectionRange(target.start,target.end)
    // Chromium records this as one edit, so Ctrl+Z also restores the original caret.
    if(!document.execCommand('insertText',false,fix)){
      input.setRangeText(fix,target.start,target.end,'end')
      edit(input.value)
    }
  }
  function run(command){
    const input=returnToDraft()
    close()
    if(input)window.telebit24.call('editDraft',{command})
  }
  useLayoutEffect(()=>{
    const el=ref.current
    const above=y-el.offsetHeight-6
    el.style.left=Math.max(8,Math.min(x-12,innerWidth-el.offsetWidth-8))+'px'
    el.style.top=Math.max(40,above>40?above:Math.min(y+6,innerHeight-el.offsetHeight-8))+'px'
  },[x,y,mark,menu])
  useEffect(()=>{
    function outside(e){if(!ref.current?.contains(e.target))close()}
    function key(e){
      if(e.key==='Escape'){
        e.preventDefault();e.stopPropagation()
        returnToDraft();close()
      }else if(['ArrowUp','ArrowDown','Enter'].includes(e.key)){
        e.preventDefault();e.stopPropagation()
        const buttons=Array.from(ref.current.querySelectorAll('button:not(:disabled)'))
        const i=buttons.indexOf(document.activeElement)
        if(e.key==='Enter'){
          const button=i>=0?buttons[i]:ref.current.querySelector('.draft-fixes button')
          button?.click()
          return
        }
        const next=e.key==='ArrowDown'?i+1:i<0?buttons.length-1:i-1
        buttons[(next+buttons.length)%buttons.length]?.focus()
      }else if(!['Control','Alt','Shift','Meta'].includes(e.key))close()
    }
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('keydown',key,true)
    window.addEventListener('blur',close)
    window.addEventListener('resize',close)
    return ()=>{
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('keydown',key,true)
      window.removeEventListener('blur',close)
      window.removeEventListener('resize',close)
    }
  },[menu,close])
  return createPortal(<div className="chat-popup draft-menu" role="menu" aria-label="Правка сообщения" ref={ref}
    onMouseDown={e=>e.preventDefault()} onContextMenu={e=>e.preventDefault()}>
    {target&&<div className="draft-fixes">
      <div className="draft-hint"><SpellCheck/><span className="ellipsis">{mark?.reason||'Правописание'} · {target.word}</span></div>
      {suggestions.map(fix=><button type="button" className="blue" role="menuitem" onClick={()=>replace(fix)} key={fix}>
        <ArrowRight/><span className="ellipsis">{fix}</span></button>)}
      {!suggestions.length&&<div className="draft-hint">Нет вариантов замены</div>}
    </div>}
    {commands.map(([cmd,label,shortcut,Icon])=>{
      const enabled=flags['can'+cmd[0].toUpperCase()+cmd.slice(1)]
      if(!enabled&&['undo','redo','copy','cut'].includes(cmd))return null
      return <button role="menuitem" type="button" disabled={enabled===false} key={cmd} onClick={()=>run(cmd)}>
        <Icon/>{label}<kbd>Ctrl+{shortcut}</kbd></button>
    })}
  </div>,document.body)
}

export function DraftField({area,text,edit,children}){
  const [menu,show]=useState(null)
  const marks=useGrammar(text)
  useEffect(()=>window.telebit24.onDraftMenu(detail=>{
    const el=area.current
    if(!el||el.readOnly||document.elementFromPoint(detail.x,detail.y)!==el)return
    const pos=document.caretPositionFromPoint(detail.x,detail.y)
    const offset=pos?.offsetNode===el?pos.offset:el.selectionStart
    show({...detail,offset,text:el.value,from:el.selectionStart,to:el.selectionEnd})
  }),[area])
  return <div className="draft-field">
    {children}
    {!!marks.length&&<Underlines {...{marks,text,area}}/>}
    {menu&&menu.text===text&&<DraftMenu {...{area,edit,menu,marks}} close={()=>show(null)}/>}
  </div>
}
