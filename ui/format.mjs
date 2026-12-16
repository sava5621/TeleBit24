import {marked} from 'marked'

export function chatTokens(text){
  try{return marked.lexer(text,{gfm:true,breaks:true})}
  catch{return [{type:'text',text}]}
}
function tokenPreview(t) {
  if(t.type==='code')return t.text.trim().split('\n')[0]||'Код'
  if(t.type==='space'||t.type==='br')return ' '
  if(t.type==='table')return t.header.map(c=>c.text).join(' · ')
  if(t.tokens||t.items)return (t.tokens||t.items).map(tokenPreview).join(t.items?' · ':'')
  return t.text??t.raw??''
}
export function summary(value){
  if(!value)return ''
  if(!/[*`_~\[\n]|^(?:#{1,6}|>|-)\s/.test(value))return value
  return chatTokens(value.slice(0,1200)).map(tokenPreview).join(' ').replace(/\s+/g,' ').trim()
}
export function formatSelection(text,start,end,kind){
  const before=text.slice(0,start),after=text.slice(end),sel=text.slice(start,end)
  const wrap={bold:'**',italic:'_',strike:'~~',inline:'`'}
  let left=wrap[kind],right=left,body=sel
  if(kind==='block'){
    const fence='`'.repeat(1+(sel.match(/`+/g)||[]).reduce((max,x)=>Math.max(max,x.length),2))
    left=(before&&!before.endsWith('\n')?'\n':'')+fence+'\n'
    right='\n'+fence+(after&&!after.startsWith('\n')?'\n':'')
  }
  if(kind==='quote'){
    left=(before&&!before.endsWith('\n')?'\n':'')+'> '
    body=body.replaceAll('\n','\n> ')
    right=after&&!after.startsWith('\n')?'\n':''
  }
  if(kind==='link'){
    left='[';right='](https://)'
    if(sel)return {value:before+left+sel+right+after,start:end+3,end:end+11}
  }
  return {value:before+left+body+right+after,start:start+left.length,end:start+left.length+body.length}
}
export function openFence(text){
  let marker=''
  for(const line of text.split('\n')){
    const match=line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if(!match)continue
    if(!marker)marker=match[1]
    else if(!match[2].trim()&&match[1].startsWith(marker))marker=''
  }
  return !!marker
}
