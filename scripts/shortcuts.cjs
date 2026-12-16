const {app,shell,Notification}=require('electron')
const path=require('node:path')
const fs=require('node:fs')
app.whenReady().then(()=>{
  const release=path.resolve(__dirname,'../release')
  const target=path.resolve(process.env.TELEBIT24_DIST_DIR||path.join(release,'TeleBit24'),'TeleBit24.exe')
  const id='TeleBit24.Bitrix24.Desktop'
  const ours=file=>/^(?:\d+\.\d+\.\d+\/)?TeleBit24\/TeleBit24\.exe$/i.test(path.relative(release,file).replaceAll('\\','/'))
  if (!ours(target)) throw Error('Неверная папка сборки')
  if (!fs.existsSync(target)) throw Error('Сначала соберите приложение')
  for (const dir of [app.getPath('desktop'),path.join(app.getPath('appData'),'Microsoft/Windows/Start Menu/Programs')]) {
    const link=path.join(dir,'TeleBit24.lnk')
    const old=fs.existsSync(link)?shell.readShortcutLink(link):null
    if (old && (old.appUserModelId!==id || !ours(old.target))) throw Error('Ярлык с таким именем уже есть')
    const icon=path.join(path.dirname(target),'resources','TeleBit24-1.8.ico')
    if (!shell.writeShortcutLink(link,old?'update':'create',{target,cwd:path.dirname(target),icon,iconIndex:0,
      description:'TeleBit24 · Чаты и задачи Битрикс24',appUserModelId:id})) throw Error('Не удалось создать ярлык')
    const result=shell.readShortcutLink(link)
    if (result.target!==target || result.appUserModelId!==id) throw Error('Не удалось проверить ярлык')
    console.log(link)
  }
  console.log('Windows notification API:',Notification.isSupported())
  app.quit()
}).catch(e=>{console.error(e.message);app.exit(1)})
