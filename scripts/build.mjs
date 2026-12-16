import {build} from 'esbuild'
import {emojis} from './emojis.mjs'
import {speechFiles} from './speech.mjs'
import {Resvg} from '@resvg/resvg-js'
import {rcedit} from 'rcedit'
import {createPackage} from '@electron/asar'
import {createRequire} from 'node:module'
import path from 'node:path'
import fs from 'node:fs/promises'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import * as icons from 'lucide-react'
const require = createRequire(import.meta.url)
const pkg = JSON.parse(await fs.readFile('package.json','utf8'))
const electronRoot = path.dirname(require('electron'))
await fs.mkdir('out',{recursive:true})
await fs.mkdir('.tools',{recursive:true})
// The square viewport uses the symbol from the original horizontal logo.
const logo = (await fs.readFile('ui/telebit24.png')).toString('base64')
const mark = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="522" height="522" viewBox="55 117 522 522">'+
  '<image width="2172" height="724" xlink:href="data:image/png;base64,'+logo+'"/></svg>'
const sizes = [16,24,32,48,64,128,256]
const ico = Buffer.alloc(6+16*sizes.length)
ico.writeUInt16LE(1,2)
ico.writeUInt16LE(sizes.length,4)
let pos = ico.length
const parts = sizes.map((size,i)=>{
  const png = Buffer.from(new Resvg(mark,{fitTo:{mode:'width',value:size}}).render().asPng())
  const start = 6+16*i
  ico[start] = ico[start+1] = size%256
  ico.writeUInt16LE(1,start+4)
  ico.writeUInt16LE(32,start+6)
  ico.writeUInt32LE(png.length,start+8)
  ico.writeUInt32LE(pos,start+12)
  pos += png.length
  return png
})
await fs.writeFile('out/telebit24.ico',Buffer.concat([ico,...parts]))
await fs.writeFile('out/mark.png',parts.at(-1))
// Staggered line icons echo the small conversations in the wallpaper.
const motif = ['Camera','Star','Coffee','Heart','Sparkles','Headphones','Sun','Bird','Cloud','Paperclip','Candy',
 'Send','Shell','Music2','MessageCircle','Moon','Plane','IceCreamCone','PawPrint','Smile','Rocket','Feather',
 'Flower2','Pizza','Bike','Fish','Cherry','Gamepad2','Leaf','Umbrella','Cat','Gem','Lightbulb','Crown','Gift','Sailboat']
let print = ''
motif.forEach((name,i)=>{
  const row = Math.floor(i/6), x=27+(i%6)*72+(row%2)*30, y=32+row*62+Math.sin(i*29)*5
  const size=21+Math.floor(Math.sin(i*15)*6)+i%4
  const symbol=renderToStaticMarkup(React.createElement(icons[name],{size,strokeWidth:1.55,color:'#345c67'}))
  print+='<g transform="translate('+x+' '+y+') rotate('+(i*137%64-32)+') translate('+(-size/2)+' '+(-size/2)+')">'+symbol+'</g>'
  print+='<path d="M '+(x+26)+' '+(y+19)+'h6m-3-3v6" stroke="#345c67" stroke-linecap="round" stroke-width="1.5"/><circle cx="'+(x-22)+'" cy="'+(y-20)+'" r="1.7" fill="#345c67"/>'
})
await fs.writeFile('out/pattern.svg','<svg xmlns="http://www.w3.org/2000/svg" width="432" height="372">'+print+'</svg>')
for (const name of ['telebit24.png','index.html','app.css']) await fs.copyFile('ui/'+name,'out/'+name)
await fs.writeFile('out/emojis.json',JSON.stringify(emojis))
await fs.copyFile('node_modules/emoji-datasource-twitter/img/twitter/sheets/32.png','out/emojis.png')
await build({entryPoints:['ui/index.jsx'],bundle:true,minify:true,jsx:'automatic',outfile:'out/ui.js',define:{'process.env.NODE_ENV':'"production"'}})
await build({entryPoints:['ui/sheet-worker.mjs'],bundle:true,minify:true,platform:'browser',outfile:'out/sheet-worker.js'})
await build({entryPoints:['ui/grammar-worker.mjs'],bundle:true,minify:true,platform:'browser',outfile:'out/grammar-worker.js',
  banner:{js:await fs.readFile('node_modules/az/dist/az.js','utf8')},
  loader:{'.dawg':'binary','.intdawg':'binary','.array':'binary'}})
