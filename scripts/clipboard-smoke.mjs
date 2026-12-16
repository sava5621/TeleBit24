import {_electron as electron} from 'playwright-core'
import path from 'node:path'
import assert from 'node:assert/strict'
import {Resvg} from '@resvg/resvg-js'

// This opt-in test replaces the Windows clipboard with a synthetic image.
if(!process.argv.includes('--replace-clipboard'))throw Error('To replace the system clipboard, pass --replace-clipboard')
const profile=path.resolve('.test-profile','clipboard-'+Date.now())
const app=await electron.launch({colorScheme:null,executablePath:path.resolve(process.env.TELEBIT24_DIST_DIR||'release/TeleBit24','TeleBit24.exe'),
  args:['--user-data-dir='+profile],timeout:22000})
const p=await app.firstWindow()
p.setDefaultTimeout(7500)
const click=name=>p.getByRole('button',{name,exact:true}).click()
try{
  await click('Открыть деморежим')
  await p.locator('#msg-210').waitFor()
  for(const [w,h,full] of [[401,203,false],[520,360,true]]){
    const name='Буфер-'+w+'.png'
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'">'+
      '<rect width="100%" height="100%" fill="#397fcd"/><circle cx="92" cy="90" r="52" fill="#ffe59e"/></svg>'
    await p.locator('input[type=file]').setInputFiles({name,mimeType:'image/png',buffer:new Resvg(svg).render().asPng()})
    await click('Отправить')
    const thumb=p.getByRole('button',{name:'Открыть '+name,exact:true})
    await thumb.locator('img').waitFor()
    if(full){
      await thumb.click()
      await click('Увеличить')
      await p.getByRole('dialog').getByRole('button',{name:'Скопировать изображение'}).click()
      await p.getByText('Изображение скопировано').waitFor()
      await p.keyboard.press('Escape')
    }else{
      await thumb.hover()
      const box=thumb.locator('..')
      await box.getByRole('button',{name:'Скопировать изображение'}).click()
      await box.locator('.copy-photo.copied').waitFor()
    }
    await p.locator('textarea').press('Control+v')
    await p.waitForFunction(([w,h])=>{
      const img=document.querySelector('.draft-photo')
      return img?.naturalWidth===w&&img.naturalHeight===h
    },[w,h])
    const pixel=await p.locator('.draft-photo').evaluate(img=>{
      const ctx=new OffscreenCanvas(img.naturalWidth,img.naturalHeight).getContext('2d')
      ctx.drawImage(img,0,0)
      return Array.from(ctx.getImageData(92,90,1,1).data)
    })
    assert.deepEqual(pixel,[255,229,158,255])
    console.log(full?'Zoomed viewer':'Thumbnail','→ Windows clipboard → Ctrl+V:',w,h,'pixels verified')
    await click('Убрать')
  }
}finally{await app.close()}
