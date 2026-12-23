import {useEffect,useRef,useState} from 'react'
import {Maximize,Minimize,Pause,Play,RotateCcw,Volume2,VolumeX,VideoOff} from 'lucide-react'
import {IconButton,Busy} from './common'
import {fileUrl} from './features.mjs'
import './video.css'

function clock(value){
  const n=Math.floor(value)||0,sec=String(n%60).padStart(2,'0'),min=Math.floor(n/60)
  return (min>=60?Math.floor(min/60)+':'+String(min%60).padStart(2,'0'):min)+':'+sec
}
export function VideoTile({s,file,open}){
  const [poster,setPoster]=useState('')
  const ref=useRef()
  const preview=file.mediaUrl?.preview?.[250]||file.urlPreview||file.url_preview
  const original=fileUrl(file)
  const length=Number(file.video?.duration||file.duration)
  useEffect(()=>{
    setPoster('')
    if(!preview||preview===original||s.demo)return
    let stale=false,url
    const io=new IntersectionObserver(([entry])=>{
      if(!entry.isIntersecting)return
      io.disconnect()
      s.call('preview',{url:preview,kind:'poster'}).then(data=>{
        if(!stale){url=URL.createObjectURL(new Blob([data]));setPoster(url)}
      }).catch(()=>{})
    })
    io.observe(ref.current)
    return ()=>{io.disconnect();stale=true;if(url)URL.revokeObjectURL(url)}
  },[s,preview,original])
  const size=file.size>0?(file.size>=1048576?(file.size/1048576).toFixed(1)+' МБ':Math.ceil(file.size/1024)+' КБ'):''
  return <button ref={ref} className="attachment video-tile" onClick={open} aria-label={'Смотреть видео '+file.name} title={file.name}>
    <i className={poster?'with-poster':''}>{poster&&<img alt="" src={poster} onError={()=>setPoster('')}/>}<Play size={18}/></i>
    <span><strong className="ellipsis">{file.name||'Видео'}</strong>
      <small>{['Видео',length>0&&clock(length),size].filter(Boolean).join(' · ')}</small></span>
  </button>
}