if (!process.argv.includes('--dist')) await speechFiles('.tools/speech')
if (process.argv.includes('--dist')) {
  const stage = await fs.mkdtemp('.tools/package-')
  const dir = process.env.TELEBIT24_DIST_DIR || 'release/TeleBit24'
  await fs.mkdir(stage+'/app',{recursive:true})
  await fs.mkdir(dir+'/resources',{recursive:true})
  await fs.copyFile('out/telebit24.ico',dir+'/resources/TeleBit24-1.8.ico')
  await speechFiles(dir+'/resources/speech')
  await fs.writeFile(stage+'/package.json',JSON.stringify({name:pkg.name,main:pkg.main,productName:pkg.productName,version:pkg.version}))
  await build({entryPoints:['app/main.cjs'],bundle:true,platform:'node',external:['electron','bufferutil','utf-8-validate'],outfile:stage+'/app/main.cjs'})
  await fs.copyFile('app/preload.cjs',stage+'/app/preload.cjs')
  await fs.mkdir(stage+'/out')
  for (const name of ['app.css','index.html','telebit24.png','emojis.png','mark.png','telebit24.ico','pattern.svg','ui.js','ui.css','sheet-worker.js','grammar-worker.js']) {
    await fs.copyFile('out/'+name,stage+'/out/'+name)
  }
  await fs.cp(electronRoot,dir,{recursive:true,filter:f=>!f.endsWith('default_app.asar')&&!f.endsWith('electron.exe')})
  const exe = path.resolve(dir,'TeleBit24.exe')
  await fs.copyFile(path.join(electronRoot,'electron.exe'),exe)
  await rcedit(exe,{icon:path.resolve('out/telebit24.ico'),'version-string':{FileDescription:'TeleBit24',ProductName:'TeleBit24',OriginalFilename:'TeleBit24.exe',InternalName:'TeleBit24',CompanyName:'TeleBit24'},'product-version':pkg.version,'file-version':pkg.version})
  const licenses = ['Twemoji graphics © Twitter and contributors, distributed via emoji-datasource-twitter, CC BY 4.0. https://github.com/jdecked/twemoji https://creativecommons.org/licenses/by/4.0/']
  for (const dep of ['react','react-dom','scheduler','lucide-react','ws','marked','dompurify','highlight.js','xlsx','emoji-datasource-twitter','emojibase-data','ipaddr.js','htmlparser2','domelementtype','domhandler','entities','domutils','dom-serializer']) {
    const base = 'node_modules/'+dep
    const name = (await fs.readdir(base)).find(file=>/^license/i.test(file))
    licenses.push(dep+'\n'+await fs.readFile(path.join(base,name),'utf8'))
  }
  licenses.push('Az.js 0.2.3 https://github.com/deNULL/Az.js\n'+(await fs.readFile('LICENSE','utf8')).replace(/Copyright [^\n]*/,'Copyright (c) Denis Olshin'))
  licenses.push('OpenCorpora Russian morphological dictionary, source revision 394551, packaged by Az.js (pymorphy2 format). https://opencorpora.org/ CC BY-SA 3.0 https://creativecommons.org/licenses/by-sa/3.0/')
  await fs.writeFile(dir+'/THIRD_PARTY.txt',licenses.join('\n\n'))
  // Keep the illustrated guide usable offline, including its relative links.
  const guide=await fs.readFile('README.md','utf8')
  await fs.mkdir(dir+'/docs/screenshots',{recursive:true})
  for(const [file] of guide.matchAll(/docs\/screenshots\/[a-z-]+\.png/g)){
    await fs.copyFile(file,path.join(dir,file))
  }
  await fs.copyFile('ui/telebit24.png',dir+'/docs/telebit24.png')
  await fs.writeFile(dir+'/README.md',guide.replace('ui/telebit24.png','docs/telebit24.png')
    .replaceAll('"LICENSE"','"LICENSE-TeleBit24.txt"').replaceAll('(LICENSE)','(LICENSE-TeleBit24.txt)'))
  await fs.copyFile('SECURITY.md',dir+'/SECURITY.md')
  await fs.copyFile('LICENSE',dir+'/LICENSE-TeleBit24.txt')
  await createPackage(stage,dir+'/resources/app.asar')
  console.log(exe)
}
