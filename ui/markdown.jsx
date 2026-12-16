import {memo,useEffect,useMemo,useRef,useState,Fragment} from 'react'
import {Check,Copy,Bold,Italic,Strikethrough,Code,SquareCode,Quote,Link2,Eye,EyeOff} from 'lucide-react'
import highlighter from 'highlight.js/lib/core'
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import python from 'highlight.js/lib/languages/python'
import java from 'highlight.js/lib/languages/java'
import php from 'highlight.js/lib/languages/php'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import bash from 'highlight.js/lib/languages/bash'
import powershell from 'highlight.js/lib/languages/powershell'
import json from 'highlight.js/lib/languages/json'
import sql from 'highlight.js/lib/languages/sql'
import css from 'highlight.js/lib/languages/css'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import go from 'highlight.js/lib/languages/go'
import DOMPurify from 'dompurify'
import {Linked,follow,IconButton} from './common'
import {chatTokens} from './format.mjs'
import {taskUrl} from './features.mjs'

const languages={javascript,typescript,python,java,php,cpp,csharp,bash,powershell,json,sql,css,xml,yaml,go}
for(const [name,grammar] of Object.entries(languages))highlighter.registerLanguage(name,grammar)

function CodeBlock({s,text,lang}){
  const [copied,set]=useState(false),timer=useRef()
  useEffect(()=>()=>clearTimeout(timer.current),[])
  const label=lang?.trim().split(/\s+/)[0].slice(0,32)
  const html=useMemo(()=>{
    if(!label||text.length>16000||!highlighter.getLanguage(label))return null
    try{
      const result=highlighter.highlight(text,{language:label,ignoreIllegals:true})
      return DOMPurify.sanitize(result.value,{ALLOWED_TAGS:['span'],ALLOWED_ATTR:['class']})
    }catch{return null}
  },[text,label])
  async function copy(){
    try{
      await window.telebit24.call('copyCode',{text})
      clearTimeout(timer.current);set(true);timer.current=setTimeout(()=>set(false),1700)
    }catch(e){s.toast(e)}
  }
  return <section className="snippet" onDoubleClick={e=>e.stopPropagation()}>
    <div className="code-tools"><strong className="ellipsis">{label||'Код'}</strong>
      <button onClick={copy} aria-label="Скопировать код">{copied?<Check size={15}/>:<Copy size={15}/>}
        <span aria-live="polite">{copied?'Скопировано':'Копировать'}</span></button>
    </div>
    <pre tabIndex={0}>{html?<code dangerouslySetInnerHTML={{__html:html}}/>:<code>{text}</code>}</pre>
  </section>
}

