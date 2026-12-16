import {read,utils} from 'xlsx'
const maxRows=2000,maxCols=80,maxSheets=64
// Refuse large compressed workbooks before allocating their decompressed contents.
export function checkArchive(bytes){
  if(bytes.length>12*1024*1024)throw Error('Для просмотра доступны таблицы до 12 МБ')
  if(bytes[0]!==80||bytes[1]!==75)return
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  let pos=bytes.length-22
  const fail=()=>{throw Error('Архив повреждён или слишком велик для просмотра')}
  while(pos>=0&&pos>bytes.length-65558&&view.getUint32(pos,true)!==0x06054b50)pos--
  if(pos<0||pos<=bytes.length-65558)fail()
  let offset=view.getUint32(pos+16,true),size=0
  const count=view.getUint16(pos+10,true)
  if(count>4096)fail()
  for(let i=0;i<count;i++){
    if(offset+46>pos||view.getUint32(offset,true)!==0x02014b50)fail()
    size+=view.getUint32(offset+24,true)
    if(size>64*1024*1024||view.getUint16(offset+8,true)&1)fail()
    offset+=46+view.getUint16(offset+28,true)+view.getUint16(offset+30,true)+view.getUint16(offset+32,true)
  }
}
export function readSheet(bytes,name,index=0){
  checkArchive(bytes)
  const csv=/\.(csv|tsv)$/i.test(name)
  const data=csv?new TextDecoder('utf-8').decode(bytes):bytes
  const options={type:csv?'string':'array',bookVBA:false,cellHTML:false,cellFormula:false,cellStyles:true,
    sheetRows:maxRows,raw:csv,dense:true}
  const book=read(data,{...options,sheets:index})
  const names=book.SheetNames.slice(0,maxSheets)
  const sheet=book.Sheets[names[index]]
  if(!sheet)throw Error('Не удалось прочитать лист')
  const range=utils.decode_range(sheet['!fullref']||sheet['!ref']||'A1')
  const rows=Math.min(range.e.r+1,maxRows),cols=Math.min(range.e.c+1,maxCols)
  const columns=Array.from({length:cols},(_,i)=>({label:utils.encode_col(i),i})).filter(c=>!sheet['!cols']?.[c.i]?.hidden)
  const result=[]
  let chars=0,clipped=range.e.r>=maxRows||range.e.c>=maxCols||book.SheetNames.length>maxSheets
  if(sheet['!ref'])for(let r=0;r<rows;r++){
    if(sheet['!rows']?.[r]?.hidden)continue
    const values=columns.map(({i})=>{
      const cell=sheet['!data']?.[r]?.[i]
      const text=cell?String(cell.w??utils.format_cell(cell)):''
      if(text.length>1000)clipped=true
      chars+=Math.min(1000,text.length)
      return text.length>1000?text.slice(0,999)+'…':text
    })
    if(chars>2_000_000){clipped=true;break}
    result.push({n:r+1,values})
  }
  return {names,columns,rows:result,clipped,index}
}
if(typeof self!=='undefined'){
  let bytes,name
  self.onmessage=({data})=>{
    if(data.init){bytes=data.bytes;name=data.name;return}
    try{self.postMessage(readSheet(bytes,name,data.index))}
    catch(error){
      const reason=/^(Архив|Для просмотра|Не удалось)/.test(error.message)?error.message:'Не удалось открыть таблицу. Возможно, файл защищён паролем или повреждён.'
      self.postMessage({error:reason})
    }
  }
}
