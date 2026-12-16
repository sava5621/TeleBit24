import {grammar} from './grammar.mjs'
import words from 'az/dicts/words.dawg'
import p0 from 'az/dicts/prediction-suffixes-0.dawg'
import p1 from 'az/dicts/prediction-suffixes-1.dawg'
import p2 from 'az/dicts/prediction-suffixes-2.dawg'
import probabilities from 'az/dicts/p_t_given_w.intdawg'
import paradigms from 'az/dicts/paradigms.array'
import tags from 'az/dicts/gramtab-opencorpora-int.json'
import extra from 'az/dicts/gramtab-opencorpora-ext.json'
import grammemes from 'az/dicts/grammemes.json'
import suffixes from 'az/dicts/suffixes.json'

// Az.js is prepended by the build. Its dictionary is packaged inside this
// worker, so checking drafts needs neither file permissions nor network access.
const data={'words.dawg':words,'prediction-suffixes-0.dawg':p0,'prediction-suffixes-1.dawg':p1,
  'prediction-suffixes-2.dawg':p2,'p_t_given_w.intdawg':probabilities,'paradigms.array':paradigms,
  'gramtab-opencorpora-int.json':tags,'gramtab-opencorpora-ext.json':extra,
  'grammemes.json':grammemes,'suffixes.json':suffixes}
Az.load=(url,type,done)=>queueMicrotask(()=>{
  const file=data[url.split('/').pop()]
  done(null,type==='json'?file:file.buffer)
})
const ready=new Promise((resolve,reject)=>Az.Morph.init('dicts',err=>err?reject(err):resolve()))
self.onmessage=async({data:{id,text}})=>{
  try{
    await ready
    self.postMessage({id,marks:grammar(text,Az.Morph)})
  }catch{self.postMessage({id,marks:[]})}
}
