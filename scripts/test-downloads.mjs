import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

// Downloads and Explorer requests stay inside the test profile.
export async function testDownloads(app,profile){
  const root=path.join(profile,'downloads')
  await fs.mkdir(root,{recursive:true})
  await app.evaluate(({app,dialog,shell},root)=>{
    app.setPath('downloads',root)
    dialog.showSaveDialog=async()=>{throw Error('Unexpected save picker')}
    globalThis.revealed=[]
    if(typeof shell.showItemInFolder!=='function')throw Error('Missing Explorer integration')
    shell.showItemInFolder=target=>globalThis.revealed.push(target)
  },root)
  return async function verify(parent,name,expected){
    const file=path.join(root,'Битрикс',name)
    const notice=parent.getByRole('button',{name:'Показать в папке: '+name,exact:true})
    await notice.getByText('Файл скачан').waitFor()
    const bytes=await fs.readFile(file)
    if(expected)assert.deepEqual(bytes,expected)
    else assert(bytes.length>0)
    await notice.click()
    await notice.waitFor({state:'detached'})
    assert.equal(await app.evaluate(()=>globalThis.revealed.shift()),file)
  }
}
