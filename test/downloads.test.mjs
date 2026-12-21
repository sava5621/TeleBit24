import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {attachmentName,createDownloads} from '../app/downloads.cjs'

async function setup(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'telebit24-test-'))
  t.after(()=>fs.rm(root,{recursive:true,force:true}))
  const dir=path.join(root,'Битрикс'),revealed=[]
  const downloads=createDownloads({getPath(key){assert.equal(key,'downloads');return root}},
    {showItemInFolder(file){revealed.push(file)}})
  return {...downloads,dir,revealed}
}

test('Windows attachment names stay within the downloads folder',()=>{
  assert.equal(attachmentName('..\\..\\Тест?.xlsx '),'Тест_.xlsx')
  assert.equal(attachmentName('../NUL.txt'),'_NUL.txt')
  assert.equal(attachmentName('LPT1'),'_LPT1')
  assert.equal(attachmentName('desktop.ini'),'_desktop.ini')
  assert.equal(attachmentName('..'),'Вложение')
  assert.equal(attachmentName('Фото.png:stream'),'Фото.png_stream')
  const long=attachmentName('📎'.repeat(160)+'.xlsx')
  assert(long.endsWith('.xlsx')&&long.length<=190&&long.isWellFormed())
})

test('Parallel downloads do not overwrite existing files or each other',async t=>{
  const {save,reveal,clear,dir,revealed}=await setup(t)
  const name='документ.финал.pdf'
  await fs.mkdir(dir)
  await fs.writeFile(path.join(dir,name),'original')
  const files=await Promise.all(['one','two'].map(text=>save(new Response(text),'../'+name)))
  assert.deepEqual(files.map(f=>f.name).sort(),['документ.финал (1).pdf','документ.финал (2).pdf'])
  assert.equal(await fs.readFile(path.join(dir,name),'utf8'),'original')
  assert.equal((await fs.readdir(dir)).length,3)
  for(const [index,file] of files.entries()){
    const target=path.join(dir,file.name)
    await reveal(file.id)
    assert.equal(revealed[index],target)
    assert.equal(await fs.readFile(target,'utf8'),['one','two'][index])
  }
  await assert.rejects(reveal(path.join(dir,name)))
  await fs.unlink(revealed[0])
  await assert.rejects(reveal(files[0].id),/перемещён/)
  clear()
  await assert.rejects(reveal(files[1].id))
  assert.equal(revealed.length,2)
})

test('Access errors and interrupted transfers leave no partial files',async t=>{
  const {save,dir}=await setup(t)
  await fs.mkdir(dir)
  for(const response of [
    new Response('denied',{status:403}),new Response('partial',{status:206}),
    new Response('login',{headers:{'content-type':'text/html;charset=UTF-8'}}),
    new Response('cut',{headers:{'content-length':'15'}}),
    new Response(new ReadableStream({start(c){c.error(Error('connection lost'))}}))
  ])await assert.rejects(save(response,'file.txt'))
  assert.deepEqual(await fs.readdir(dir),[])
})
