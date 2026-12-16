import {_electron as electron} from 'playwright-core'
import path from 'node:path'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'
const profile=path.resolve('.test-profile','proof-'+Date.now())
const dir=path.resolve('.impeccable/review')
await fs.mkdir(dir,{recursive:true})
const app=await electron.launch({colorScheme:null,executablePath:path.resolve(process.env.TELEBIT24_DIST_DIR||'release/TeleBit24','TeleBit24.exe'),
  args:['--user-data-dir='+profile],timeout:22000})
const p=await app.firstWindow()
const errors=[]
p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)})
p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,200))})
p.setDefaultTimeout(5800)
const input=p.locator('.composer textarea')
const menu=p.getByRole('menu',{name:'Правка сообщения'})
const click=name=>p.getByRole('button',{name,exact:true}).click()
const shot=name=>p.screenshot({path:path.join(dir,'proof-'+name+'.png')})
async function right(word){
  const pos=await input.evaluate((el,word)=>{
    const start=el.value.lastIndexOf(word)
    const b=el.getBoundingClientRect()
    for(let y=b.top+14;y<b.bottom;y+=12)for(let x=b.left+6;x<b.right;x+=3){
      const c=document.caretPositionFromPoint(x,y)
      if(c?.offsetNode===el&&c.offset===start+2)return {x,y}
    }
    throw Error('Cannot locate '+word)
  },word)
  await p.mouse.click(pos.x,pos.y,{button:'right'})
  await menu.waitFor()
}
async function choose(fix,expected){
  await menu.getByRole('menuitem',{name:fix,exact:true}).click()
  assert.equal(await input.inputValue(),expected)
  await menu.waitFor({state:'hidden'})
}
try{
  await click('Открыть деморежим')
  await p.locator('#msg-210').waitFor()
  const draft='Превет, мы идёт на встречу через час.'
  await input.fill(draft)
  await p.locator('.draft-marks span').filter({hasText:'идёт'}).first().waitFor()
  await p.locator('.draft-marks .spelling').waitFor()
  await right('Превет')
  await shot('spelling')
  await choose('Привет',draft.replace('Превет','Привет'))
  await input.press('Control+z')
  assert.equal(await input.inputValue(),draft)
  await p.locator('.draft-marks span').filter({hasText:'идёт'}).waitFor()
  await right('идёт')
  await shot('grammar')
  await p.screenshot({path:path.join(dir,'proof-guide.png'),clip:{x:442,y:485,width:798,height:345}})
  await choose('идём',draft.replace('идёт','идём'))
  await input.fill('Привте')
  await right('Привте')
  await menu.getByRole('menuitem',{name:'Привет',exact:true}).waitFor()
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('Enter')
  assert.equal(await input.inputValue(),'Привет')
  await input.fill('ашибка в первом слове, ашибка во втором.')
  await p.locator('.draft-marks .spelling').last().waitFor()
  await right('ашибка')
  await choose('ошибка','ашибка в первом слове, ошибка во втором.')
  await right('слове')
  await p.keyboard.press('Escape')
  await menu.waitFor({state:'hidden'})
  await click('Меню')
  await p.getByRole('switch',{name:'Тёмная тема'}).click()
  await click('Закрыть')
  await click('Задачи')
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(760,580))
  const lines='Строка текста\n'.repeat(7)
  await input.fill(lines+'Она сделал всё вовремя.')
  await input.press('Control+End')
  await p.locator('.draft-marks span').waitFor()
  await right('сделал')
  await shot('task')
  await choose('сделала',lines+'Она сделала всё вовремя.')
  await input.fill('helo world ')
  await p.waitForTimeout(1500)
  await right('helo')
  await choose('hello','hello world ')
  await click('Чаты')
  assert.equal(await input.inputValue(),'ашибка в первом слове, ошибка во втором.')
  assert.deepEqual(errors,[])
  console.log('Russian and English spelling, grammar, Ctrl+Z, precise replacement, drafts and compact task discussion passed')
}catch(e){
  await shot('failure')
  console.log(await menu.allInnerTexts())
  throw e
}finally{await app.close()}
