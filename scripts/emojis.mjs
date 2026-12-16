import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const data=require('emoji-datasource-twitter/emoji.json')
const normalize=s=>s.replaceAll('\uFE0F','')
const ru=new Map(require('emojibase-data/ru/data.json').map(e=>[normalize(e.emoji),e]))
const glyph=e=>String.fromCodePoint(...e.unified.split('-').map(x=>parseInt(x,16)))
const tile=e=>[glyph(e),e.sheet_x,e.sheet_y]
export const emojis=data.toSorted((a,b)=>a.sort_order-b.sort_order).map(e=>{
  const label=ru.get(normalize(glyph(e)))
  return [...tile(e),e.category,label?.label||e.short_name.replaceAll('_',' '),
    [...e.short_names,...label?.tags||[]].join(' '),Object.values(e.skin_variations||{}).map(tile)]
})
