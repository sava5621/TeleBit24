import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {transcriptStore} from '../app/transcripts.cjs'
import {Workspace} from '../ui/store.mjs'

const account={host:'test.bitrix24.ru',user:'17'}
const ref={...account,id:'78'}
const speech={source:'local',text:'Проверяем сохранение текста'}
async function fixture(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'telebit24-speech-test-'))
  t.after(async()=>{
    for(const entry of await fs.readdir(dir))await fs.unlink(path.join(dir,entry))
    await fs.rmdir(dir)
  })
  const crypto={isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s).reverse(),decryptString:b=>b.reverse().toString()}
  const open=()=>transcriptStore(dir,crypto)
  return {dir,open,crypto}
}
test('Only finished transcripts persist, separated by portal, account and attachment',async t=>{
  const {dir,open}=await fixture(t)
  const store=open()
  assert.throws(()=>store.put(ref,{text:'  ',source:'local'}))
  assert.throws(()=>store.put(ref,{text:'Pending'}))
  await store.put(ref,speech)
  const [entry]=await fs.readdir(dir)
  assert.match(entry,/^[a-f0-9]{64}\.voice$/)
  assert(!(await fs.readFile(path.join(dir,entry))).includes(speech.text))
  assert.deepEqual(await open().get(ref),speech)
  for(const other of [{host:'demo.bitrix24.ru'},{user:42},{id:'task-11:78'},{id:'79'}])
    assert.equal(await store.get({...ref,...other}),null)
  await fs.writeFile(path.join(dir,entry),'damaged')
  assert.equal(await store.get(ref),null)
  await store.put(ref,speech)
  const last=store.put(ref,{text:'Текст с портала',source:'portal'})
  const out=store.clear()
  await Promise.all([last,out])
  assert.deepEqual(await fs.readdir(dir),[])
})
test('No fallback to plaintext when Windows encryption is unavailable',async t=>{
  const {dir,open,crypto}=await fixture(t)
  crypto.isEncryptionAvailable=()=>false
  await assert.rejects(open().put(ref,speech))
  assert.deepEqual(await fs.readdir(dir),[])
})
function workspace(t,call){
  const s=new Workspace({call},{id:17},account.host,()=>{})
  t.after(()=>s.dispose())
  return s
}
test('A pending disk read or local result cannot overwrite a new portal transcript',async t=>{
  const reading=Promise.withResolvers(),commands=[]
  const s=workspace(t,async(name,args)=>{
    commands.push([name,args])
    if(name==='loadTranscript')return reading.promise
  })
  const done=s.restoreTranscript(78)
  await s.restoreTranscript(78)
  s.transcriptResult(78,{status:'Success',text:'Готово'})
  reading.resolve(speech)
  await done
  s.rememberTranscript(78,'Позднее распознавание','local')
  await s.restoreTranscript(78,'Готово')
  await s.transcribe({id:78})
  assert.equal(s.transcripts[78].text,'Готово')
  assert.deepEqual(commands,[['loadTranscript',ref],['saveTranscript',{...ref,text:'Готово',source:'portal'}]])
})
test('A local transcript is reused on the next visit, with no recognition request',async t=>{
  const {open}=await fixture(t)
  const db=open(),calls=[]
  const invoke=async(name,args)=>{
    calls.push(name)
    if(name==='saveTranscript')return db.put(args,args)
    if(name==='loadTranscript')return db.get(args)
    throw Error('Unexpected request')
  }
  workspace(t,invoke).rememberTranscript(78,speech.text,'local')
  const s=workspace(t,invoke)
  await s.restoreTranscript(78)
  await s.restoreTranscript(78)
  await s.transcribe({id:78})
  assert.deepEqual(s.transcripts[78],speech)
  assert.deepEqual(calls,['saveTranscript','loadTranscript'])
  assert.deepEqual(s.transcriptRef('task-31:item5-0'),{...account,id:'task-31:item5-0'})
  assert.equal(s.transcriptRef('https://example.org/audio'),null)
})
