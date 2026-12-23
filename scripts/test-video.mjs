import assert from 'node:assert/strict'

// Produce real video containers without accessing cameras, user files or external services.
export async function makeVideos(page){
  return page.evaluate(async()=>{
    async function record(width,height,mimeType){
      const canvas=document.createElement('canvas')
      canvas.width=width;canvas.height=height
      const ctx=canvas.getContext('2d')
      const stream=canvas.captureStream(16)
      const recorder=new MediaRecorder(stream,{mimeType})
      const done=new Promise(resolve=>recorder.ondataavailable=ev=>resolve(ev.data))
      recorder.start()
      for(let i=0;i<36;i++){
        ctx.fillStyle='#094561';ctx.fillRect(0,0,width,height)
        ctx.fillStyle='#34abb3';ctx.fillRect(width*i/36,0,width/5,height)
        ctx.fillStyle='white';ctx.font='bold 34px Segoe UI';ctx.textAlign='center'
        ctx.fillText('TeleBit24',width/2,height/2)
        await new Promise(resolve=>setTimeout(resolve,66))
      }
      recorder.stop()
      const blob=await done
      stream.getTracks().forEach(t=>t.stop())
      return Array.from(new Uint8Array(await blob.arrayBuffer()))
    }
    const mp4=['video/mp4;codecs=avc1.42001f','video/mp4;codecs=vp9','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t))
    return Promise.all([record(640,360,mp4),record(240,400,'video/webm;codecs=vp8')])
  })
}
export async function checkVideo(page,app,task=false){
  const dialog=page.getByRole('dialog')
  const button=name=>dialog.getByRole('button',{name,exact:true})
  const video=dialog.locator('video')
  if(task){
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(760,580))
    await page.getByText('Вертикальное.webm').click()
  }else{
    assert.equal(await app.evaluate(()=>globalThis.videoRequests.length),0)
    await page.getByRole('button',{name:'Смотреть видео Презентация.MP4'}).click()
  }
  await button('Пауза').click()
  assert.equal(await video.evaluate(v=>v.videoWidth),task?240:640)
  if(task)assert((await dialog.boundingBox()).width<500)
  assert.match(await video.evaluate(v=>v.currentSrc),/^telebit-video:\/\/media\//)
  await button('Выключить звук').click()
  assert(await video.evaluate(v=>v.muted))
  await button('Включить звук').click()
  await dialog.getByRole('slider',{name:'Громкость'}).press('ArrowLeft')
  assert((await video.evaluate(v=>v.volume))<1)
  await button('Скорость воспроизведения 1×').click()
  assert.equal(await video.evaluate(v=>v.playbackRate),1.5)
  if(!task){
    await dialog.getByRole('slider',{name:'Позиция видео'}).press('PageUp')
    await page.waitForFunction(()=>document.querySelector('video').currentTime>0)
  }
  await page.screenshot({path:'.impeccable/review/video-'+(task?'light':'dark')+'.png',animations:'disabled'})
  assert(await dialog.evaluate(el=>el.clientHeight>=el.scrollHeight-1&&el.clientWidth>=el.scrollWidth-1))
  await button('На весь экран').click()
  await page.waitForFunction(()=>!!document.fullscreenElement)
  await page.getByRole('button',{name:'Выйти из полноэкранного режима'}).click()
  await page.waitForFunction(()=>!document.fullscreenElement)
  await button('Закрыть').click()
  await dialog.waitFor({state:'detached'})
  assert(await app.evaluate(()=>globalThis.videoRequests.length>0))
  if(task)await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1240,830))
  console.log(task?'Task WebM preview passed':'Chat MP4 preview passed')
}
