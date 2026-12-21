import {useEffect,useLayoutEffect,useState} from 'react'
import {createPortal} from 'react-dom'
import {CircleAlert,FolderCheck,X} from 'lucide-react'
import {IconButton} from './common'
import {fileUrl} from './features.mjs'

export async function saveFile(s,file){
  let entry
  try{
    const url=fileUrl(file)||file.urlPreview||file.url_preview
    if(!url&&!file.taskFile&&!s.demo)throw Error('Нет ссылки для скачивания')
    entry=await s.call('download',{url,taskFile:file.taskFile,name:file.name,...(s.demo&&{blob:file.blob})})
  }catch(e){entry={id:crypto.randomUUID(),error:e.message,name:file.name}}
  if(entry)s.change({downloads:[...(s.downloads||[]).slice(-2),entry]})
}

function DownloadNotice({s,entry}){
  const [hover,hold]=useState(false),[focus,focusWithin]=useState(false)
  const [error,warn]=useState(entry.error)
  function close(){s.change({downloads:s.downloads.filter(item=>item.id!==entry.id)})}
  useEffect(()=>{
    if(hover||focus)return
    const timer=setTimeout(close,6500)
    return ()=>clearTimeout(timer)
  },[entry,hover,focus,error])
  async function reveal(){
    try{await s.call('revealDownload',{id:entry.id});close()}
    catch(e){warn(e.message)}
  }
  return <div className="download-notice" onPointerEnter={()=>hold(true)} onPointerLeave={()=>hold(false)}
    onFocus={()=>focusWithin(true)} onBlur={()=>focusWithin(false)}>
    <button className="download-target" disabled={!!error} onClick={reveal}
      title={error||'Показать в папке «Загрузки\\Битрикс»'} aria-label={error||'Показать в папке: '+entry.name}>
      {error?<CircleAlert size={23} className="red"/>:<FolderCheck size={25} className="blue"/>}
      <span><strong>{error||'Файл скачан'}</strong><small className="ellipsis" dir="auto">{entry.name}</small></span>
    </button>
    <IconButton label="Скрыть уведомление" icon={X} size={16} onClick={close}/>
  </div>
}

export function DownloadNotices({s}){
  // A native modal makes everything outside it inert, including a fixed-position toast.
  const [target,setTarget]=useState(document.body)
  useLayoutEffect(()=>{
    const sync=()=>setTarget([...document.querySelectorAll('dialog:modal')].at(-1)||document.body)
    const observer=new MutationObserver(sync)
    sync()
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['open']})
    return ()=>observer.disconnect()
  },[])
  return createPortal(<div className="download-notices" role="status" aria-live="polite">
    {s.downloads.map(entry=><DownloadNotice key={entry.id} {...{s,entry}}/>)}
  </div>,target)
}
