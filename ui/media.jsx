import {useEffect,useRef,useState,useMemo} from 'react'
import {ChevronLeft,ChevronRight,Download,FileText,Image as ImageIcon,LoaderCircle,Mic,Pause,Play,Headphones,SendHorizontal,Trash2,X} from 'lucide-react'
import {Marked} from 'marked'
import DOMPurify from 'dompurify'
import {fileKind,fileUrl,getTranscript,voiceNote,showDownload} from './features.mjs'
import {IconButton,Busy,Modal,ErrorLine,follow} from './common'
import {plain} from './model.mjs'
import {Spreadsheet} from './sheet'
import {CopyPhotoButton,PhotoViewport} from './photo'
import {saveFile} from './downloads'
import {VideoPlayer,VideoTile} from './video'
import {VoiceVolume} from './volume'

const mime={jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',png:'image/png',gif:'image/gif',avif:'image/avif',bmp:'image/bmp',m4a:'audio/mp4',mp4:'audio/mp4',aac:'audio/aac',mp3:'audio/mpeg',ogg:'audio/ogg',wav:'audio/wav',opus:'audio/ogg',webm:'audio/webm',flac:'audio/flac'}
const time=n=>Number.isFinite(n)?Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0'):'0:00'
const spec=(f,url)=>({url:url||fileUrl(f),taskFile:f.taskFile,name:f.name,kind:fileKind(f)})
const thumbUrl=f=>f.urlPreview||f.url_preview||f.mediaUrl?.preview?.[640]
async function load(s,f,thumb) {
  const kind=fileKind(f)
  if (s.demo&&f.blob)return kind==='markdown'?f.blob.text():kind==='sheet'?new Uint8Array(await f.blob.arrayBuffer()):f.blob
  const url=thumb&&thumbUrl(f)||fileUrl(f)||f.urlPreview||f.url_preview||f.mediaUrl?.preview?.[250]
  if(!url&&!f.taskFile)throw Error('Файл недоступен')
  const result=await s.call('preview',spec(f,url)).catch(e=>{
    if(thumb&&url!==fileUrl(f)&&fileUrl(f))return s.call('preview',spec(f))
    throw e
  })
  if (kind==='markdown'||kind==='sheet')return result
  const type=mime[String(f.extension||f.name?.split('.').pop()).toLowerCase()]|| (kind==='audio'?'audio/mp4':'image/jpeg')
  return new Blob([result],{type})
}
function useFile(s,file,enabled,thumb=false) {
  const [state,set]=useState({})
  const [attempt,retry]=useState(0)
  useEffect(()=>{
    if(!enabled)return
    let stale=false,url
    set({})
    load(s,file,thumb).then(data=>{
      if(stale)return
      if(typeof data==='string')set({text:data})
      else if(fileKind(file)==='sheet')set({bytes:data})
      else {url=URL.createObjectURL(data);set({url,blob:data})}
    }).catch(e=>{if(!stale)set({error:e.message})})
    return ()=>{stale=true;if(url)URL.revokeObjectURL(url)}
  },[s,file.id,fileUrl(file),enabled,thumb,attempt])
  return {...state,retry:()=>retry(n=>n+1)}
}
const markdown=new Marked({async:false,gfm:true,renderer:{
      html(){return ''},image(){return ' [изображение] '}
}})
function Markdown({s,text,close}) {
  const html=useMemo(()=>{
    let source
    try {source=markdown.parse(text)}
    catch{return null}
    return DOMPurify.sanitize(source,{ALLOWED_TAGS:['p','br','strong','em','del','h1','h2','h3','h4','h5','h6','blockquote','ul','li','ol','code','pre','hr','table','thead','tbody','th','tr','td','a','input'],
      ALLOWED_ATTR:['href','title','type','checked','disabled','start'],ALLOW_DATA_ATTR:false,ALLOW_ARIA_ATTR:false})
  },[text])
  if(html===null)return <article className="md-view scroller"><pre>{text}</pre></article>
  return <article className="md-view scroller" onClick={e=>{
    const a=e.target.closest('a')
    if(a){e.preventDefault();const url=a.getAttribute('href');if(url){close();follow(s,url)}}
  }} dangerouslySetInnerHTML={{__html:html}}/>
}
// Load only on demand. Playing and recognising the same clip share one file request.
function voiceSource(fetchBlob) {
  let request,decoding
  const get=()=>request??=fetchBlob().catch(error=>{request=null;throw error})
  async function decode(){
    const blob=await get()
    const ctx=new OfflineAudioContext(1,1,16000)
    const audio=await ctx.decodeAudioData(await blob.arrayBuffer()).catch(()=>{throw Error('Не удалось прочитать аудиозапись')})
    if(audio.duration>900)throw Error('На ПК можно распознать до 15 минут')
    const samples=audio.getChannelData(0).slice()
    if(audio.numberOfChannels>1){
      const right=audio.getChannelData(1)
      for(let i=0;i<samples.length;i++)samples[i]=(samples[i]+right[i])/2
    }
    return samples
  }
  return {get,samples:()=>decoding??=decode().finally(()=>{decoding=null})}
}
// Compress the dynamic range so quiet syllables stay distinct from pauses.
function waveform(samples,count){
  if(!samples)return Array(count).fill(5)
  const levels=Array.from({length:count},(_,i)=>{
    const from=Math.floor(i*samples.length/count),to=Math.floor((i+1)*samples.length/count)
    let energy=0
    for(let j=from;j<to;j++)energy+=samples[j]*samples[j]
    return Math.sqrt(energy/Math.max(1,to-from))
  })
  const peak=Math.max(.004,[...levels].sort((a,b)=>a-b)[Math.floor(count*.95)])
  return levels.map(v=>5+Math.round(19*Math.pow(Math.min(1,v/peak),.55)))
}
function Player({url,source,auto=false,stopOnError}) {
  const audio=useRef()
  const [at,seek]=useState(0),[length,duration]=useState(0),[playing,show]=useState(false),[rate,speed]=useState(1)
  const track=useRef()
  const [count,resize]=useState(36),[samples,draw]=useState(null)
  const bars=useMemo(()=>waveform(samples,count),[samples,count])
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>resize(Math.max(8,Math.min(96,Math.floor(entry.contentRect.width/5)))))
    observer.observe(track.current)
    return ()=>observer.disconnect()
  },[])
  const play=()=>audio.current.play().catch(e=>{if(e.name!=='AbortError')stopOnError()})
  useEffect(()=>{if(auto)play()},[url])
  useEffect(()=>{
    if(!length||length>900)return
    let stale=false
    source.samples().then(pcm=>{if(!stale)draw(pcm)}).catch(()=>{})
    return ()=>{stale=true}
  },[source,length])
  return <div className="voice-player">
    <audio ref={audio} src={url} preload="metadata" onError={stopOnError}
      onPlay={e=>{document.querySelectorAll('audio,video').forEach(el=>{if(el!==e.target)el.pause()});show(true)}}
      onPause={()=>show(false)} onEnded={()=>{seek(0);show(false)}}
      onDurationChange={e=>{if(isFinite(e.target.duration))duration(e.target.duration)}}
      onTimeUpdate={e=>seek(e.target.currentTime)}/>
    <IconButton className="play-voice" label={playing?'Пауза':'Воспроизвести'} icon={playing?Pause:Play} size={19} onClick={()=>playing?audio.current.pause():play()}/>
    <div className="voice-track">
      <div className="waveform" ref={track}>
        {bars.map((height,i)=><i aria-hidden key={i} style={{height}} className={i*length<at*bars.length?'heard':''}/>)}
        <input type="range" min="0" max={length||1} step=".05" value={at} aria-label="Позиция воспроизведения"
          aria-valuetext={time(at)+' из '+time(length)} disabled={!length}
          onChange={e=>{audio.current.currentTime=+e.target.value;seek(+e.target.value)}}/>
      </div>
      <small>{time(at)} {length>0?' / '+time(length):''}</small></div>
    <VoiceVolume audio={audio}/>
    <button className="rate" title="Скорость воспроизведения" aria-label={'Скорость воспроизведения '+rate+'×'}
      onClick={()=>{const n=rate>=2?1:rate+.5;speed(n);audio.current.playbackRate=n}}>{rate}×</button>
  </div>
}
function AudioFile({s,file,c,auto=false}) {
  const [attempt,start]=useState(auto?1:0),[url,setUrl]=useState(''),[error,fail]=useState('')
  const source=useMemo(()=>voiceSource(()=>load(s,file,false)),[s,file.id,fileUrl(file)])
  useEffect(()=>{
    if(!attempt)return
    let stale=false,objectUrl
    setUrl('');fail('')
    source.get().then(blob=>{
      if(!stale){objectUrl=URL.createObjectURL(blob);setUrl(objectUrl)}
    }).catch(e=>{if(!stale)fail(e.message)})
    return ()=>{stale=true;if(objectUrl)URL.revokeObjectURL(objectUrl)}
  },[attempt,source])
  const key=file.taskFile?'task-'+file.taskFile:file.id||fileUrl(file)
  const provided=getTranscript(file)
  useEffect(()=>{s.restoreTranscript(key,provided)},[s,key,provided])
  const state=s.transcripts[key]||{}
  const text=state.text||provided
  const [expanded,expand]=useState(true)
  const transcribable=!!(file.id&&(file.chatId||c?.chatId)&&!/^(?:false|0|N)$/i.test(file.isTranscribable??file.is_transcribable))
  const voice=voiceNote(file)
  const local=async()=>{
    if(s.closed||s.transcripts[key]?.localPending)return
    expand(true)
    const update=patch=>{s.transcripts[key]={...s.transcripts[key],...patch};s.change()}
    update({localPending:true,localError:''})
    try{
      const samples=await source.samples()
      if(s.closed)return
      const result=await window.telebit24.call('localSpeech',{samples})
      s.rememberTranscript(key,result,'local')
    }catch(e){update({localError:e.message})}
    finally{update({localPending:false})}
  }
  const busy=!text&&(state.loading||state.pending||state.localPending)
  const portal=transcribable&&!state.error
  const label=text?(expanded?'Скрыть текст':'Показать текст'):state.loading?'Загрузка расшифровки':state.localPending?'Распознаю на ПК…':state.pending?'Битрикс24 расшифровывает…':portal?'Расшифровать в Битрикс24':'Расшифровать на ПК'
  async function toggle(e){
    if(text)return expand(!expanded)
    if(!portal||e.shiftKey)return local()
    expand(true)
    await s.transcribe(file,c)
    if(s.transcripts[key]?.error)await local()
  }
  return <div className="audio-wrap" onDoubleClick={e=>e.stopPropagation()}>
    <div className="voice-strip">
      {error?<ErrorLine error={error} retry={()=>start(n=>n+1)}/>:
        url?<Player url={url} source={source} auto stopOnError={()=>fail('Не удалось воспроизвести аудио')}/>:<div className="voice-player">
          <IconButton className={'play-voice '+(attempt?'spin':'')} icon={attempt?LoaderCircle:Play} label="Воспроизвести" disabled={!!attempt} onClick={()=>start(1)} size={19}/>
          <div className="voice-title"><strong className="ellipsis">{voice?'Голосовое сообщение':file.name}</strong>
            <small>{file.size>0?Math.ceil(file.size/1024)+' КБ · ':''}{file.name?.split('.').pop()?.toUpperCase()}</small></div>
        </div>}
      <button type="button" className="transcript-btn" disabled={!!busy} aria-busy={!!busy} aria-label={label}
        title={portal&&!text&&!busy?label+' · Shift + щелчок для расшифровки на ПК':label}
        aria-expanded={text?expanded:undefined} onClick={toggle}>
        {busy?<LoaderCircle className="spin" size={16}/>:<span aria-hidden="true">A</span>}
      </button>
    </div>
    {text&&expanded?<p className="transcript">{plain(text)}</p>:!text&&!busy&&(state.localError||state.error)&&
      <small className="transcript-error" role="status">{state.localError||state.error}</small>}
  </div>
}
export function FileViewer({s,file,close,c,photos:items}) {
  const [photos]=useState(()=>items?.includes(file)?items:[file])
  const [index,set]=useState(()=>photos.indexOf(file))
  const many=photos.length>1
  const selected=many?photos[index]:file
  const go=step=>set(n=>Math.max(0,Math.min(photos.length-1,n+step)))
  useEffect(()=>{
    if(!many)return
    const key=e=>{
      if(e.key==='ArrowRight'&&index<photos.length-1)go(1)
      if(e.key==='ArrowLeft'&&index>0)go(-1)
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[many,index,photos.length])
  return <MediaView key={index} {...{s,close,c}} file={selected} navigation={many&&<>
    <IconButton icon={ChevronLeft} label="Предыдущее фото" disabled={!index} onClick={()=>go(-1)}/>
    <small className="photo-count" aria-live="polite">{index+1} из {photos.length}</small>
    <IconButton icon={ChevronRight} label="Следующее фото" disabled={index===photos.length-1} onClick={()=>go(1)}/>
  </>}/>
}
function MediaView({s,file,close,c,navigation}) {
  const [audioOnly,asAudio]=useState(false)
  const [aspect,setAspect]=useState(()=>photoRatio(file.video||file)||16/9)
  const kind=audioOnly?'audio':fileKind(file)
  const [saving,wait]=useState(false)
  async function save(){wait(true);try{await saveFile(s,file)}finally{wait(false)}}
  const {url,blob,text,bytes,error,retry}=useFile(s,file,kind!=='audio'&&kind!=='video')
  const [failed,fail]=useState('')
  return <Modal title={file.name} close={close} className={'viewer '+kind} style={kind==='video'?{'--frame':aspect}:undefined} tools={<>
    {navigation}
    {kind==='image'&&<CopyPhotoButton original={()=>blob} disabled={!blob||!!failed}/>}
    {(audioOnly||showDownload(file,kind))&&<IconButton icon={saving?LoaderCircle:Download} label="Скачать файл" disabled={saving} onClick={save}/>}</>}>
    {error||failed?<ErrorLine error={error||failed} retry={()=>{fail('');retry()}}/>:
      kind==='video'?<VideoPlayer {...{s,file,asAudio,setAspect}}/>:
      kind==='audio'?<AudioFile s={s} file={audioOnly?{...file,isVoiceNote:true}:file} c={c} auto/>:
      bytes?<Spreadsheet bytes={bytes} name={file.name}/>:
      url?<PhotoViewport key={url} url={url} name={file.name} fail={fail}/>:
      text!==undefined?<Markdown {...{s,text,close}}/>:<Busy/>}
  </Modal>
}
export function photoRatio(file) {
  const image=file.image||file
  const ratio=Number(image.width||image.WIDTH)/Number(image.height||image.HEIGHT)
  return Number.isFinite(ratio)&&ratio>0?ratio:0
}
function Thumbnail({s,file,open,onRatio}) {
  const [visible,show]=useState(false),[failed,fail]=useState(false),[actual,measure]=useState(0)
  const el=useRef()
  const {url,blob,error}=useFile(s,file,visible,true)
  const preview=thumbUrl(file)
  const original=()=>blob&&(!preview||preview===fileUrl(file))?blob:load(s,file,false)
  useEffect(()=>{
    const o=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){show(true);o.disconnect()}},{rootMargin:'150px'})
    o.observe(el.current)
    return ()=>o.disconnect()
  },[])
  const ratio=actual||photoRatio(file)||1.5
  return <>
    <button className="thumbnail" ref={el} aria-label={'Открыть '+file.name} onClick={open} style={{aspectRatio:Math.max(.38,Math.min(4,ratio))}}>
      {error||failed?<><ImageIcon/><span>{file.name}</span></>:url?<img alt={file.name} src={url} onError={()=>fail(true)} onLoad={e=>{
        const {naturalWidth:w,naturalHeight:h}=e.currentTarget
        if(w>1&&h>1){measure(w/h);onRatio?.(w/h)}
      }}/>:<Busy/>}
    </button>
    <CopyPhotoButton compact original={original} onError={message=>s.toast(message)}/>
  </>
}
export function Attachment({s,file,c,photos,onRatio}) {
  const [view,open]=useState(false),[busy,wait]=useState(false)
  const kind=fileKind(file)
  async function save(){wait(true);try{await saveFile(s,file)}finally{wait(false)}}
  return <div className={'media-item '+kind} onDoubleClick={e=>e.stopPropagation()}>
    {kind==='audio'?<AudioFile s={s} file={file} c={c}/>:
      kind==='video'?<VideoTile {...{s,file}} open={()=>open(true)}/>:
      kind==='image'?<Thumbnail {...{s,file,onRatio}} open={()=>open(true)}/>:
      <button disabled={busy} className="attachment" onClick={kind?()=>open(true):save} title={kind?'Открыть документ':'Сохранить файл'}>
        <i>{busy?<LoaderCircle className="spin"/>:<FileText size={23}/>}</i>
        <span><strong>{file.name||'Вложение'}</strong>
          <small>{kind==='markdown'?'Markdown · ':kind==='sheet'?'Таблица · ':''}{file.size>0?(file.size>1048576?(file.size/1048576).toFixed(1)+' МБ':Math.ceil(file.size/1024)+' КБ'):kind?'Открыть':'Скачать файл'}</small></span>
      </button>}
    {kind&&showDownload(file,kind)&&<IconButton label="Скачать файл" className="save-media" size={17} icon={Download} disabled={busy} onClick={save}/>}
    {view&&<FileViewer {...{s,file,c,photos}} close={()=>open(false)}/>}
  </div>
}
export function VoiceRecorder({s,id,close,toEnd}) {
  const [stage,set]=useState('asking'),[elapsed,tick]=useState(0),[url,source]=useState(''),[failure,fail]=useState('')
  const recording=useRef(),clip=useRef(),row=useRef(),next=useRef('preview'),sending=useRef(false)
  const previewSource=useMemo(()=>voiceSource(async()=>clip.current),[])
  function finish(action){
    if(recording.current?.state!=='recording')return
    next.current=action
    set(action==='send'?'sending':'stopping')
    recording.current.stop()
  }
  function requestSend(){
    if(stage==='recording')finish('send')
    else if(stage==='ready')send()
  }
  useEffect(()=>{
    row.current.focus({preventScroll:true})
    document.querySelectorAll('audio,video').forEach(el=>el.pause())
    let stale=false,timer,stream,preview
    const release=()=>{clearInterval(timer);stream?.getTracks().forEach(t=>t.stop())}
    const stop=()=>{if(recording.current?.state==='recording')recording.current.stop();release()}
    const visibility=()=>{if(document.hidden)stop()}
    const key=e=>{
      if(e.key==='Escape'&&!sending.current&&next.current!=='send'&&!document.querySelector('dialog[open],:popover-open'))close()
    }
    async function begin(){
      try{
        stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1},video:false})
        if(stale||document.hidden){release();if(!stale)close();return}
        const type=['audio/mp4;codecs=mp4a.40.2','audio/webm;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x))
        const recorder=recording.current=new MediaRecorder(stream,{mimeType:type,audioBitsPerSecond:96000})
        const parts=[]
        recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
        recorder.onerror=()=>{recorder.onstop=null;next.current='preview';release();if(!stale){fail('Не удалось записать звук');set('error')}}
        recorder.onstop=()=>{
          release()
          if(stale)return
          const blob=new Blob(parts,{type:recorder.mimeType||type})
          if(!blob.size||blob.size>20*1024*1024){next.current='preview';fail('Запись пуста или превышает 20 МБ');set('error');return}
          clip.current=blob
          preview=URL.createObjectURL(blob)
          source(preview)
          if(next.current==='send')send()
          else set('ready')
        }
        recorder.start()
        const start=Date.now()
        set('recording')
        timer=setInterval(()=>{const n=(Date.now()-start)/1000;tick(n);if(n>=600)stop()},250)
      }catch(e){release();if(!stale){set('error');fail(e.name==='NotAllowedError'?'Разрешите доступ к микрофону в Windows':'Микрофон недоступен. Проверьте устройство записи.')}}
    }
    document.addEventListener('visibilitychange',visibility)
    document.addEventListener('keydown',key)
    begin()
    return ()=>{stale=true;stop();if(preview)URL.revokeObjectURL(preview);document.removeEventListener('visibilitychange',visibility);document.removeEventListener('keydown',key)}
  },[])
  async function send(){
    if(!clip.current||sending.current)return
    sending.current=true
    row.current?.querySelector('audio')?.pause()
    set('sending')
    try{
      const data=clip.current
      const content=await new Promise((ok,no)=>{const reader=new FileReader()
        reader.onload=()=>ok(reader.result.split(',')[1]);reader.onerror=()=>no(Error('Не удалось прочитать запись'));reader.readAsDataURL(data)})
      await s.send(id,'',{name:'voice-'+Date.now()+(data.type.includes('mp4')?'.m4a':'.webm'),content,size:data.size,voice:true})
      close();toEnd()
    }catch(e){sending.current=false;next.current='preview';set('ready');s.toast(e)}
  }
  return <div className="recording composer-line" ref={row} tabIndex={-1} onKeyDown={e=>{
    if(e.key==='Enter'&&e.target===row.current&&!e.repeat){e.preventDefault();requestSend()}
  }}>
    <IconButton label="Отменить запись" disabled={stage==='sending'} icon={url?Trash2:X} onClick={close}/>
    {failure?<span className="red grow">{failure}</span>:stage==='ready'?<Player url={url} source={previewSource} auto={next.current==='listen'} stopOnError={()=>fail('Не удалось проверить запись')}/>:
      <div className="record-label grow"><Mic size={19}/>{stage==='asking'?'Подключаю микрофон…':stage==='sending'?'Отправка…':'Запись · '+time(elapsed)}</div>}
    {stage==='recording'&&<IconButton icon={Headphones} label="Остановить и прослушать" onClick={()=>finish('listen')}/>}
    {!failure&&stage!=='asking'&&<IconButton icon={stage==='sending'?LoaderCircle:SendHorizontal} className={stage==='sending'?'spin':'send'}
      size={24} disabled={stage!=='recording'&&stage!=='ready'} label="Отправить голосовое" title="Отправить голосовое (Enter)" onClick={requestSend}/>}
  </div>
}
