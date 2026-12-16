import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import {createHash} from 'node:crypto'
import XLSX from 'xlsx'
import {messageContent} from '../ui/model.mjs'
import {checkArchive,readSheet} from '../ui/sheet-worker.mjs'
import {fileKind} from '../ui/features.mjs'
import updater from '../app/updates.cjs'

test('keep mentions in rich chat text without changing code samples',()=>{
  const text='[USER=17]Имя[/USER], [USER=all]Все[/USER] `[USER=2]Код[/USER]`'
  const m=messageContent(text)
  assert.equal(m.formatted,'[@Имя](mention:17), [@Все](mention:all) `[USER=2]Код[/USER]`')
  assert.equal(m.text,'Имя, Все `[USER=2]Код[/USER]`')
  assert.equal(messageContent('Обычный текст').formatted,undefined)
})
for(const ext of ['xls','xlsx','xlsb','xlsm','ods']){
  test('preview '+ext+' with two worksheets',()=>{
    assert.equal(fileKind({name:'Данные.'+ext}),'sheet')
    const book=XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['Описание']]),'Данные')
    XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([['Итог',15],['<i>Объём</i>',3]]),'Сумма')
    const bytes=XLSX.write(book,{type:'buffer',bookType:ext})
    const parsed=readSheet(bytes,'test.'+ext,1)
    assert.deepEqual(parsed.names,['Данные','Сумма'])
    assert.deepEqual(parsed.rows[0].values,['Итог','15'])
    assert.equal(parsed.rows[1].values[0],'<i>Объём</i>')
  })
}
test('CSV preserves leading zeros, spreadsheet size limits and invalid archive handling',()=>{
  assert.equal(readSheet(Buffer.from('код,тип\n007,число'),'list.csv').rows[1].values[0],'007')
  assert.equal(readSheet(Buffer.from('A\tB\n2\t3'),'list.tsv').rows[1].values[1],'3')
  assert.throws(()=>checkArchive(Buffer.from('PK')),/Архив/)
  assert.throws(()=>checkArchive(new Uint8Array(12*1024*1024+1)),/12 МБ/)
})
const bytes=Buffer.from('installer fixture')
const asset={name:updater.assetName,state:'uploaded',size:bytes.length,
  browser_download_url:'https://github.com/'+updater.repo+'/releases/download/v1.10.0/'+updater.assetName,
  digest:'sha256:'+createHash('sha256').update(bytes).digest('hex')}
const release={tag_name:'v1.10.0',assets:[asset]}
test('only newer stable tagged releases from the project with a SHA-256 digest',()=>{
  assert.equal(updater.releaseInfo(release,'1.9.9').version,'1.10.0')
  for(const current of ['1.10.0','1.10.1','2.0.0'])assert.equal(updater.releaseInfo(release,current),null)
  for(const bad of [{draft:true},{prerelease:true},{tag_name:'v1.10.1-rc.2'},{tag_name:'v1.12.0/../'}]){
    assert.equal(updater.releaseInfo({...release,...bad},'1.0.0'),null)
  }
  for(const bad of [{digest:null},{size:-1},{browser_download_url:'https://example.invalid/setup.exe'},{name:'other.exe'}]){
    assert.throws(()=>updater.releaseInfo({...release,assets:[{...asset,...bad}]},'1.0.0'))
  }
})
test('installer download checks redirects, byte count and hash before renaming',async()=>{
  await fs.mkdir('.test-profile',{recursive:true})
  const dir=await fs.mkdtemp('.test-profile/update-')
  const info=updater.releaseInfo(release,'1.0.0')
  const progress=[]
  const download=mock=>updater.download(info,dir,n=>progress.push(n),mock)
  await assert.rejects(download(()=>Response.redirect('https://example.invalid/')),/адрес/)
  await assert.rejects(download(()=>new Response('short')),/сумма/)
  await assert.rejects(download(()=>new Response(Buffer.alloc(bytes.length+1))),/размер/)
  await assert.rejects(download(()=>new Response(Buffer.alloc(bytes.length))),/сумма/)
  assert.deepEqual(await fs.readdir(dir),[])
  const file=await download((url,options)=>{
    assert.equal(options.credentials,'omit')
    assert.equal(options.redirect,'manual')
    return url.hostname==='github.com'?Response.redirect('https://release-assets.githubusercontent.com/asset'):new Response(bytes)
  })
  assert.equal(progress.at(-1),100)
  assert.equal(path.extname(file),'.exe')
  assert.deepEqual(await fs.readFile(file),bytes)
  await fs.unlink(file)
  await fs.rmdir(dir)
})
