import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {linkCache} from '../app/link-cache.cjs'

async function fixture(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'telebit24-test-'))
  t.after(async()=>{
    for(const entry of await fs.readdir(dir))await fs.unlink(path.join(dir,entry))
    await fs.rmdir(dir)
  })
  const box={isEncryptionAvailable:()=>true,encryptString:text=>Buffer.from(text).reverse(),decryptString:b=>b.reverse().toString()}
  const calls=[]
  const create=(load=async url=>({title:'Example',description:'Page',source:'openunfurl'}))=>
    linkCache(dir,box,async url=>{calls.push(url);return load(url)})
  return {dir,box,calls,create}
}

test('Share active previews, reuse across restarts without saving URLs, isolate users and clear on logout',async t=>{
  const {create,calls,dir}=await fixture(t)
  const cache=create(),url='https://example.org/guide'
  await Promise.all(['#a','#b',''].map(hash=>cache.get(url+hash,'team',1,true)))
  assert.deepEqual(calls,[url])
  const entries=await fs.readdir(dir)
  assert.equal(entries.length,1)
  assert.match(entries[0],/^[a-f0-9]{64}\.card$/)
  const data=await fs.readFile(path.join(dir,entries[0]))
  assert(!data.includes('Example')&&!data.includes(url))
  assert.equal((await create().get(url,'team',1)).title,'Example')
  assert.equal(calls.length,1)
  await cache.get(url,'team',2)
  await cache.get(url,'other',1)
  assert.equal(calls.length,3)
  await cache.clear()
  assert.deepEqual(await fs.readdir(dir),[])
})

test('Expired or damaged cards refresh. No durable storage or requests for private auto previews',async t=>{
  const {dir,box,calls,create}=await fixture(t)
  const cache=create(),url='https://example.org/'
  await assert.rejects(cache.get(url+'?token=demo','team',1,true))
  await assert.rejects(cache.get('https://team.bitrix24.ru/','team',1,true))
  assert.equal(calls.length,0)
  await cache.get(url+'?token=demo','team',1)
  assert.deepEqual(await fs.readdir(dir),[])
  const get=()=>cache.get(url,'team',1,true)
  await get()
  const file=path.join(dir,(await fs.readdir(dir))[0])
  await fs.utimes(file,new Date(0),new Date(0))
  await get()
  await fs.writeFile(file,'bad')
  await get()
  assert.equal(calls.length,4)
  await cache.clear()
  box.isEncryptionAvailable=()=>false
  assert.equal((await get()).title,'Example')
  assert.deepEqual(await fs.readdir(dir),[])
})

test('A pending preview cannot repopulate disk after logout',async t=>{
  const {dir,create}=await fixture(t)
  const response=Promise.withResolvers()
  const cache=create(()=>response.promise)
  const result=cache.get('https://example.org/','team',2,true)
  await cache.clear()
  response.resolve({title:'Demo'})
  await result
  assert.deepEqual(await fs.readdir(dir),[])
})