function Mention({s,id,name}){
  const mine=id===String(s.me.id),all=id==='all'
  const label=name.replace(/^@/,'')||(all?'Все':mine?s.me.name:s.users[id]?.name)||'Участник '+id
  return <span className={'mention'+(mine?' mention-self':'')} title={mine?'Упомянули вас':all?'Упомянули всех участников':'Упоминание'}>@{label}</span>
}
function Mentions({s,text}){
  if(!text?.includes('@'))return <Linked s={s} text={text}/>
  return text.split(/(?<![\p{L}\d_/.])(@[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*(?: [\p{Lu}][\p{Ll}-]+)?)/gu).map((part,i)=>{
    if(!(i%2))return <Linked key={i} text={part} s={s}/>
    const name=part.slice(1).toLowerCase()
    const id=name===s.me.name?.toLowerCase()?String(s.me.id):/^(all|все)$/.test(name)?'all':null
    return <Mention key={i} s={s} id={id} name={part}/>
  })
}
// Only emit our own React elements. Raw HTML and remote images stay inert.
function render(s,tokens,insideLink=false,depth=0){
  if(depth>32)return tokens.map(t=>t.raw).join('')
  return tokens.map((t,i)=>{
    const children=(list=t.tokens,link=insideLink)=>render(s,list||[],link,depth+1)
    switch(t.type){
      case 'space':return null
      case 'br':return <br key={i}/>
      case 'hr':return <hr key={i}/>
      case 'html':case 'escape':return t.text
      case 'code':return <CodeBlock key={i} s={s} text={t.text} lang={t.lang}/>
      case 'codespan':return <code key={i}>{t.text}</code>
      case 'strong':case 'em':case 'del':case 'blockquote':{
        const Tag=t.type
        return <Tag key={i}>{children()}</Tag>
      }
      case 'paragraph':return <p key={i}>{children()}</p>
      case 'heading':{
        const Tag='h'+t.depth
        return <Tag key={i}>{children()}</Tag>
      }
      case 'list':{
        const Tag=t.ordered?'ol':'ul'
        return <Tag key={i} start={t.ordered?t.start:undefined}>{t.items.map((row,j)=>
          <li key={j} className={row.task?'check-line':''}>{children(row.tokens)}</li>)}</Tag>
      }
      case 'checkbox':return <input key={i} type="checkbox" checked={t.checked} disabled/>
      case 'table':{
        const cells=(row,Tag)=>row.map((cell,j)=><Tag key={j} style={{textAlign:t.align[j]||undefined}}>{children(cell.tokens)}</Tag>)
        return <div key={i} className="chat-table" tabIndex={0}><table>
          <thead><tr>{cells(t.header,'th')}</tr></thead>
          <tbody>{t.rows.map((row,j)=><tr key={j}>{cells(row,'td')}</tr>)}</tbody>
        </table></div>
      }
      case 'image':case 'link':{
        const ref=t.href.match(/^mention:(all|[1-9]\d*)$/)
        if(ref)return <Mention key={i} s={s} id={ref[1]} name={t.text}/>
        const task=taskUrl(t.href,s.host)
        const auto=t.raw===t.href||t.raw==='<'+t.href+'>'
        const label=task&&auto?'Задача №'+task:t.type==='image'?t.text||'Изображение':children(t.tokens,true)
        if(insideLink||(!task&&!/^https:\/\//i.test(t.href)))return <Fragment key={i}>{label}</Fragment>
        return <a key={i} title={t.href} href={t.href} onClick={e=>{e.preventDefault();follow(s,t.href)}}>{label}</a>
      }
      default:return t.tokens?<Fragment key={i}>{children()}</Fragment>:insideLink?t.text:<Mentions key={i} s={s} text={t.text??t.raw}/>
    }
  })
}
export const ChatMarkdown=memo(function ChatMarkdown({s,text}){
  const tokens=chatTokens(text)
  if(tokens.length===1&&tokens[0].type==='paragraph')return <span className="body rich">{render(s,tokens[0].tokens)}</span>
  return <div className="body rich rich-block">{render(s,tokens)}</div>
})
const actions=[
  ['bold','Жирный (Ctrl+B)',Bold],['italic','Курсив (Ctrl+I)',Italic],['strike','Зачёркнутый',Strikethrough],
  ['inline','Код в строке (Ctrl+E)',Code],['block','Блок кода (Ctrl+Shift+E)',SquareCode],['quote','Цитата',Quote],['link','Ссылка',Link2]
]
export function FormatBar({s,text,apply}){
  const [preview,toggle]=useState(false)
  return <div className="format-popup">
    {preview&&text&&<div className="draft-view" aria-label="Предпросмотр сообщения"><ChatMarkdown s={s} text={text}/></div>}
    <div className="format-actions" role="toolbar" aria-label="Markdown">
      {actions.map(([key,label,Icon])=><IconButton key={key} label={label} size={17} icon={Icon}
        onMouseDown={e=>e.preventDefault()} onClick={()=>apply(key)}/>)}
      <IconButton icon={preview?EyeOff:Eye} size={18} label={preview?'Скрыть предпросмотр':'Предпросмотр'} disabled={!text}
        aria-pressed={preview} onMouseDown={e=>e.preventDefault()} onClick={()=>toggle(!preview)}/>
    </div>
  </div>
}
