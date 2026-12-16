import assert from 'node:assert/strict'
import test from 'node:test'
import {chatTokens,summary,formatSelection,openFence} from '../ui/format.mjs'
import {chatText,message} from '../ui/model.mjs'
import {emoji,rxTitle,reactions,handleUpdate,localReaction} from '../ui/features.mjs'
import {Portal} from '../app/portal.cjs'

test('48 IM reactions clear the same allowlist in the main and renderer processes',async()=>{
  assert.equal(Object.keys(emoji).length,48)
  const sent=[]
  const portal=new Portal({origin:'https://demo.bitrix24.ru',identity:{user:{id:5},csrf:'dummy'},send(){},session:{fetch:async(url,opt)=>{
    sent.push(new URLSearchParams(opt.body).get('reaction'))
    return Response.json({result:true})
  }}})
  for(const name of Object.keys(emoji)){
    assert(rxTitle[name])
    await portal.run('reaction',{messageId:30,reaction:name})
  }
  assert.deepEqual(sent,Object.keys(emoji))
  for(const reaction of ['constructor','__proto__','bad',['fire']])await assert.rejects(portal.run('reaction',{messageId:30,reaction}))
  portal.close()
})

test('Uppercase codes, snake case, own and peer events preserve other reactions',()=>{
  const existing=reactions({reaction_counters:{RED_HEART:1,FACEWITHTEARSOFJOY:2},own_reactions:['RED_HEART'],reaction_users:{RED_HEART:[8],faceWithTearsOfJoy:[9,10]}},8)
  const s={reactions:{13:existing},me:{id:'8'},change(){}}
  assert.equal(existing.faceWithTearsOfJoy.count,2)
  assert(existing.redHeart.mine)
  const payload={userId:8,messageId:13,reaction:'whiteHeavyCheckMark'}
  handleUpdate(s,'addReaction',payload)
  handleUpdate(s,'addReaction',payload)
  handleUpdate(s,'addReaction',{...payload,userId:9})
  const result=s.reactions[13]
  assert.equal(result.whiteHeavyCheckMark.count,2)
  assert(result.redHeart.mine&&result.whiteHeavyCheckMark.mine)
  assert.equal(localReaction(result,'redHeart',8,true).redHeart,undefined)
  handleUpdate(s,'deleteReaction',payload)
  assert.equal(s.reactions[13].whiteHeavyCheckMark.count,1)
  assert.equal(s.reactions[13].whiteHeavyCheckMark.mine,false)
  assert(s.reactions[13].redHeart.mine)
})
test('Keep code and Markdown link labels literal while retaining Bitrix mentions',()=>{
  const code='  arr[i] = "<br>";\n  send("[B]raw[/B] &lt;")'
  const text='[USER=32]Иван[/USER] **проверит** `arr[i]`\n\n```js\n'+code+'\n```'
  const parsed=message({id:42,text}).text
  assert.equal(chatTokens(parsed).at(-1).text,code)
  assert.equal(chatText('[i](https://example.org)'), '[i](https://example.org)')
  assert.equal(chatText('    arr[i] <br>'),'    arr[i] <br>')
  assert.equal(chatTokens(chatText('[CODE=js]'+code+'[/CODE]')).find(t=>t.type==='code').text,code)
  assert.equal(summary(parsed),'Иван проверит arr[i] arr[i] = "<br>";')
  assert.equal(summary('[Ссылка](https://example.org)'),'Ссылка')
})
test('Formatting tools preserve selection, newlines and nested fences',()=>{
  const selected=formatSelection('hello world',6,11,'bold')
  assert.equal(selected.value,'hello **world**')
  assert.equal(selected.value.slice(selected.start,selected.end),'world')
  const link=formatSelection('Документ',0,8,'link')
  assert.equal(link.value.slice(link.start,link.end),'https://')
  const snippet=formatSelection('a```b',0,5,'block')
  assert.equal(snippet.value,'````\na```b\n````')
  assert(openFence(snippet.value.slice(0,snippet.start)))
  assert(!openFence(snippet.value))
  assert(!openFence('Пишу `код` здесь'))
  assert(openFence('~~~python\n  x = 1'))
})
