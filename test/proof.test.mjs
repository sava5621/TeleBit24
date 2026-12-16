import test from 'node:test'
import assert from 'node:assert/strict'
import Az from 'az'
import {grammar,spelling} from '../ui/grammar.mjs'
import {wordAt} from '../ui/proofread.mjs'

await new Promise((ok,no)=>Az.Morph.init(err=>err?no(err):ok()))
const check=text=>grammar(text,Az.Morph)

test('Russian suggestions work before a trailing space, including transposed letters',()=>{
  for(const [text,fix] of [['Привте','Привет'],['ашибка','ошибка'],['Превет','Привет'],
                          ['пожалуста','пожалуйста'],['сообшение','сообщение'],['придти','прийти']]){
    assert(spelling(text,Az.Morph).includes(fix),text)
  }
  assert.deepEqual(spelling('сообщение',Az.Morph),[])
})
test('Verbs agree with explicit subjects in person, number and gender',()=>{
  for(const [phrase,fix] of [['Мы идёт домой','идём'],['Она сделал задачу','сделала'],['Ты пишу письмо','пишешь'],
                            ['Мы не идёт','идём'],['Они пошёл','пошли'],['Я пришли','пришла']]){
    assert.equal(check(phrase).length,1,phrase)
    assert(check(phrase)[0].fixes.includes(fix),phrase)
  }
})
test('Adjective agreement, infinitives, reflexive endings and dative case',()=>{
  for(const [phrase,fix] of [['Новый задача','Новая'],['Новые задача','Новая'],['Он хочет учится','учиться'],
    ['Мне нравиться эта идея','нравится'],['Согласно договора','договору']]){
    assert(check(phrase)[0].fixes.includes(fix),phrase)
  }
})
test('Grammatical Russian, inline code, code blocks, email and URLs stay intact',()=>{
  for(const phrase of ['Мы идём домой.','Я пришла.','Она сделала новую задачу.',
    'Две новые задачи','Завтра я отправлю тебе новый макет','Ты не знаешь ответ?',
    'Проверь, пожалуйста, новую задачу и отправь мне ссылку на неё.',
    '`она сделал`','```js\nМы идёт домой\n```','https://example.org/ашибка','ашибка@example.org']){
    assert.deepEqual(check(phrase),[],phrase)
  }
})
test('Offsets match the textarea after emoji, newlines, repeated words and punctuation',()=>{
  const text='👍 Превет!\n«Превет»'
  const marks=check(text)
  assert.equal(marks.length,2)
  const {start,end}=marks[1]
  assert.equal(text.slice(start,end),'Превет')
  assert.equal(text.slice(0,start)+marks[1].fixes[0]+text.slice(end),'👍 Превет!\n«Привет»')
  assert.deepEqual(wordAt(text,start+3,'Превет'),{start,end,word:'Превет'})
  assert.equal(wordAt(text,start-2,'Превет'),null)
  assert.equal(wordAt('примеры',3,'пример'),null)
})
