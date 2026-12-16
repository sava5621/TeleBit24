import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'

const staged=process.argv.includes('--staged')
const allowed=/^(?:\.gitignore|LICENSE|(?:README|DESIGN|PRODUCT|SECURITY)\.md|package(?:-lock)?\.json|app\/(?:[\w-]+\.cjs|reactions\.json)|ui\/(?:[\w-]+\.(?:jsx|mjs|css)|index\.html)|scripts\/[\w-]+\.(?:cjs|mjs|ps1)|test\/[\w-]+\.test\.mjs|installer\/TeleBit24\.nsi|\.github\/workflows\/release\.yml)$/
const screenshot=/^docs\/screenshots\/(?:logo-dark|chats|tasks|board|folders|reactions|markdown|markdown-file|excel|voice|proofreading)\.png$/
// The approved original carries a provenance signature. Screenshots may contain
// pixel data and colour information only. Review their visible content separately.
function approvedImage(name,data){
  if(name==='ui/telebit24.png')return createHash('sha256').update(data).digest('hex')==='f7f0b8060eb03f9fff904c02b495f9a92c5fcf096f752a8feed25c2719948494'
  if(!screenshot.test(name)||data.length>3_000_000||data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')return false
  let pixels=false
  for(let offset=8;offset+12<=data.length;){
    const length=data.readUInt32BE(offset),type=data.toString('latin1',offset+4,offset+8)
    if(offset===8&&(type!=='IHDR'||length!==13))return false
    offset+=length+12
    if(type==='IEND')return pixels&&length===0&&offset===data.length
    if(!['IHDR','sRGB','gAMA','cHRM','pHYs','IDAT'].includes(type))return false
    if(type==='IDAT')pixels=true
  }
  return false
}
const rules={
  'local path': /(?:[a-z]:[\\/]+Users[\\/]+|\/(?:Users|home)\/[a-z_\d.-]+\/)/i,
  'private key': /-----BEGIN [\w ]*PRIVATE KEY-----/,
  'access token': /\b(?:gh[pousr]_[a-z\d]{30,}|github_pat_[a-z\d_]{30,}|AKIA[A-Z\d]{16}|eyJ[\w-]{15,}\.[\w-]{15,}\.[\w-]{15,})/i,
  'embedded credential': /(?:secret|sessid|password|csrf|access_token|refresh_token|client_secret|authorization|cookie)["']?\s*[:=]\s*['"][^\r\n'"]{18,}['"]/i,
  'webhook': /\/rest\/\d+\/[a-z0-9_-]{10,}\//i,
  'URL with credentials': /https?:\/\/[^/\s"'@]+:[^/\s"'@]+@/i,
  'portal address': /(?<![a-z0-9-])(?!(?:team|company|example|demo|test|test-telebit24)\.)[a-z0-9-]+\.bitrix24\.(?:ru|com|by|kz|eu|de)\b/i,
  'binary data': /\0/
}
const git=args=>execFileSync('git',args,{encoding:'utf8',maxBuffer:8_000_000})
const names=git(['ls-files','-z','--cached',...(staged?[]:['--others','--exclude-standard'])]).split('\0').filter(Boolean)
if(!names.includes('app/main.cjs')||!names.includes('LICENSE'))throw Error('Missing source or license')
const guide=staged?git(['show',':README.md']):readFileSync('README.md','utf8')
const images=new Set(guide.match(/(?:docs\/screenshots|ui)\/[\w-]+\.png/g))
for(const name of images)if(!names.includes(name))throw Error('Missing README image: '+name)
let issues=0
for(const name of names){
  if(name.endsWith('.png')){
    const bytes=staged?execFileSync('git',['show',':'+name],{maxBuffer:4_000_000}):readFileSync(name)
    if(!images.has(name)||!approvedImage(name,bytes)){console.error('Unapproved image:',name);issues++}
    continue
  }
  if(!allowed.test(name)){console.error('Unexpected file:',name);issues++;continue}
  const text=staged?git(['show',':'+name]):readFileSync(name,'utf8')
  for(const [label,re] of Object.entries(rules)){
    if(re.test(text)){console.error(name,label);issues++}
  }
}
if(issues)throw Error('Review flagged files before publishing')
console.log(names.length+' source files checked for unexpected paths and credential patterns.')
