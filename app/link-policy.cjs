// Shared by the preview button and the main process. The main process also
// validates the destination and checks DNS before disclosing a URL.
function useOpenUnfurl(url,portalHost=''){
  const host=url.hostname.replace(/\.$/,'')
  const portal=String(portalHost||'').toLowerCase().replace(/\.$/,'')
  if(portal&&(host===portal||host.endsWith('.'+portal)))return false
  if(/(^|\.)(bitrix24|bitrix24public|1c-bitrix|bitrix|b24|b24disk)\./i.test(host))return false
  let path
  try{path=decodeURIComponent(url.pathname)}catch{return false}
  if(/\/(?:auth|oauth2?|login|logout|invite|joinchat|share|reset[-_]?password|confirm|webhook|rest|unsubscribe|delete|activate)(?:\/|$)/i.test(path))return false
  if(host==='t.me'&&path.startsWith('/+'))return false
  if(/\/[A-Za-z0-9_-]{32,}(?:\/|$)/.test(path))return false
  for(const [key,value] of url.searchParams){
    if(/token|password|passwd|secret|signature|sessid|session|credential|(?:^|[-_])(?:key|api[-_]?key|sig|auth|code|jwt|hash|access)(?:$|[-_])/i.test(key))return false
    if(/https?:\/\/|^[A-Za-z0-9_.-]{40,}$/i.test(value))return false
  }
  return true
}
module.exports={useOpenUnfurl}
