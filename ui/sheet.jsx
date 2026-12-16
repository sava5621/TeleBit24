import {useEffect,useMemo,useRef,useState} from 'react'
import {ChevronLeft,ChevronRight,Sheet} from 'lucide-react'
import {Busy,ErrorLine,IconButton,SearchBox} from './common'
import './sheet.css'

export function Spreadsheet({bytes,name}){
  const [book,set]=useState(null),[index,pick]=useState(0),[query,filter]=useState(''),[page,turn]=useState(0)
  const [cell,focus]=useState(null),[attempt,retry]=useState(0)
  const worker=useRef(),grid=useRef()
  const size=60
  useEffect(()=>{
    const w=worker.current=new Worker('sheet-worker.js')
    w.postMessage({bytes,name,init:true})
    return ()=>{w.terminate();worker.current=null}
  },[bytes,attempt])
  useEffect(()=>{
    const w=worker.current
    const timer=setTimeout(()=>{w.terminate();set({error:'Таблица слишком сложна для быстрого просмотра'})},15000)
    w.onmessage=e=>{clearTimeout(timer);set(e.data)}
    w.onerror=e=>{e.preventDefault();clearTimeout(timer);set({error:'Не удалось запустить просмотр таблицы'})}
    // Keep workbook bytes inside the isolated worker between sheet changes.
    w.postMessage({index})
    return ()=>clearTimeout(timer)
  },[bytes,name,index,attempt])
  const data=useMemo(()=>{
    const q=query.toLowerCase().trim()
    const rows=book?.rows||[]
    return q?rows.filter(row=>row.values.some(v=>v.toLowerCase().includes(q))):rows
  },[book,query])
  useEffect(()=>{grid.current?.scrollTo(0,0)},[index,query,page])
  if(book?.error)return <ErrorLine error={book.error} retry={()=>{set(null);retry(n=>n+1)}}/>
  if(!book||book.index!==index)return <Busy/>
  const change=i=>{turn(0);focus(null);filter('');pick(i)}
  const pages=Math.max(1,Math.ceil(data.length/size))
  return <section className="worksheet">
    <div className="sheet-tools"><Sheet size={19}/><strong className="ellipsis">{book.names[index]}</strong>
      <SearchBox placeholder="Найти на листе" value={query} onChange={q=>{filter(q);turn(0);focus(null)}}/>
      <span>{data.length} строк</span>
      <IconButton icon={ChevronLeft} size={17} label="Предыдущая страница" disabled={!page} onClick={()=>turn(page-1)}/>
      <span>{page+1} / {pages}</span>
      <IconButton icon={ChevronRight} size={17} label="Следующая страница" disabled={page+1>=pages} onClick={()=>turn(page+1)}/>
    </div>
    {cell&&<div className="cell-text"><b>{cell.id}</b><span>{cell.text}</span></div>}
    <div className="sheet-grid" ref={grid} tabIndex={0}>
      {!data.length?<p className="empty">{query?'Совпадений нет':'Лист пуст'}</p>:
      <table><thead><tr><th/>{book.columns.map(c=><th key={c.i}>{c.label}</th>)}</tr></thead>
        <tbody>{data.slice(page*size,(page+1)*size).map(row=><tr key={row.n}>
          <th>{row.n}</th>{row.values.map((text,j)=>{
            const id=book.columns[j].label+row.n
            return <td key={id} title={text} className={cell?.id===id?'selected':''} onClick={()=>focus({id,text})}>{text}</td>
          })}</tr>)}</tbody></table>}
    </div>
    {book.clipped&&<small className="sheet-note">Показана часть данных. Для полной версии скачайте оригинал.</small>}
    <div className="sheet-tabs" aria-label="Листы книги">{book.names.map((n,i)=><button key={i} aria-pressed={i===index} onClick={()=>change(i)}>{n}</button>)}</div>
  </section>
}
