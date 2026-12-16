const {contextBridge,ipcRenderer} = require('electron')
contextBridge.exposeInMainWorld('telebit24',{
  windows:process.platform==='win32',
  onDraftMenu: callback=>{
    const handler=(_event,detail)=>callback(detail)
    ipcRenderer.on('draft-menu',handler)
    return ()=>ipcRenderer.removeListener('draft-menu',handler)
  },
  call: async(name,data={})=>{
    const result = await ipcRenderer.invoke('action',name,data)
    if (result.error) throw Error(result.error)
    return result.value
  },
  listen: callback=>{
    const handler = (_event,data)=>callback(data)
    ipcRenderer.on('update',handler)
    return ()=>ipcRenderer.off('update',handler)
  }
})
