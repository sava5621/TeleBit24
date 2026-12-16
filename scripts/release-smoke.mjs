import {_electron as electron} from 'playwright-core'
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import XLSX from 'xlsx'
const profile=path.resolve('.test-profile','release-'+Date.now())
const dir=path.resolve('.impeccable/review')
await fs.mkdir(dir,{recursive:true})
const app=await electron.launch({colorScheme:null,executablePath:path.resolve(process.env.TELEBIT24_DIST_DIR||'release/TeleBit24','TeleBit24.exe'),
  args:['--user-data-dir='+profile],timeout:22000})
try{
  const page=await app.firstWindow()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(7500)
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  const shot=name=>page.screenshot({path:path.join(dir,name+'.png')})
  assert.equal(await page.locator('h1').innerText(),'TeleBit24')
  assert.deepEqual(await page.evaluate(async()=>{
    const sizes=[]
    for(const src of ['telebit24.png','mark.png']){
      const img=new Image()
      img.src=src
      await img.decode()
      sizes.push([img.naturalWidth,img.naturalHeight])
    }
    return sizes
  }),[[2172,724],[256,256]])
  await page.locator('.login-version').click()
  const toggle=page.getByRole('switch')
  await toggle.click()
  await page.locator('[role=switch][aria-checked=false]').waitFor()
  await shot('release-updates')
  await click('Закрыть')
  await click('Открыть деморежим')
  await page.locator('#msg-210').waitFor()
  const editor=page.locator('textarea')
  await editor.fill('[USER=1]Алексей Волков[/USER] и [USER=2]Анна[/USER], @Илья, проверьте данные. `@код` mail@example.org')
  await editor.press('Enter')
  const bubble=page.locator('.mine .bubble:has(.mention-self)').last()
  await bubble.waitFor()
  assert.deepEqual(await bubble.locator('.mention').allTextContents(),['@Алексей Волков','@Анна','@Илья'])
  assert.equal(await bubble.locator('code').innerText(),'@код')
  await shot('release-mentions')
  const book=XLSX.utils.book_new()
  for(const [name,rows] of [['Заказы',[['Товар','Количество','Статус'],['Книга',12,'В работе'],['Ручка',42,'Готово']]],['Итог',[['Всего',54]]]]){
    XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),name)
  }
  for(const ext of ['xls','xlsx']){
    const name='Заказы.'+ext
    await page.locator('input[type=file]').setInputFiles({name,mimeType:'application/vnd.ms-excel',buffer:XLSX.write(book,{type:'buffer',bookType:ext})})
    await click('Отправить')
    await page.locator('.bubble .attachment').filter({hasText:name}).click()
    await page.locator('.sheet-grid td').filter({hasText:'Книга'}).click()
    assert.equal(await page.locator('.cell-text b').innerText(),'A2')
    await shot('release-'+ext)
    await page.getByPlaceholder('Найти на листе').fill('ручка')
    assert.equal(await page.locator('.sheet-grid tbody tr').count(),1)
    await click('Итог')
    await page.locator('.sheet-grid td').filter({hasText:'54'}).waitFor()
    await page.locator('dialog').getByRole('button',{name:'Закрыть',exact:true}).click()
  }
  await click('Задачи')
  await page.locator('.file-row').filter({hasText:'Карточки товаров.csv'}).click()
  await page.locator('.sheet-grid td').filter({hasText:'014'}).waitFor()
  await page.keyboard.press('Escape')
  await click('Меню')
  await page.getByRole('button',{name:/^Обновления/}).click()
  await page.locator('.updates-body [aria-checked=false]').waitFor()
  assert.deepEqual(errors,[])
  console.log('Packaged release checks passed')
}finally{await app.close()}
