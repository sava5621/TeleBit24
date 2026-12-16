import {_electron as electron} from 'playwright-core'
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {Resvg} from '@resvg/resvg-js'

const profile=path.resolve('.test-profile','chat-'+Date.now())
const dir=path.resolve('.impeccable/review')
await fs.mkdir(dir,{recursive:true})
const app=await electron.launch({colorScheme:null,executablePath:path.resolve(process.env.TELEBIT24_DIST_DIR||'release/TeleBit24','TeleBit24.exe'),
  args:['--user-data-dir='+profile],timeout:22000})
const page=await app.firstWindow()
const errors=[]
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
page.setDefaultTimeout(6000)
const click=name=>page.getByRole('button',{name,exact:true}).click()
const shot=async key=>{
  await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))))
  await page.screenshot({path:path.join(dir,key+'.png')})
}
const size=async(w,h)=>app.evaluate(({BrowserWindow},[w,h])=>BrowserWindow.getAllWindows()[0].setSize(w,h),[w,h])
const input=page.locator('textarea')
const send=async text=>{await input.fill(text);await input.press('Enter')}
function sample(w,h,name){
  const pic='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 640 420" preserveAspectRatio="xMidYMid slice">'+
    '<rect width="640" height="420" fill="#326868"/><circle cx="298" cy="142" r="95" fill="#f3c385"/>'+
    '<path d="M0 400L180 130L320 262L420 67L660 320V420H0" fill="#6dacac"/>'+
    '<path d="M0 420V200L200 282L337 187L450 300L640 250V420" fill="#123548"/>'+
    '<circle cx="328" cy="318" r="18" fill="#8fead1"/></svg>'
  return {name,mimeType:'image/png',buffer:new Resvg(pic).render().asPng()}
}
const photo=async(w,h,name,caption='')=>{
  await page.locator('input[type=file]').setInputFiles(sample(w,h,name))
  await page.locator('.draft-photo').waitFor()
  await input.fill(caption)
  await click('Отправить')
  await page.getByRole('button',{name:'Открыть '+name}).locator('img').waitFor()
  await page.waitForFunction(n=>[...document.querySelectorAll('.thumbnail img')].some(img=>img.alt===n&&img.naturalWidth),name)
}
const layout=async(checkPhotos=true)=>{
  const geometry=await page.evaluate(()=>{
    const rect=el=>el.getBoundingClientRect()
    return [...document.querySelectorAll('.photo-bubble:has(.thumbnail img)')].map(el=>{
      const thumb=el.querySelector('.thumbnail'),img=thumb.querySelector('img')
      return [rect(el).width,rect(thumb).width,rect(img).height,rect(img).width,rect(thumb).height,img.naturalWidth/img.naturalHeight]
    })
  })
  if(checkPhotos)assert.equal(geometry.length,await page.locator('.photo-bubble').count())
  for(const [w,tw,ih,iw,th,ratio] of geometry){
    assert(Math.abs(w-tw)<1&&Math.abs(iw-tw)<1&&Math.abs(ih-th)<1,JSON.stringify(geometry))
    assert(Math.abs(iw/ih-ratio)<.02,JSON.stringify(geometry))
  }
  for(const sel of ['.history','.messages','.composer','.bubble','.rich-block','.photo-set']){
    const overflow=await page.locator(sel).evaluateAll(els=>els.filter(el=>{
      const tail=el.matches('.mine.last .bubble:not(.photo-bubble)')?6:0
      return el.scrollWidth>el.clientWidth+1+tail
    }).map(el=>[el.className,el.scrollWidth,el.clientWidth]))
    assert.deepEqual(overflow,[],sel+' overflows '+JSON.stringify(overflow))
  }
}
try {
  // Keep the real clipboard untouched during the copy command test.
  await app.evaluate(({clipboard})=>{clipboard.writeText=text=>{globalThis.copiedText=text}})
  await click('Открыть деморежим')
  await page.locator('#msg-210').waitFor()
  await photo(840,490,'Плакат.png','**Летняя коллекция** — проверяем, как выглядит новая обложка с длинной подписью под горизонтальным изображением.')
  await layout()
  await shot('photo-wide')
  await photo(470,850,'История.png')
  await page.locator('.photo-bare .stamp').waitFor()
  await layout()
  await shot('photo-tall')
  await click('Открыть История.png')
  await page.getByText('2 из 2',{exact:true}).waitFor()
  await page.keyboard.press('ArrowLeft')
  await page.locator('.image-view img[alt="Плакат.png"]').waitFor()
  await click('Следующее фото')
  await page.locator('.image-view img[alt="История.png"]').waitFor()
  await page.keyboard.press('Escape')
  const last=page.locator('.photo-bubble').last().locator('..')
  const react=()=>last.getByRole('button',{name:'Поставить реакцию'}).click()
  await react()
  await click('Все реакции')
  assert.equal(await page.locator('.reaction-grid button').count(),48)
  await shot('all-reactions')
  await page.getByPlaceholder('Найти реакцию').fill('идея')
  await click('Идея')
  await react()
  await click('Огонь')
  await last.getByRole('button',{name:'Идея · 1'}).waitFor()
  await last.getByRole('button',{name:'Огонь · 1'}).click()
  assert.equal(await last.locator('.rx-bar button').count(),1)
  await size(760,580)
  await page.waitForFunction(()=>innerWidth<800)
  await photo(680,680,'Квадрат.png','Проверяем квадратный формат')
  await layout()
  await shot('photo-small')
  const payload='function title(items, i) {\n  return items[i] + " <strong> **";\n}'
  const text='## Вариант обложки\nСохраним **заголовок** и _отступы_. Поле `items[i]`\n\n```js\n'+payload+'\n```'
  await send(text)
  const code=page.locator('.snippet').last()
  await code.waitFor()
  assert.equal(await code.locator('pre').textContent(),payload)
  assert(await code.locator('.hljs-keyword').count())
  await click('Скопировать код')
  await code.getByText('Скопировано').waitFor()
  assert.equal(await app.evaluate(()=>globalThis.copiedText),payload)
  await layout()
  await shot('markdown-small')
  await size(1240,830)
  await page.waitForFunction(()=>innerWidth>1000)
  await input.fill('Пример')
  await input.selectText()
  await input.press('Control+b')
  assert.equal(await input.inputValue(),'**Пример**')
  await click('Форматирование Markdown')
  await click('Предпросмотр')
  await page.locator('.draft-view strong').waitFor()
  await shot('markdown-wide')
  await input.press('Escape')
  await input.fill('```html')
  await input.press('Enter')
  assert.equal(await input.inputValue(),'```html\n')
  await send('> Сверить текст\n\n- [x] Цвета\n- [ ] Сроки\n\n[Задача](/company/personal/user/17/tasks/task/view/1142/)\n\n[опасная ссылка](javascript:alert(1)) ![трекер](https://bad.invalid/p.png) <img src=x onerror=alert(1)>')
  await page.locator('.rich blockquote').waitFor()
  assert.equal(await page.locator('.rich input:checked').count(),1)
  assert.equal(await page.locator('.rich img,.rich script,.rich a[href^="javascript:"]').count(),0)
  assert.equal(await page.locator('.rich a').filter({hasText:'Задача'}).count(),1)
  await send('| Экран | Размер |\n| --- | ---: |\n| Обложка | 1080 |\n| История | 1920 |')
  await page.locator('.chat-table').waitFor()
  await click('Меню')
  await page.getByRole('switch',{name:'Тёмная тема'}).click()
  await click('Закрыть')
  await layout()
  await shot('markdown-light')
  await click('Задачи')
  await page.locator('.task-thread').waitFor()
  await size(760,580)
  await input.fill('const amount = 2')
  await input.selectText()
  await input.press('Control+Shift+e')
  await click('Отправить')
  await page.locator('.task-thread .snippet').filter({hasText:'const amount = 2'}).waitFor()
  // On task remount the offscreen photos must remain lazy.
  await layout(false)
  await shot('task-markdown')
  assert.deepEqual(errors,[])
  console.log('Chat checks passed: photos, arrow navigation, 48 reactions, Markdown, code, copy, tasks and both themes.')
}catch(e){
  await shot('chat-failure')
  throw e
}finally{await app.close()}
