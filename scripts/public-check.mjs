import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'

const staged=process.argv.includes('--staged')
const allowed=/^(?:\.gitignore|LICENSE|(?:README|DESIGN|PRODUCT|SECURITY)\.md|package(?:-lock)?\.json|app\/(?:[\w-]+\.cjs|reactions\.json)|ui\/(?:[\w-]+\.(?:jsx|mjs|css)|index\.html|mark\.svg)|scripts\/[\w-]+\.(?:cjs|mjs|ps1)|test\/[\w-]+\.test\.mjs|installer\/TeleBit24\.nsi|\.github\/workflows\/release\.yml)$/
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
let issues=0
for(const name of names){
  if(!allowed.test(name)){console.error('Unexpected file:',name);issues++;continue}
  const text=staged?git(['show',':'+name]):readFileSync(name,'utf8')
  for(const [label,re] of Object.entries(rules)){
    if(re.test(text)){console.error(name,label);issues++}
  }
}
if(issues)throw Error('Review flagged files before publishing')
console.log(names.length+' source files checked for unexpected paths and credential patterns.')
