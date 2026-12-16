// Conservative local hints. Only use exact dictionary parses. An ambiguous
// pair that has a grammatical interpretation should not be underlined.
const subject={
  я:['sing','1per'],ты:['sing','2per'],он:['sing','3per','masc'],
  она:['sing','3per','femn'],оно:['sing','3per','neut'],
  мы:['plur','1per'],вы:['plur','2per'],они:['plur','3per']
}
const needsInfinitive=/^(?:буду|будешь|будет|будем|будете|будут|надо|нужно|можно|нельзя|необходимо|хочу|хочешь|хочет|хотим|хотите|хотят|может|могут|должен|должна|должно|должны|пора|стоит|следует|придётся|придется)$/
const norm=s=>s.toLowerCase().replaceAll('ё','е')
function matchCase(word,fix){
  if(word===word.toUpperCase())return fix.toUpperCase()
  return word[0]===word[0].toUpperCase()?fix[0].toUpperCase()+fix.slice(1):fix
}
const excluded=/`{3,}[\s\S]*?(?:`{3,}|$)|~{3,}[\s\S]*?(?:~{3,}|$)|`[^`\n]*(?:`|$)|(?:https?:\/\/|www\.)\S+|(?<!\S)\S+@\S+|\[[^\]\n]*\]\([^)\n]*\)/giu
// Chromium may skip the current word until a delimiter is typed. Generate
// Russian alternatives offline for those cases, including transposed letters.
export function spelling(word,morph){
  if(!/^[а-яё]{3,24}$/i.test(word)||word===word.toUpperCase())return []
  const lower=word.toLowerCase()
  const known={придти:'прийти',сдесь:'здесь',вообщем:'в общем',вобщем:'в общем',хачу:'хочу',врядли:'вряд ли',
    будующий:'будущий',врятли:'вряд ли',извените:'извините',какбудто:'как будто',потомучто:'потому что'}
  if(known[lower])return [matchCase(word,known[lower])]
  const exact=w=>morph(w,{parsers:['Dictionary'],stutter:false}).filter(p=>norm(p.word)===norm(w))
  if(exact(lower).length)return []
  const found=new Set()
  function test(s){
    if(s===lower||found.has(s)||found.size>=5)return
    const row=exact(s).find(p=>!p.tag.Name&&!p.tag.Surn&&!p.tag.Abbr&&!p.tag.Geox&&!p.tag.Dist)
    if(row)found.add(row.word)
  }
  const sound={а:'о',о:'а',е:'и',и:'е',ш:'щ',щ:'ш',з:'с',с:'з',т:'д',д:'т',б:'п',п:'б',ы:'и',я:'а'}
  for(let i=0;i<lower.length;i++){
    const left=lower.slice(0,i),right=lower.slice(i+1)
    if(sound[lower[i]])test(left+sound[lower[i]]+right)
    if(right)test(left+right[0]+lower[i]+right.slice(1))
    if(lower[i]===lower[i+1])test(left+right)
  }
  if(found.size)return [...found].map(s=>matchCase(word,s))
  for(let i=0;i<=lower.length&&found.size<5;i++){
    const left=lower.slice(0,i),right=lower.slice(i)
    if(right)test(left+right.slice(1))
    for(const c of 'оеаиунтсрвлкмдпяьызбгчйшхжюцщэфъ'){
      if(right)test(left+c+right.slice(1))
      test(left+c+right)
    }
  }
  if(!found.size&&lower.length>=9){
    for(const p of morph(lower,{typos:'auto',parsers:['Dictionary']}))if(p.typosCnt)test(p.word)
  }
  return [...found].map(s=>matchCase(word,s))
}
export function grammar(text,morph){
  const marks=[]
  const cache=new Map()
  function parse(word){
    if(!cache.has(word)){
      const rows=word.length>40?[]:morph(word,{parsers:['Dictionary'],stutter:false}).filter(p=>norm(p.word)===norm(word))
      cache.set(word,rows)
    }
    return cache.get(word)
  }
  function mark(token,reason,forms){
    const fixes=[...new Set(forms.filter(Boolean).map(s=>matchCase(token.word,s)))]
    if(!fixes.length||fixes.some(s=>norm(s)===norm(token.word)))return
    marks.push({...token,reason,fixes:fixes.slice(0,3)})
  }
  function pair(a,b){
    const left=a.word.toLowerCase(),right=b.word.toLowerCase()
    const person=subject[left]
    const rows=parse(right)
    if(needsInfinitive.test(left)&&right.endsWith('тся')&&rows.some(p=>p.tag.VERB)){
      mark(b,'После «'+left+'» нужен инфинитив',rows.filter(p=>p.tag.VERB).map(p=>p.inflect({POST:'INFN'})?.word))
      return
    }
    if(right.endsWith('ться')&&rows.some(p=>p.tag.INFN)&&
       (['он','она','оно'].includes(left)||(['мне','тебе','ей','ему','нам','вам','им'].includes(left)&&right==='нравиться'))){
      mark(b,'Форма глагола',rows.filter(p=>p.tag.INFN).map(p=>p.inflect({POST:'VERB',NMbr:'sing',PErs:'3per',MOod:'indc'})?.word))
      return
    }
    if(person&&rows.length&&rows.every(p=>p.tag.VERB||p.tag.ADJS)){
      const [NMbr,PErs,GNdr]=person
      const forms=rows.flatMap(p=>{
        if(!p.tag.indc)return []
        const {TEns}=p.tag
        if(TEns==='past'){
          const genders=NMbr==='plur'?[null]:GNdr?[GNdr]:['masc','femn']
          return genders.map(g=>p.inflect({POST:'VERB',TEns,NMbr,...g?{GNdr:g}:{}})?.word)
        }
        if(!p.tag.PErs)return []
        return [p.inflect({POST:'VERB',TEns,NMbr,PErs})?.word]
      })
      mark(b,'Согласование с «'+left+'»',forms)
      return
    }
    if(!rows.length||!rows.every(p=>p.tag.NOUN&&!p.tag.Name&&!p.tag.Surn&&!p.tag.Abbr))return
    if(left==='согласно'||left==='вопреки'){
      if(!rows.some(p=>p.tag.datv))mark(b,'Дательный падеж',rows.map(p=>p.inflect({POST:'NOUN',NMbr:p.tag.NMbr,CAse:'datv'})?.word))
      return
    }
    const adjs=parse(left).filter(p=>p.tag.ADJF&&!p.tag.Fixd)
    if(!adjs.length||parse(left).some(p=>!(p.tag.ADJF||p.tag.NOUN||p.tag.impr)))return
    const agrees=(x,y)=>x.CAse===y.CAse&&x.NMbr===y.NMbr&&(x.plur||x.GNdr===y.GNdr)
    if(adjs.some(x=>rows.some(y=>agrees(x.tag,y.tag))))return
    // Keep the noun intact. Prefer interpretations with the same case.
    const options=rows.filter(y=>rows.length===1||adjs.some(x=>x.tag.CAse===y.tag.CAse))
    if(!options.length)return
    mark(a,'Согласование с «'+right+'»',options.flatMap(({tag:t})=>adjs.map(p=>
      p.inflect({POST:'ADJF',NMbr:t.NMbr,CAse:t.CAse,...t.sing?{GNdr:t.GNdr}:{},
        ...t.accs&&(t.plur||t.masc)?{ANim:t.ANim}:{}})?.word)))
  }
  const clean=text.replace(excluded,s=>' '.repeat(s.length))
  let prev
  const words=[]
  for(const match of clean.matchAll(/(?<![\p{L}\d_-])[а-яё]+(?![\p{L}\d_-])/giu)){
    const token={word:match[0],start:match.index,end:match.index+match[0].length}
    words.push(token)
    if(prev&&/^[ \t]+(?:не[ \t]+)?$/i.test(text.slice(prev.end,token.start))){
      if(token.word.toLowerCase()==='не'&&subject[prev.word.toLowerCase()])continue
      pair(prev,token)
    }
    prev=token
  }
  const byPosition=new Map(marks.map(mark=>[mark.start,mark]))
  const checked=new Map()
  let unknown=0
  for(const token of words){
    if(byPosition.has(token.start)||token.word.length<3)continue
    if(!checked.has(token.word)){
      if(!parse(token.word.toLowerCase()).length&&++unknown>20)continue
      checked.set(token.word,spelling(token.word,morph))
    }
    const fixes=checked.get(token.word)
    if(fixes.length)byPosition.set(token.start,{...token,spelling:true,fixes})
  }
  return [...byPosition.values()].sort((a,b)=>a.start-b.start)
}