export function VideoPlayer({s,file,asAudio,setAspect}){
  const player=useRef(),box=useRef()
  const [src,setSrc]=useState(''),[error,fail]=useState(''),[attempt,retry]=useState(0)
  const [playing,playState]=useState(false),[waiting,wait]=useState(true),[ended,finish]=useState(false)
  const [at,seek]=useState(0),[length,duration]=useState(0),[volume,level]=useState(1),[muted,mute]=useState(false)
  const [rate,speed]=useState(1),[full,expand]=useState(false)
  const url=fileUrl(file)||file.urlPreview||file.url_preview
  useEffect(()=>{
    let stale=false,source
    const release=()=>{if(s.demo)URL.revokeObjectURL(source)
      else window.telebit24.call('closeVideo',{src:source}).catch(()=>{})}
    async function init(){
      try{
        if(s.demo&&file.blob)source=URL.createObjectURL(file.blob)
        else if(url||file.taskFile)source=await s.call('openVideo',{url,taskFile:file.taskFile,name:file.name})
        else throw Error('Нет ссылки на видео')
        if(stale)release()
        else setSrc(source)
      }catch(e){if(!stale)fail(e.message)}
    }
    init()
    return ()=>{stale=true;if(source)release()}
  },[s,file.id,file.taskFile,url,attempt])
  useEffect(()=>{
    function onFull(){expand(document.fullscreenElement===box.current)}
    function onHide(){if(document.hidden)player.current?.pause()}
    document.addEventListener('fullscreenchange',onFull)
    document.addEventListener('visibilitychange',onHide)
    return ()=>{document.removeEventListener('fullscreenchange',onFull);document.removeEventListener('visibilitychange',onHide)}
  },[])
  const toggle=()=>{
    const el=player.current
    if(!el)return
    if(el.paused)el.play().catch(()=>wait(false))
    else el.pause()
  }
  const jump=value=>{
    if(!length)return
    const pos=Math.max(0,Math.min(length,value))
    player.current.currentTime=pos
    seek(pos)
  }
  const fullscreen=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await box.current.requestFullscreen()
    }catch{s.toast('Не удалось развернуть видео')}
  }
  function keys(e){
    if(e.ctrlKey||e.altKey||e.metaKey||e.target.tagName==='INPUT')return
    if(e.code==='Space'&&e.target.tagName!=='BUTTON')toggle()
    else if(e.code==='ArrowRight')jump(at+5)
    else if(e.code==='ArrowLeft')jump(at-5)
    else if(e.code==='KeyF')fullscreen()
    else return
    e.preventDefault()
  }
  if(error)return <div className="video-error" role="alert">
    <VideoOff size={32}/><strong>{error}</strong><span>Скачайте файл, чтобы открыть его в другом плеере.</span>
    <button className="text-button" onClick={()=>{
      fail('');setSrc('');wait(true);playState(false);finish(false);seek(0);duration(0);retry(n=>n+1)
    }}>Повторить</button>
  </div>
  const label=playing?'Пауза':ended?'Смотреть заново':'Воспроизвести'
  return <div ref={box} className="movie" onKeyDown={keys} tabIndex={0} role="group" aria-label="Видеоплеер">
    <div className="movie-screen" onClick={toggle} onDoubleClick={fullscreen}>
      {src&&<video ref={player} src={src} preload="metadata" playsInline disablePictureInPicture
        onLoadedMetadata={e=>{
          const el=e.currentTarget
          if(!el.videoWidth&&!el.videoHeight){
            if(file.size>48*1024*1024||file.video?.width>0||file.width>0)fail('Не удалось прочитать видеодорожку')
            else asAudio(true)
            return
          }
          setAspect(el.videoWidth/el.videoHeight)
          box.current.focus({preventScroll:true})
          el.volume=volume;el.muted=muted;el.playbackRate=rate
          el.play().catch(()=>wait(false))
        }}
        onDurationChange={e=>duration(Number.isFinite(e.target.duration)?e.target.duration:0)}
        onTimeUpdate={e=>seek(e.target.currentTime)}
        onPlay={e=>{document.querySelectorAll('audio,video').forEach(el=>{if(el!==e.target)el.pause()});playState(true);finish(false)}}
        onPlaying={()=>wait(false)} onWaiting={()=>wait(true)} onCanPlay={()=>wait(false)}
        onPause={()=>{playState(false);wait(false)}} onEnded={()=>finish(true)}
        onError={e=>{
          if(document.fullscreenElement===box.current)document.exitFullscreen().catch(()=>{})
          fail(e.target.error?.code===2?'Не удалось загрузить видео':'Не удалось воспроизвести видео')
        }}/>}
      {waiting?<Busy/>:!playing&&<span className="screen-play">{ended?<RotateCcw/>:<Play/>}</span>}
    </div>
    <div className="movie-bar">
      <IconButton label={label} icon={playing?Pause:ended?RotateCcw:Play} className="movie-toggle" size={19} onClick={toggle} disabled={!src}/>
      <span>{clock(at)}</span>
      <input className="movie-position" type="range" min="0" max={length||1} step=".05" value={at} disabled={!length}
        aria-label="Позиция видео" aria-valuetext={clock(at)+' из '+clock(length)} onChange={e=>jump(+e.target.value)}
        style={{'--value':(length?100*at/length:0)+'%'}}/>
      <span>{clock(length)}</span>
      <IconButton size={20} label={muted||!volume?'Включить звук':'Выключить звук'} icon={muted||!volume?VolumeX:Volume2}
        disabled={!src} onClick={()=>{
          if(!volume){player.current.volume=1;level(1)}
          player.current.muted=!muted&&!!volume;mute(player.current.muted)
        }}/>
      <input type="range" min="0" max="1" step=".01" aria-label="Громкость" disabled={!src} value={muted?0:volume}
        style={{'--value':(muted?0:volume*100)+'%'}} onChange={e=>{
          const v=+e.target.value
          player.current.volume=v;player.current.muted=false;level(v);mute(false)
        }}/>
      <button className="movie-speed" disabled={!src} aria-label={'Скорость воспроизведения '+rate+'×'} title="Скорость воспроизведения"
        onClick={()=>{const next=rate>=2?0.5:rate+0.5;player.current.playbackRate=next;speed(next)}}>{rate}×</button>
      <IconButton size={19} label={full?'Выйти из полноэкранного режима':'На весь экран'} icon={full?Minimize:Maximize} onClick={fullscreen}/>
    </div>
  </div>
}
