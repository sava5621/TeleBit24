import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import updates from '../app/updates.cjs'

if(process.platform!=='win32'||process.arch!=='x64')throw Error('Windows x64 is required')
const pkg=JSON.parse(await fs.readFile('package.json','utf8'))
if(!/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(pkg.version))throw Error('Invalid release version')
const sha256=async file=>{
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(file))hash.update(chunk)
  return hash.digest('hex')
}
await fs.mkdir('.tools',{recursive:true})
await fs.mkdir('release',{recursive:true})
const archive='.tools/nsis.tar.gz'
const run=(exe,args,env=process.env)=>execFileSync(exe,args,{env,stdio:'inherit',windowsHide:true})
const url='https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis%402.0.4/nsis-bundle-3.13.tar.gz'
try{await fs.access(archive)}catch{
  run('curl.exe',['-fsSL','--retry','2','-o',archive+'.part',url])
  await fs.rename(archive+'.part',archive)
}
if(await sha256(archive)!=='c18e9ad9684cf4c5bbd7b768cbf1b056d40771d7bd9ae1b513346452decf89d2')throw Error('Invalid NSIS SHA-256')
const temp=await fs.mkdtemp(path.resolve('.tools','installer-'))
run('tar.exe',['-xzf',archive,'-C',temp])
const NSISDIR=path.join(temp,'nsis-bundle','windows')
const source=path.join(temp,'TeleBit24')
run(process.execPath,['scripts/build.mjs','--dist'],{...process.env,TELEBIT24_DIST_DIR:source})
const lines=[]
let bytes=0
async function inventory(dir=''){
  for(const entry of await fs.readdir(path.join(source,dir),{withFileTypes:true})){
    if(/["$\r\n]/.test(entry.name)||entry.isSymbolicLink())throw Error('Invalid distribution entry')
    const file=path.join(dir,entry.name)
    if(entry.isDirectory()){
      await inventory(file)
      lines.push('RMDir "$INSTDIR\\'+file+'"')
    }else{
      bytes+=(await fs.stat(path.join(source,file))).size
      lines.push('Delete "$INSTDIR\\'+file+'"')
    }
  }
}
await inventory()
const manifest=path.join(temp,'uninstall.nsh')
await fs.writeFile(manifest,lines.join('\r\n')+'\r\n')
const out=path.resolve('release',updates.assetName)
run(path.join(NSISDIR,'makensis.exe'),['/V2','/INPUTCHARSET','UTF8','/DVERSION='+pkg.version,'/DSOURCE='+source,
  '/DOUT='+out,'/DUNINSTALL='+manifest,'/DKBYTES='+Math.ceil(bytes/1024),'installer/TeleBit24.nsi'],{...process.env,NSISDIR})
const digest=await sha256(out)
await fs.writeFile(out+'.sha256',digest+'  '+updates.assetName+'\n')
await fs.writeFile('.tools/current-build.txt',source)
console.log(out,digest)
