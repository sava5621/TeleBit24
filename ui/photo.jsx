import {useEffect,useRef,useState} from 'react'
import {Check,Copy,LoaderCircle,Scan,ZoomIn,ZoomOut} from 'lucide-react'
import {IconButton} from './common'
import {bounded,magnify} from './photo.mjs'

// Normalize all browser-supported formats to a lossless still image for the system clipboard.
async function copyPhoto(blob){
  const bitmap=await createImageBitmap(blob).catch(()=>{throw Error('Не удалось прочитать изображение')})
  let canvas
  try{
    if(bitmap.width*bitmap.height>64_000_000)throw Error('Слишком большое изображение')
    canvas=new OffscreenCanvas(bitmap.width,bitmap.height)
    canvas.getContext('2d').drawImage(bitmap,0,0)
  }finally{bitmap.close()}
  const png=await canvas.convertToBlob({type:'image/png'})
  if(png.size>96*1024*1024)throw Error('Слишком большое изображение')
  await window.telebit24.call('copyImage',{bytes:new Uint8Array(await png.arrayBuffer())})
}
export function CopyPhotoButton({original,compact=false,disabled=false,onError}){
  const [status,set]=useState('')
  useEffect(()=>{
    if(!status||status==='busy')return
    const timer=setTimeout(()=>set(''),status==='done'?1700:3500)
    return ()=>clearTimeout(timer)
  },[status])
  const busy=status==='busy',done=status==='done'
  const message=done?'Изображение скопировано':busy?'':status
  async function copy(){
    set('busy')
    try{
      await copyPhoto(await original())
      set('done')
    }catch(e){
      const reason=e.name==='Error'&&e.message||'Не удалось скопировать изображение'
      set(reason)
      onError?.(reason)
    }
  }
  return <>
    <IconButton label="Скопировать изображение" title={message||'Скопировать изображение'}
      icon={busy?LoaderCircle:done?Check:Copy} size={compact?17:22}
      className={'copy-photo'+(compact?' save-media':'')+(busy?' copying':'')+(done?' copied':'')}
      disabled={disabled||busy} aria-busy={busy} onClick={copy}/>
    {!compact&&<span className="photo-copy-notice" role="status">{message}</span>}
  </>
}

const fit={scale:1,x:0,y:0}
export function PhotoViewport({url,name,fail}){
  const ref=useRef(),image=useRef(),drag=useRef(),current=useRef(fit)
  const [view,set]=useState(fit),[held,hold]=useState(false)
  const box=()=>({w:ref.current.clientWidth,h:ref.current.clientHeight,iw:image.current.offsetWidth,ih:image.current.offsetHeight})
  const move=value=>{current.current=value;set(value)}
  const zoom=(level,event)=>{
    const b=ref.current.getBoundingClientRect()
    move(magnify(current.current,box(),level,event?event.clientX-b.left-b.width/2:0,event?event.clientY-b.top-b.height/2:0))
  }
  useEffect(()=>{
    const el=ref.current
    const resize=new ResizeObserver(()=>move(bounded(current.current,box())))
    resize.observe(el)
    resize.observe(image.current)
    const wheel=e=>{
      e.preventDefault()
      if(!drag.current)zoom(current.current.scale*Math.exp(-Math.max(-180,Math.min(180,e.deltaY*(e.deltaMode?18:1)))*.0028),e)
    }
    const keys=e=>{
      if(e.key==='+'||e.key==='=')zoom(current.current.scale*1.35)
      else if(e.key==='-')zoom(current.current.scale/1.35)
      else if(e.key==='0')move(fit)
      else return
      e.preventDefault()
    }
    el.addEventListener('wheel',wheel,{passive:false})
    window.addEventListener('keydown',keys)
    return ()=>{resize.disconnect();el.removeEventListener('wheel',wheel);window.removeEventListener('keydown',keys)}
  },[])
  function start(e){
    if(e.button!==0||!e.isPrimary)return
    e.preventDefault()
    if(current.current.scale===1)return
    ref.current.setPointerCapture(e.pointerId)
    drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,view:current.current}
    hold(true)
  }
  function pan(e){
    const d=drag.current
    if(!d||d.id!==e.pointerId)return
    move(bounded({...d.view,x:d.view.x+e.clientX-d.x,y:d.view.y+e.clientY-d.y},box()))
  }
  function stop(){drag.current=null;hold(false)}
  return <div className="photo-stage">
    <div ref={ref} className={'image-view'+(view.scale>1?' zoom':'')+(held?' dragging':'')}
      onPointerDown={start} onPointerMove={pan} onPointerCancel={stop} onLostPointerCapture={stop} onPointerUp={stop}
      onDoubleClick={e=>view.scale>1?move(fit):zoom(2.5,e)}>
      <img ref={image} alt={name} src={url} draggable={false} onError={()=>fail('Не удалось показать изображение')}
        style={{transform:'translate3d('+view.x+'px,'+view.y+'px,0) scale('+view.scale+')'}}/>
    </div>
    <div className="photo-zoom">
      <IconButton label="Уменьшить" size={18} icon={ZoomOut} disabled={view.scale<=1} onClick={()=>zoom(view.scale/1.35)}/>
      <button title="Вернуть исходный масштаб" onClick={()=>move(fit)}>{Math.round(view.scale*100)}%</button>
      <IconButton label="Увеличить" size={18} icon={ZoomIn} disabled={view.scale>=12} onClick={()=>zoom(view.scale*1.35)}/>
      <IconButton label="Вписать" size={17} icon={Scan} onClick={()=>move(fit)}/>
    </div>
  </div>
}
